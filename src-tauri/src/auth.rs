use serde::{Deserialize, Serialize};
use std::path::{Path, PathBuf};
use tauri::{Emitter, Manager};

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct SessionStatus {
    pub site: String,
    pub is_authenticated: bool,
    pub cookie_count: usize,
    pub file_path: String,
    pub is_expired: bool,
    pub updated_at: Option<u64>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct CustomSiteConfig {
    pub name: String,
    pub key: String,
    pub domain: String,
    pub login_url: String,
}

/// Returns the isolated directory where Devizee stores in-app Netscape cookie jars:
/// %LOCALAPPDATA%\Devizee\cookies
pub fn get_cookies_dir() -> PathBuf {
    let base = if let Some(local_app_data) = std::env::var_os("LOCALAPPDATA") {
        PathBuf::from(local_app_data).join("Devizee").join("cookies")
    } else {
        std::env::temp_dir().join("Devizee").join("cookies")
    };
    let _ = std::fs::create_dir_all(&base);
    base
}

/// Returns the path to the cookie file for a site:
/// %LOCALAPPDATA%\Devizee\cookies\<site>.txt
pub fn get_cookie_file_path(site: &str) -> PathBuf {
    let clean_site = site.to_lowercase();
    let sanitized: String = clean_site
        .chars()
        .filter(|c| c.is_alphanumeric() || *c == '_' || *c == '-')
        .collect();
    let key = if sanitized.is_empty() {
        "default"
    } else {
        &sanitized
    };
    let direct = get_cookies_dir().join(format!("{}.txt", key));
    if !direct.exists() {
        if key == "youtube" {
            let google_cookie = get_cookies_dir().join("google.txt");
            if google_cookie.exists() {
                return google_cookie;
            }
        } else if key == "google" {
            let yt_cookie = get_cookies_dir().join("youtube.txt");
            if yt_cookie.exists() {
                return yt_cookie;
            }
        }
    }
    direct
}

/// Enforces safe Windows file permissions:
/// Ensures the Netscape cookie jar in %LOCALAPPDATA%\Devizee\cookies inherits
/// standard protected user-profile ACLs (accessible to current user, SYSTEM, and yt-dlp).
#[cfg(target_os = "windows")]
pub fn secure_cookie_file(path: &Path) {
    use std::os::windows::process::CommandExt;
    let path_str = path.to_string_lossy();
    let _ = std::process::Command::new("icacls")
        .args([path_str.as_ref(), "/reset"])
        .creation_flags(0x08000000) // CREATE_NO_WINDOW
        .output();
}

#[cfg(not(target_os = "windows"))]
pub fn secure_cookie_file(path: &Path) {
    use std::os::unix::fs::PermissionsExt;
    let _ = std::fs::set_permissions(path, std::fs::Permissions::from_mode(0o600));
}

/// Serializes WebView cookies to standard Netscape HTTP cookie format and persists them.
/// Netscape format: domain, flag, path, secure, expiration, name, value (tab-separated).
pub fn write_netscape_cookies(
    site: &str,
    cookies: &[tauri::webview::Cookie<'_>],
) -> Result<usize, String> {
    if cookies.is_empty() {
        return Ok(0);
    }

    let mut lines = vec![
        "# Netscape HTTP Cookie File".to_string(),
        "# http://curl.haxx.se/rfc/cookie_spec.html".to_string(),
        "# This is a generated file by Devizee Lite. Do not edit.".to_string(),
        "".to_string(),
    ];

    let mut written_count = 0;
    for c in cookies {
        let domain_raw = c.domain().unwrap_or("").trim();
        if domain_raw.is_empty() {
            continue;
        }

        // Domain & include_subdomains flag
        let (domain, flag) = if domain_raw.starts_with('.') {
            (domain_raw.to_string(), "TRUE")
        } else if domain_raw.contains('.') && domain_raw.parse::<std::net::IpAddr>().is_err() {
            (format!(".{}", domain_raw), "TRUE")
        } else {
            (domain_raw.to_string(), "FALSE")
        };

        // HttpOnly prefix (#HttpOnly_ prefix is standard in Netscape / curl / yt-dlp)
        let domain_entry = if c.http_only() == Some(true) {
            format!("#HttpOnly_{}", domain)
        } else {
            domain
        };

        let path = c.path().unwrap_or("/").trim();
        let path = if path.is_empty() { "/" } else { path };
        let secure = if c.secure() == Some(true) {
            "TRUE"
        } else {
            "FALSE"
        };
        let expiry = if let Some(exp) = c.expires() {
            if let Some(dt) = exp.datetime() {
                dt.unix_timestamp().to_string()
            } else {
                "0".to_string()
            }
        } else {
            "0".to_string()
        };

        let name = c.name().trim();
        let value = c.value();
        if name.is_empty() {
            continue;
        }

        lines.push(format!(
            "{}\t{}\t{}\t{}\t{}\t{}\t{}",
            domain_entry, flag, path, secure, expiry, name, value
        ));
        written_count += 1;
    }

    if written_count == 0 {
        return Ok(0);
    }

    let cookie_file = get_cookie_file_path(site);
    let content = lines.join("\n") + "\n";
    std::fs::write(&cookie_file, content.as_bytes())
        .map_err(|e| format!("Failed to write cookie file: {}", e))?;

    secure_cookie_file(&cookie_file);

    if site.eq_ignore_ascii_case("youtube") {
        // Also ensure all .google.com cookies present in WebView session are persisted into google.txt
        let google_lines: Vec<String> = lines
            .iter()
            .filter(|l| {
                let lower = l.to_lowercase();
                lower.contains(".google.com") || lower.contains("google.com")
            })
            .cloned()
            .collect();
        if !google_lines.is_empty() {
            let google_path = get_cookies_dir().join("google.txt");
            let mut google_content = vec![
                "# Netscape HTTP Cookie File".to_string(),
                "# http://curl.haxx.se/rfc/cookie_spec.html".to_string(),
                "# This is a generated file by Devizee Lite. Do not edit.".to_string(),
                "".to_string(),
            ];
            google_content.extend(google_lines);
            let google_file_content = google_content.join("\n") + "\n";
            let _ = std::fs::write(&google_path, google_file_content.as_bytes());
            secure_cookie_file(&google_path);
        }
        let _ = merge_google_cookies_into_youtube();
    } else if site.eq_ignore_ascii_case("google") {
        let _ = merge_google_cookies_into_youtube();
    }

    Ok(written_count)
}

/// Merges any persistent .google.com authentication cookies from google.txt into youtube.txt,
/// updating existing entries with fresh tokens.
pub fn merge_google_cookies_into_youtube() -> Result<(), String> {
    let cookies_dir = get_cookies_dir();
    let google_path = cookies_dir.join("google.txt");
    let youtube_path = cookies_dir.join("youtube.txt");

    if !google_path.exists() {
        return Ok(());
    }

    let google_content = std::fs::read_to_string(&google_path)
        .map_err(|e| format!("Failed to read google.txt: {}", e))?;

    let existing_youtube_content = if youtube_path.exists() {
        std::fs::read_to_string(&youtube_path).unwrap_or_default()
    } else {
        "# Netscape HTTP Cookie File\n# http://curl.haxx.se/rfc/cookie_spec.html\n# This is a generated file by Devizee Lite. Do not edit.\n\n".to_string()
    };

    let mut google_cookie_map = std::collections::HashMap::new();
    for line in google_content.lines() {
        let trimmed = line.trim();
        if trimmed.is_empty() || (trimmed.starts_with('#') && !trimmed.starts_with("#HttpOnly_")) {
            continue;
        }
        let parts: Vec<&str> = trimmed.split('\t').collect();
        if parts.len() >= 7 {
            let domain = parts[0].to_lowercase();
            if domain.contains("google.com") {
                let key = (parts[0].to_string(), parts[2].to_string(), parts[5].to_string());
                google_cookie_map.insert(key, trimmed.to_string());
            }
        }
    }

    let mut merged_keys = std::collections::HashSet::new();
    let mut final_lines = vec![
        "# Netscape HTTP Cookie File".to_string(),
        "# http://curl.haxx.se/rfc/cookie_spec.html".to_string(),
        "# This is a generated file by Devizee Lite. Do not edit.".to_string(),
        "".to_string(),
    ];

    for line in existing_youtube_content.lines() {
        let trimmed = line.trim();
        if trimmed.is_empty() || (trimmed.starts_with('#') && !trimmed.starts_with("#HttpOnly_")) {
            continue;
        }
        let parts: Vec<&str> = trimmed.split('\t').collect();
        if parts.len() >= 7 {
            let key = (parts[0].to_string(), parts[2].to_string(), parts[5].to_string());
            if let Some(replacement) = google_cookie_map.get(&key) {
                final_lines.push(replacement.clone());
                merged_keys.insert(key);
            } else {
                final_lines.push(trimmed.to_string());
                merged_keys.insert(key);
            }
        }
    }

    for (key, line) in &google_cookie_map {
        if !merged_keys.contains(key) {
            final_lines.push(line.clone());
        }
    }

    let merged_str = final_lines.join("\n") + "\n";
    std::fs::write(&youtube_path, merged_str.as_bytes())
        .map_err(|e| format!("Failed to write merged youtube.txt: {}", e))?;
    secure_cookie_file(&youtube_path);

    Ok(())
}

/// Inspects the local Netscape cookie file for a site to determine validity and expiration.
pub fn check_session_status(site: &str) -> SessionStatus {
    let cookie_path = get_cookie_file_path(site);
    if !cookie_path.exists() {
        return SessionStatus {
            site: site.to_string(),
            is_authenticated: false,
            cookie_count: 0,
            file_path: cookie_path.to_string_lossy().to_string(),
            is_expired: false,
            updated_at: None,
        };
    }

    let metadata = std::fs::metadata(&cookie_path).ok();
    let updated_at = metadata
        .and_then(|m| m.modified().ok())
        .and_then(|t| t.duration_since(std::time::UNIX_EPOCH).ok())
        .map(|d| d.as_secs());

    let content = match std::fs::read_to_string(&cookie_path) {
        Ok(c) => c,
        Err(_) => {
            return SessionStatus {
                site: site.to_string(),
                is_authenticated: false,
                cookie_count: 0,
                file_path: cookie_path.to_string_lossy().to_string(),
                is_expired: false,
                updated_at,
            }
        }
    };

    let now_ts = std::time::SystemTime::now()
        .duration_since(std::time::UNIX_EPOCH)
        .map(|d| d.as_secs() as i64)
        .unwrap_or(0);

    let is_youtube = site.eq_ignore_ascii_case("youtube");
    if is_youtube {
        let google_cookie = get_cookies_dir().join("google.txt");
        if google_cookie.exists() {
            let _ = merge_google_cookies_into_youtube();
        }
    }

    let mut count = 0;
    let mut expirable_count = 0;
    let mut expired_count = 0;
    let mut has_google_auth = false;

    for line in content.lines() {
        let line = line.trim();
        if line.is_empty() || (line.starts_with('#') && !line.starts_with("#HttpOnly_")) {
            continue;
        }
        let parts: Vec<&str> = line.split('\t').collect();
        if parts.len() >= 7 {
            count += 1;
            let domain = parts[0].to_lowercase();
            let name = parts[5];

            if is_youtube
                && domain.contains("google.com")
                && (name == "SID" || name == "SSID" || name == "SAPISID" || name == "HSID" || name == "__Secure-1PSID")
            {
                has_google_auth = true;
            }

            if let Ok(exp) = parts[4].parse::<i64>() {
                if exp > 0 {
                    expirable_count += 1;
                    if exp < now_ts {
                        expired_count += 1;
                    }
                }
            }
        }
    }

    let is_expired = expirable_count > 0 && expired_count == expirable_count;
    let is_authenticated = if is_youtube {
        has_google_auth && !is_expired
    } else {
        count > 0 && !is_expired
    };

    if is_expired {
        eprintln!(
            "[Devizee Auth] Session for site '{}' has expired. Prompting user to re-login.",
            site
        );
    }

    SessionStatus {
        site: site.to_string(),
        is_authenticated,
        cookie_count: count,
        file_path: cookie_path.to_string_lossy().to_string(),
        is_expired,
        updated_at,
    }
}

pub fn is_session_authenticated(site: &str) -> bool {
    let status = check_session_status(site);
    status.is_authenticated && !status.is_expired
}

/// Detects presence of authenticated session cookies for known and custom sites.
pub fn has_auth_session_cookies(site: &str, cookies: &[tauri::webview::Cookie<'_>]) -> bool {
    let site_lower = site.to_lowercase();
    for c in cookies {
        let name = c.name().trim();
        let name_lower = name.to_lowercase();
        let domain = c.domain().unwrap_or("").to_lowercase();

        if site_lower == "youtube" || site_lower == "google" {
            if (name == "SID"
                || name == "SSID"
                || name == "SAPISID"
                || name == "HSID"
                || name == "__Secure-1PSID"
                || name == "__Secure-3PSID")
                && domain.contains("google.com")
            {
                return true;
            }
        } else if site_lower == "coursera" {
            if (name == "CAUTH" || name == "session_token" || name_lower.contains("session"))
                && domain.contains("coursera.org")
            {
                return true;
            }
        } else if site_lower == "instagram" {
            if (name == "sessionid" || name == "ds_user_id") && domain.contains("instagram.com") {
                return true;
            }
        } else if site_lower == "tiktok" {
            if (name == "sessionid" || name == "sessionid_ss") && domain.contains("tiktok.com") {
                return true;
            }
        } else if site_lower == "twitter" || site_lower == "x" {
            if (name == "auth_token" || name == "ct0")
                && (domain.contains("x.com") || domain.contains("twitter.com"))
            {
                return true;
            }
        } else if site_lower == "dailymotion" {
            if (name == "ts" || name == "v1st" || name_lower.contains("session") || name_lower.contains("auth"))
                && domain.contains("dailymotion.com")
            {
                return true;
            }
        } else if site_lower == "reddit" {
            if (name == "reddit_session" || name_lower.contains("token"))
                && domain.contains("reddit.com")
            {
                return true;
            }
        } else if site_lower == "twitch" {
            if name == "auth-token" && domain.contains("twitch.tv") {
                return true;
            }
        } else {
            // Universal site detector fallback for all 1,800+ sites
            if name_lower.contains("session")
                || name_lower.contains("auth_token")
                || name_lower.contains("authtoken")
                || name_lower.contains("login")
                || name_lower.contains("user_token")
                || name_lower == "cauth"
                || name_lower == "sid"
                || name_lower == "ssid"
            {
                return true;
            }
        }
    }
    false
}

/// Preconfigured default login URLs and titles for platforms frequently requiring auth.
pub fn get_default_login_url(site: &str) -> Option<(&'static str, &'static str)> {
    match site.to_lowercase().as_str() {
        "youtube" => Some((
            "https://accounts.google.com/ServiceLogin?service=youtube&continue=https://www.youtube.com/",
            "YouTube / Google Account",
        )),
        "coursera" => Some((
            "https://www.coursera.org/?authMode=login",
            "Coursera",
        )),
        "instagram" => Some((
            "https://www.instagram.com/accounts/login/",
            "Instagram",
        )),
        "tiktok" => Some((
            "https://www.tiktok.com/login",
            "TikTok",
        )),
        "twitter" | "x" => Some((
            "https://x.com/i/flow/login",
            "Twitter / X",
        )),
        "reddit" => Some((
            "https://www.reddit.com/login/",
            "Reddit",
        )),
        "facebook" => Some((
            "https://www.facebook.com/login/",
            "Facebook",
        )),
        "vimeo" => Some((
            "https://vimeo.com/log_in",
            "Vimeo",
        )),
        "udemy" => Some((
            "https://www.udemy.com/join/login-popup/",
            "Udemy",
        )),
        "soundcloud" => Some((
            "https://soundcloud.com/signin",
            "SoundCloud",
        )),
        "twitch" => Some((
            "https://www.twitch.tv/login",
            "Twitch",
        )),
        "patreon" => Some((
            "https://www.patreon.com/login",
            "Patreon",
        )),
        "bilibili" => Some((
            "https://passport.bilibili.com/login",
            "Bilibili",
        )),
        "dailymotion" => Some((
            "https://www.dailymotion.com/signin",
            "Dailymotion",
        )),
        "linkedin" => Some((
            "https://www.linkedin.com/login",
            "LinkedIn",
        )),
        "pinterest" => Some((
            "https://www.pinterest.com/login/",
            "Pinterest",
        )),
        _ => None,
    }
}

/// Universal domain extractor: cleanly derives the platform key from any URL among the 1800+ supported sites.
pub fn extract_site_key_from_url(url: &str) -> Option<String> {
    let lower = url.to_lowercase();
    if lower.contains("youtube.com") || lower.contains("youtu.be") {
        return Some("youtube".to_string());
    }
    if lower.contains("twitter.com") || lower.contains("x.com") {
        return Some("twitter".to_string());
    }
    if lower.contains("instagram.com") {
        return Some("instagram".to_string());
    }
    if lower.contains("tiktok.com") {
        return Some("tiktok".to_string());
    }
    if lower.contains("coursera.org") {
        return Some("coursera".to_string());
    }
    if lower.contains("reddit.com") {
        return Some("reddit".to_string());
    }
    if lower.contains("facebook.com") {
        return Some("facebook".to_string());
    }
    if lower.contains("vimeo.com") {
        return Some("vimeo".to_string());
    }
    if lower.contains("udemy.com") {
        return Some("udemy".to_string());
    }
    if lower.contains("soundcloud.com") {
        return Some("soundcloud".to_string());
    }
    if lower.contains("twitch.tv") {
        return Some("twitch".to_string());
    }
    if lower.contains("patreon.com") {
        return Some("patreon".to_string());
    }
    if lower.contains("bilibili.com") {
        return Some("bilibili".to_string());
    }
    if lower.contains("dailymotion.com") {
        return Some("dailymotion".to_string());
    }

    // Generic host parsing for all 1800+ sites supported by yt-dlp
    if let Ok(parsed) = tauri::Url::parse(url) {
        if let Some(host) = parsed.host_str() {
            let host_clean = host.trim_start_matches("www.");
            let parts: Vec<&str> = host_clean.split('.').collect();
            if parts.len() >= 2 {
                let stem = if parts.len() >= 3 && (parts[parts.len() - 2] == "co" || parts[parts.len() - 2] == "com") {
                    parts[parts.len() - 3]
                } else {
                    parts[parts.len() - 2]
                };
                let clean: String = stem.chars().filter(|c| c.is_alphanumeric() || *c == '_' || *c == '-').collect();
                if !clean.is_empty() {
                    return Some(clean);
                }
            }
        }
    }
    None
}

/// Matches any video URL to an authenticated site session if available.
pub fn get_site_for_url(url: &str) -> Option<String> {
    if let Some(site) = extract_site_key_from_url(url) {
        let cookie_path = get_cookie_file_path(&site);
        if cookie_path.exists() {
            return Some(site);
        }
        if site == "twitter" {
            let x_path = get_cookie_file_path("x");
            if x_path.exists() {
                return Some("x".to_string());
            }
        }
    }

    // Check custom cookie files in directory
    let lower = url.to_lowercase();
    let cookies_dir = get_cookies_dir();
    if let Ok(entries) = std::fs::read_dir(&cookies_dir) {
        for entry in entries.flatten() {
            let path = entry.path();
            if path.extension().and_then(|e| e.to_str()) == Some("txt") {
                if let Some(stem) = path.file_stem().and_then(|s| s.to_str()) {
                    let stem_clean = stem.to_lowercase();
                    if !stem_clean.is_empty() && lower.contains(&stem_clean) {
                        return Some(stem.to_string());
                    }
                }
            }
        }
    }
    None
}

/// Returns yt-dlp arguments for an authenticated session:
/// If the user has an authenticated session for that site, returns vec!["--cookies", path].
/// If not, returns an empty Vec.
pub fn get_authenticated_cookie_args(url: &str) -> Vec<String> {
    if let Some(site) = get_site_for_url(url) {
        if is_session_authenticated(&site) {
            let cookie_path = get_cookie_file_path(&site);
            if cookie_path.exists() {
                return vec![
                    "--cookies".to_string(),
                    cookie_path.to_string_lossy().to_string(),
                ];
            }
        }
    }
    Vec::new()
}

// ---------------------------------------------------------------------------
// Tauri IPC Commands
// ---------------------------------------------------------------------------

#[tauri::command]
pub fn resolve_site_from_url(url: String) -> Option<String> {
    extract_site_key_from_url(&url)
}

#[tauri::command]
pub async fn open_in_app_login(
    site: String,
    custom_url: Option<String>,
    app: tauri::AppHandle,
) -> Result<(), String> {
    let clean_site = site.trim().to_lowercase();
    if clean_site.is_empty() {
        return Err("Site identifier cannot be empty".to_string());
    }

    let (login_url, display_title) = if let Some(custom) = custom_url {
        let trimmed = custom.trim();
        let valid_url = if trimmed.starts_with("http://") || trimmed.starts_with("https://") {
            trimmed.to_string()
        } else {
            format!("https://{}", trimmed)
        };
        (valid_url, format!("Site ({})", clean_site))
    } else if let Some((url, title)) = get_default_login_url(&clean_site) {
        (url.to_string(), title.to_string())
    } else if clean_site.starts_with("http://") || clean_site.starts_with("https://") {
        (clean_site.clone(), "Web Login".to_string())
    } else {
        (
            format!("https://{}.com/", clean_site),
            format!("Site ({})", clean_site),
        )
    };

    let window_label = format!("devizee_auth_{}", clean_site);

    // If an existing auth window for this site is already open, focus it
    if let Some(existing_win) = app.get_webview_window(&window_label) {
        let _ = existing_win.set_focus();
        return Ok(());
    }

    let parsed_url: tauri::Url = login_url
        .parse()
        .map_err(|e| format!("Invalid URL: {}", e))?;

    let site_clone = clean_site.clone();
    let app_clone = app.clone();

    let win = tauri::WebviewWindowBuilder::new(
        &app,
        &window_label,
        tauri::WebviewUrl::External(parsed_url),
    )
    .title(format!("Devizee Sign In — {}", display_title))
    .user_agent("Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36")
    .inner_size(960.0, 720.0)
    .center()
    .build()
    .map_err(|e| format!("Failed to open login window: {}", e))?;

    // Automatically extract and persist cookies on window close
    let win_for_event = win.clone();
    let site_for_event = site_clone.clone();
    let app_for_event = app_clone.clone();
    win.on_window_event(move |event| {
        match event {
            tauri::WindowEvent::CloseRequested { .. } | tauri::WindowEvent::Destroyed => {
                let win_clone = win_for_event.clone();
                let site_clone = site_for_event.clone();
                let app_clone = app_for_event.clone();
                tauri::async_runtime::spawn(async move {
                    tokio::time::sleep(tokio::time::Duration::from_millis(150)).await;
                    if let Ok(cookies) = win_clone.cookies() {
                        let _ = write_netscape_cookies(&site_clone, &cookies);
                        let status = check_session_status(&site_clone);
                        let _ = app_clone.emit("auth-session-updated", status);
                    }
                });
            }
            _ => {}
        }
    });

    // Background monitor: auto-detect login completion and auto-close WebView window
    let win_for_monitor = win.clone();
    let site_for_monitor = site_clone.clone();
    let app_for_monitor = app_clone.clone();
    tauri::async_runtime::spawn(async move {
        let mut ticks = 0;
        // Poll every 1.5s for up to 10 minutes (400 ticks)
        while ticks < 400 {
            tokio::time::sleep(tokio::time::Duration::from_millis(1500)).await;
            ticks += 1;

            if !win_for_monitor.is_visible().unwrap_or(false) {
                break;
            }

            if let Ok(cookies) = win_for_monitor.cookies() {
                if has_auth_session_cookies(&site_for_monitor, &cookies) {
                    // Allow 600ms for final response headers and redirect cookies to settle
                    tokio::time::sleep(tokio::time::Duration::from_millis(600)).await;
                    if let Ok(latest_cookies) = win_for_monitor.cookies() {
                        let _ = write_netscape_cookies(&site_for_monitor, &latest_cookies);
                    } else {
                        let _ = write_netscape_cookies(&site_for_monitor, &cookies);
                    }
                    let status = check_session_status(&site_for_monitor);
                    let _ = app_for_monitor.emit("auth-session-updated", status);
                    let _ = win_for_monitor.close();
                    break;
                }
            }
        }
    });

    Ok(())
}

#[tauri::command]
pub async fn save_session_cookies(
    site: String,
    app: tauri::AppHandle,
) -> Result<SessionStatus, String> {
    let clean_site = site.trim().to_lowercase();
    let window_label = format!("devizee_auth_{}", clean_site);

    if let Some(win) = app.get_webview_window(&window_label) {
        let cookies = win
            .cookies()
            .map_err(|e| format!("Failed to extract cookies from WebView: {}", e))?;
        let _ = write_netscape_cookies(&clean_site, &cookies)?;
        let _ = win.close();
    }

    let status = check_session_status(&clean_site);
    let _ = app.emit("auth-session-updated", status.clone());
    Ok(status)
}

#[tauri::command]
pub fn get_session_status(site: String) -> Result<SessionStatus, String> {
    let clean_site = site.trim().to_lowercase();
    Ok(check_session_status(&clean_site))
}

#[tauri::command]
pub fn get_all_sessions() -> Result<Vec<SessionStatus>, String> {
    let mut sessions = Vec::new();
    let mut seen = std::collections::HashSet::new();

    let default_sites = [
        "youtube", "coursera", "instagram", "tiktok", "twitter",
        "reddit", "vimeo", "udemy", "patreon", "facebook", "soundcloud", "twitch",
    ];

    for s in default_sites {
        let status = check_session_status(s);
        seen.insert(s.to_string());
        sessions.push(status);
    }

    let cookies_dir = get_cookies_dir();
    if let Ok(entries) = std::fs::read_dir(&cookies_dir) {
        for entry in entries.flatten() {
            let path = entry.path();
            if path.extension().and_then(|e| e.to_str()) == Some("txt") {
                if let Some(stem) = path.file_stem().and_then(|s| s.to_str()) {
                    let stem_clean = stem.to_lowercase();
                    if !seen.contains(&stem_clean) && !stem_clean.is_empty() {
                        seen.insert(stem_clean.clone());
                        sessions.push(check_session_status(&stem_clean));
                    }
                }
            }
        }
    }

    Ok(sessions)
}

#[tauri::command]
pub fn clear_session(site: String, app: tauri::AppHandle) -> Result<(), String> {
    let clean_site = site.trim().to_lowercase();
    let cookie_path = get_cookie_file_path(&clean_site);
    if cookie_path.exists() {
        let _ = std::fs::remove_file(&cookie_path);
    }

    let window_label = format!("devizee_auth_{}", clean_site);
    if let Some(win) = app.get_webview_window(&window_label) {
        let _ = win.close();
    }

    let status = check_session_status(&clean_site);
    let _ = app.emit("auth-session-updated", status);
    Ok(())
}
