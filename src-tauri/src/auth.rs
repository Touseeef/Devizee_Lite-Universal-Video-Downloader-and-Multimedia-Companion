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
    get_cookies_dir().join(format!("{}.txt", key))
}

/// Enforces Windows file security and NTFS encryption:
/// 1. Strips inheritance and grants Full Control strictly to current %USERNAME%.
/// 2. Applies EncryptFileW (Windows EFS) so the file is encrypted at rest and only readable by the current user.
#[cfg(target_os = "windows")]
pub fn secure_cookie_file(path: &Path) {
    use std::os::windows::ffi::OsStrExt;
    use std::os::windows::process::CommandExt;

    // 1. Restrict DACL to current user
    if let Ok(username) = std::env::var("USERNAME") {
        let path_str = path.to_string_lossy();
        let _ = std::process::Command::new("icacls")
            .args([
                path_str.as_ref(),
                "/inheritance:r",
                "/grant:r",
                &format!("{}:F", username),
            ])
            .creation_flags(0x08000000) // CREATE_NO_WINDOW
            .output();
    }

    // 2. Encrypt using Windows EFS (EncryptFileW)
    let wide: Vec<u16> = path
        .as_os_str()
        .encode_wide()
        .chain(std::iter::once(0))
        .collect();
    unsafe {
        let _ = windows_sys::Win32::Storage::FileSystem::EncryptFileW(wide.as_ptr());
    }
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
    Ok(written_count)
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

    let mut count = 0;
    let mut expirable_count = 0;
    let mut expired_count = 0;

    for line in content.lines() {
        let line = line.trim();
        if line.is_empty() || (line.starts_with('#') && !line.starts_with("#HttpOnly_")) {
            continue;
        }
        let parts: Vec<&str> = line.split('\t').collect();
        if parts.len() >= 7 {
            count += 1;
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
    if is_expired {
        eprintln!(
            "[Devizee Auth] Session for site '{}' has expired. Prompting user to re-login.",
            site
        );
    }

    SessionStatus {
        site: site.to_string(),
        is_authenticated: count > 0 && !is_expired,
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

/// Matches a video URL to a supported site identifier ("youtube", "coursera", or custom site).
pub fn get_site_for_url(url: &str) -> Option<String> {
    let lower = url.to_lowercase();
    if lower.contains("youtube.com") || lower.contains("youtu.be") {
        Some("youtube".to_string())
    } else if lower.contains("coursera.org") {
        Some("coursera".to_string())
    } else {
        // Check custom sites by matching file stems in cookies directory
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
pub async fn open_in_app_login(
    site: String,
    custom_url: Option<String>,
    app: tauri::AppHandle,
) -> Result<(), String> {
    let clean_site = site.trim().to_lowercase();
    if clean_site.is_empty() {
        return Err("Site identifier cannot be empty".to_string());
    }

    let (login_url, display_title) = match clean_site.as_str() {
        "youtube" => (
            "https://accounts.google.com/ServiceLogin?service=youtube&continue=https://www.youtube.com/".to_string(),
            "YouTube / Google Account".to_string(),
        ),
        "coursera" => (
            "https://www.coursera.org/?authMode=login".to_string(),
            "Coursera".to_string(),
        ),
        _ => {
            let url = custom_url
                .ok_or_else(|| "A login URL is required for custom sites".to_string())?;
            if !url.starts_with("http://") && !url.starts_with("https://") {
                return Err("Login URL must begin with http:// or https://".to_string());
            }
            (url, format!("Custom Site ({})", clean_site))
        }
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
    win.on_window_event(move |event| {
        if let tauri::WindowEvent::CloseRequested { .. } = event {
            if let Ok(cookies) = win_for_event.cookies() {
                let _ = write_netscape_cookies(&site_clone, &cookies);
                let status = check_session_status(&site_clone);
                let _ = app_clone.emit("auth-session-updated", status);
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
    // Default known sites
    sessions.push(check_session_status("youtube"));
    sessions.push(check_session_status("coursera"));

    let cookies_dir = get_cookies_dir();
    if let Ok(entries) = std::fs::read_dir(&cookies_dir) {
        for entry in entries.flatten() {
            let path = entry.path();
            if path.extension().and_then(|e| e.to_str()) == Some("txt") {
                if let Some(stem) = path.file_stem().and_then(|s| s.to_str()) {
                    let stem_clean = stem.to_lowercase();
                    if stem_clean != "youtube" && stem_clean != "coursera" && !stem_clean.is_empty() {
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
