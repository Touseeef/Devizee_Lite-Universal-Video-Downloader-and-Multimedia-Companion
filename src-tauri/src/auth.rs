use serde::{Deserialize, Serialize};
use std::path::{Path, PathBuf};
use tauri::{Emitter, Manager};

#[cfg(target_os = "windows")]
use std::os::windows::process::CommandExt;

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

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct ProbeResult {
    pub success: bool,
    pub message: String,
}

// ---------------------------------------------------------------------------
// Directory & Path Helpers
// ---------------------------------------------------------------------------

/// Returns the base directory for Devizee local data: %LOCALAPPDATA%\Devizee
pub fn get_devizee_base_dir() -> PathBuf {
    if let Some(local_app_data) = std::env::var_os("LOCALAPPDATA") {
        PathBuf::from(local_app_data).join("Devizee")
    } else {
        std::env::temp_dir().join("Devizee")
    }
}

/// Returns the encrypted cookie vault directory: %LOCALAPPDATA%\Devizee\vault
pub fn get_vault_dir() -> PathBuf {
    let dir = get_devizee_base_dir().join("vault");
    let _ = std::fs::create_dir_all(&dir);
    dir
}

/// Returns the legacy cookie directory: %LOCALAPPDATA%\Devizee\cookies
pub fn get_cookies_dir() -> PathBuf {
    let dir = get_devizee_base_dir().join("cookies");
    let _ = std::fs::create_dir_all(&dir);
    dir
}

/// Returns the ephemeral temp cookies directory: %LOCALAPPDATA%\Devizee\temp
pub fn get_temp_cookies_dir() -> PathBuf {
    let dir = get_devizee_base_dir().join("temp");
    let _ = std::fs::create_dir_all(&dir);
    dir
}

/// Returns the dedicated WebView2 profiles directory: %LOCALAPPDATA%\Devizee\webview_profiles
pub fn get_webview_profiles_dir() -> PathBuf {
    let dir = get_devizee_base_dir().join("webview_profiles");
    let _ = std::fs::create_dir_all(&dir);
    dir
}

pub fn sanitize_site_key(site: &str) -> String {
    let clean_site = site.to_lowercase();
    let sanitized: String = clean_site
        .chars()
        .filter(|c| c.is_alphanumeric() || *c == '_' || *c == '-')
        .collect();
    if sanitized.is_empty() {
        "default".to_string()
    } else {
        sanitized
    }
}

/// Returns the path to the encrypted vault file for a site:
/// %LOCALAPPDATA%\Devizee\vault\<site>.enc
pub fn get_vault_file_path(site: &str) -> PathBuf {
    let key = sanitize_site_key(site);
    get_vault_dir().join(format!("{}.enc", key))
}

/// Returns legacy cookie path or vault reference path for compatibility
pub fn get_cookie_file_path(site: &str) -> PathBuf {
    let key = sanitize_site_key(site);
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

// ---------------------------------------------------------------------------
// DPAPI Windows Encryption / Decryption
// ---------------------------------------------------------------------------

const DPAPI_ENTROPY: &[u8] = b"Devizee_Vault_V2";

#[cfg(target_os = "windows")]
pub fn encrypt_dpapi(plaintext: &[u8]) -> Result<Vec<u8>, String> {
    use windows_sys::Win32::Security::Cryptography::{CryptProtectData, CRYPT_INTEGER_BLOB};
    if plaintext.is_empty() {
        return Ok(Vec::new());
    }

    let data_in = CRYPT_INTEGER_BLOB {
        cbData: plaintext.len() as u32,
        pbData: plaintext.as_ptr() as *mut u8,
    };
    let entropy = CRYPT_INTEGER_BLOB {
        cbData: DPAPI_ENTROPY.len() as u32,
        pbData: DPAPI_ENTROPY.as_ptr() as *mut u8,
    };
    let mut data_out = CRYPT_INTEGER_BLOB {
        cbData: 0,
        pbData: std::ptr::null_mut(),
    };

    let success = unsafe {
        CryptProtectData(
            &data_in,
            std::ptr::null(),
            &entropy,
            std::ptr::null_mut(),
            std::ptr::null_mut(),
            0,
            &mut data_out,
        )
    };

    if success == 0 {
        return Err("CryptProtectData failed to encrypt cookie payload".to_string());
    }

    let result = unsafe {
        let slice = std::slice::from_raw_parts(data_out.pbData, data_out.cbData as usize);
        let vec = slice.to_vec();
        windows_sys::Win32::Foundation::LocalFree(data_out.pbData as _);
        vec
    };

    Ok(result)
}

#[cfg(target_os = "windows")]
pub fn decrypt_dpapi(ciphertext: &[u8]) -> Result<Vec<u8>, String> {
    use windows_sys::Win32::Security::Cryptography::{CryptUnprotectData, CRYPT_INTEGER_BLOB};
    if ciphertext.is_empty() {
        return Ok(Vec::new());
    }

    let data_in = CRYPT_INTEGER_BLOB {
        cbData: ciphertext.len() as u32,
        pbData: ciphertext.as_ptr() as *mut u8,
    };
    let entropy = CRYPT_INTEGER_BLOB {
        cbData: DPAPI_ENTROPY.len() as u32,
        pbData: DPAPI_ENTROPY.as_ptr() as *mut u8,
    };
    let mut data_out = CRYPT_INTEGER_BLOB {
        cbData: 0,
        pbData: std::ptr::null_mut(),
    };

    let success = unsafe {
        CryptUnprotectData(
            &data_in,
            std::ptr::null_mut(),
            &entropy,
            std::ptr::null_mut(),
            std::ptr::null_mut(),
            0,
            &mut data_out,
        )
    };

    if success == 0 {
        return Err("CryptUnprotectData failed to decrypt cookie vault".to_string());
    }

    let result = unsafe {
        let slice = std::slice::from_raw_parts(data_out.pbData, data_out.cbData as usize);
        let vec = slice.to_vec();
        windows_sys::Win32::Foundation::LocalFree(data_out.pbData as _);
        vec
    };

    Ok(result)
}

#[cfg(not(target_os = "windows"))]
pub fn encrypt_dpapi(plaintext: &[u8]) -> Result<Vec<u8>, String> {
    Ok(plaintext.to_vec())
}

#[cfg(not(target_os = "windows"))]
pub fn decrypt_dpapi(ciphertext: &[u8]) -> Result<Vec<u8>, String> {
    Ok(ciphertext.to_vec())
}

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

// ---------------------------------------------------------------------------
// Vault Read / Write Operations
// ---------------------------------------------------------------------------

/// Reads and decrypts cookie text for a given site from the vault.
/// If vault doesn't exist, checks legacy plaintext cookies as fallback and migrates it.
pub fn read_vault_cookies(site: &str) -> Result<Option<String>, String> {
    let vault_path = get_vault_file_path(site);
    if vault_path.exists() {
        let enc_bytes = std::fs::read(&vault_path)
            .map_err(|e| format!("Failed to read vault file: {}", e))?;
        let dec_bytes = decrypt_dpapi(&enc_bytes)?;
        let cookie_str = String::from_utf8(dec_bytes)
            .map_err(|e| format!("Decrypted cookies are not valid UTF-8: {}", e))?;
        return Ok(Some(cookie_str));
    }

    // Migration check: if legacy plaintext file exists in cookies/, read it, migrate to vault, and remove plaintext
    let legacy_path = get_cookie_file_path(site);
    if legacy_path.exists() {
        if let Ok(content) = std::fs::read_to_string(&legacy_path) {
            if !content.trim().is_empty() {
                let _ = write_vault_cookies(site, &content);
                let _ = std::fs::remove_file(&legacy_path);
                return Ok(Some(content));
            }
        }
    }

    Ok(None)
}

/// Encrypts and writes cookie text into %LOCALAPPDATA%\Devizee\vault\<site>.enc
pub fn write_vault_cookies(site: &str, cookie_text: &str) -> Result<(), String> {
    let vault_path = get_vault_file_path(site);
    let enc_bytes = encrypt_dpapi(cookie_text.as_bytes())?;
    std::fs::write(&vault_path, enc_bytes)
        .map_err(|e| format!("Failed to write encrypted vault file: {}", e))?;
    secure_cookie_file(&vault_path);
    Ok(())
}

// ---------------------------------------------------------------------------
// Ephemeral Per-Download Staging & Write-Back
// ---------------------------------------------------------------------------

/// Creates an isolated temporary plaintext cookie file for a specific task:
/// %LOCALAPPDATA%\Devizee\temp\<task_id>\cookies.txt
/// Returns the path if cookies exist for the site.
pub fn stage_ephemeral_cookie_file(site: &str, task_id: &str) -> Option<PathBuf> {
    let cookie_text = match read_vault_cookies(site) {
        Ok(Some(c)) if !c.trim().is_empty() => c,
        _ => return None,
    };

    let safe_task_id: String = task_id
        .chars()
        .filter(|c| c.is_alphanumeric() || *c == '_' || *c == '-')
        .collect();
    let task_dir_name = if safe_task_id.is_empty() { "task" } else { &safe_task_id };
    let task_temp_dir = get_temp_cookies_dir().join(task_dir_name);
    if std::fs::create_dir_all(&task_temp_dir).is_err() {
        return None;
    }

    let cookie_path = task_temp_dir.join("cookies.txt");
    if std::fs::write(&cookie_path, cookie_text.as_bytes()).is_ok() {
        secure_cookie_file(&cookie_path);
        Some(cookie_path)
    } else {
        None
    }
}

/// Reads updated session tokens written back by yt-dlp, re-encrypts into vault,
/// and deletes the ephemeral cookie file and its task temp folder.
pub fn sync_vault_cookie_file_back(site: &str, temp_cookie_path: &Path) {
    if temp_cookie_path.exists() {
        if let Ok(updated_text) = std::fs::read_to_string(temp_cookie_path) {
            if !updated_text.trim().is_empty() {
                let _ = write_vault_cookies(site, &updated_text);
            }
        }
        let _ = std::fs::remove_file(temp_cookie_path);
        if let Some(parent) = temp_cookie_path.parent() {
            let _ = std::fs::remove_dir(parent);
        }
    }
}

// ---------------------------------------------------------------------------
// WebView Cookie Serialization
// ---------------------------------------------------------------------------

/// Serializes WebView cookies to standard Netscape HTTP cookie format and persists into vault.
/// Merges new cookies with any existing vault cookies (keyed by domain, path, and name) so cross-domain
/// authentication tokens (e.g. .google.com and .youtube.com) are preserved together.
pub fn write_netscape_cookies(
    site: &str,
    cookies: &[tauri::webview::Cookie<'_>],
) -> Result<usize, String> {
    if cookies.is_empty() {
        return Ok(0);
    }

    let mut cookie_map: std::collections::BTreeMap<(String, String, String), String> =
        std::collections::BTreeMap::new();

    // Read and retain existing cookie entries from the vault
    if let Ok(Some(existing_content)) = read_vault_cookies(site) {
        for line in existing_content.lines() {
            let trimmed = line.trim();
            if trimmed.is_empty() || (trimmed.starts_with('#') && !trimmed.starts_with("#HttpOnly_"))
            {
                continue;
            }
            let parts: Vec<&str> = trimmed.split('\t').collect();
            if parts.len() >= 7 {
                let d = parts[0].to_string();
                let p = parts[2].to_string();
                let n = parts[5].to_string();
                cookie_map.insert((d, p, n), trimmed.to_string());
            }
        }
    }

    for c in cookies {
        let domain_raw = c.domain().unwrap_or("").trim();
        if domain_raw.is_empty() {
            continue;
        }

        let (domain, flag) = if domain_raw.starts_with('.') {
            (domain_raw.to_string(), "TRUE")
        } else if domain_raw.contains('.') && domain_raw.parse::<std::net::IpAddr>().is_err() {
            (format!(".{}", domain_raw), "TRUE")
        } else {
            (domain_raw.to_string(), "FALSE")
        };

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

        let line = format!(
            "{}\t{}\t{}\t{}\t{}\t{}\t{}",
            domain_entry, flag, path, secure, expiry, name, value
        );
        cookie_map.insert((domain_entry, path.to_string(), name.to_string()), line);
    }

    if cookie_map.is_empty() {
        return Ok(0);
    }

    let mut lines = vec![
        "# Netscape HTTP Cookie File".to_string(),
        "# http://curl.haxx.se/rfc/cookie_spec.html".to_string(),
        "# This is an encrypted session jar managed by Devizee Lite. Do not edit.".to_string(),
        "".to_string(),
    ];
    for line in cookie_map.values() {
        lines.push(line.clone());
    }

    let content = lines.join("\n") + "\n";
    write_vault_cookies(site, &content)?;

    Ok(cookie_map.len())
}

// ---------------------------------------------------------------------------
// Session Status
// ---------------------------------------------------------------------------

/// Inspects the vault file for a site to determine validity and expiration.
pub fn check_session_status(site: &str) -> SessionStatus {
    let vault_path = get_vault_file_path(site);
    let cookie_text_opt = read_vault_cookies(site).ok().flatten();

    let (content, updated_at) = match cookie_text_opt {
        Some(c) => {
            let metadata = std::fs::metadata(&vault_path).ok();
            let mtime = metadata
                .and_then(|m| m.modified().ok())
                .and_then(|t| t.duration_since(std::time::UNIX_EPOCH).ok())
                .map(|d| d.as_secs());
            (c, mtime)
        }
        None => {
            return SessionStatus {
                site: site.to_string(),
                is_authenticated: false,
                cookie_count: 0,
                file_path: vault_path.to_string_lossy().to_string(),
                is_expired: false,
                updated_at: None,
            };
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
    let is_authenticated = count > 0 && !is_expired;

    SessionStatus {
        site: site.to_string(),
        is_authenticated,
        cookie_count: count,
        file_path: vault_path.to_string_lossy().to_string(),
        is_expired,
        updated_at,
    }
}

pub fn is_session_authenticated(site: &str) -> bool {
    let status = check_session_status(site);
    status.is_authenticated && !status.is_expired
}

// ---------------------------------------------------------------------------
// Default Login URLs & URL Detection
// ---------------------------------------------------------------------------

/// Preconfigured default login URLs and titles for platforms frequently requiring auth.
/// Strictly navigates to the platform's sign-in page, never the media link.
pub fn get_default_login_url(site: &str) -> Option<(&'static str, &'static str)> {
    match site.to_lowercase().as_str() {
        "youtube" | "google" => Some((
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

pub fn get_site_for_url(url: &str) -> Option<String> {
    if let Some(site) = extract_site_key_from_url(url) {
        if get_vault_file_path(&site).exists() || get_cookie_file_path(&site).exists() {
            return Some(site);
        }
        if site == "twitter" && (get_vault_file_path("x").exists() || get_cookie_file_path("x").exists()) {
            return Some("x".to_string());
        }
    }

    let lower = url.to_lowercase();
    let vault_dir = get_vault_dir();
    if let Ok(entries) = std::fs::read_dir(&vault_dir) {
        for entry in entries.flatten() {
            let path = entry.path();
            if path.extension().and_then(|e| e.to_str()) == Some("enc") {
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

/// Returns yt-dlp arguments for an ephemeral staged cookie session.
/// Creates a temporary task copy in %LOCALAPPDATA%\Devizee\temp\<task_id>\cookies.txt
pub fn get_ephemeral_cookie_args(url: &str, task_id: &str) -> (Vec<String>, Option<PathBuf>, Option<String>) {
    if let Some(site) = get_site_for_url(url) {
        if is_session_authenticated(&site) {
            if let Some(staged_path) = stage_ephemeral_cookie_file(&site, task_id) {
                let args = vec![
                    "--cookies".to_string(),
                    staged_path.to_string_lossy().to_string(),
                ];
                return (args, Some(staged_path), Some(site));
            }
        }
    }
    (Vec::new(), None, None)
}

/// Returns legacy cookie args if ephemeral staging is not used
pub fn get_authenticated_cookie_args(url: &str) -> Vec<String> {
    if let Some(site) = get_site_for_url(url) {
        if is_session_authenticated(&site) {
            let dummy_task = format!("meta_{}", std::time::SystemTime::now().duration_since(std::time::UNIX_EPOCH).unwrap_or_default().as_millis());
            if let Some(staged_path) = stage_ephemeral_cookie_file(&site, &dummy_task) {
                return vec![
                    "--cookies".to_string(),
                    staged_path.to_string_lossy().to_string(),
                ];
            }
        }
    }
    Vec::new()
}

// ---------------------------------------------------------------------------
// Live Verification Probe
// ---------------------------------------------------------------------------

/// Verifies that captured cookies grant authenticated access to the user's pending URL.
/// Runs yt-dlp probe with a strict 15.0-second timeout.
pub async fn verify_session_probe(
    site: &str,
    probe_url: Option<String>,
    app: &tauri::AppHandle,
) -> ProbeResult {
    let target_url = match probe_url {
        Some(ref u) if !u.trim().is_empty() => u.trim().to_string(),
        _ => {
            // Default probe target: use accessible sample media to verify extractor functions
            if site.eq_ignore_ascii_case("youtube") || site.eq_ignore_ascii_case("google") {
                "https://www.youtube.com/watch?v=dQw4w9WgXcQ".to_string()
            } else if site.eq_ignore_ascii_case("instagram") {
                "https://www.instagram.com/p/B_u-9_vH27p/".to_string()
            } else if site.eq_ignore_ascii_case("tiktok") {
                "https://www.tiktok.com/@tiktok".to_string()
            } else {
                return ProbeResult {
                    success: true,
                    message: "Session captured and encrypted successfully.".to_string(),
                };
            }
        }
    };

    let probe_task_id = format!("probe_{}_{}", site, std::time::SystemTime::now().duration_since(std::time::UNIX_EPOCH).unwrap_or_default().as_millis());
    let temp_cookie = stage_ephemeral_cookie_file(site, &probe_task_id);
    if temp_cookie.is_none() {
        return ProbeResult {
            success: false,
            message: "No cookies captured for this site.".to_string(),
        };
    }
    let cookie_file_path = temp_cookie.unwrap();

    let yt_dlp_path = match crate::engine::get_yt_dlp_path(app) {
        Ok(p) => p,
        Err(e) => {
            let _ = std::fs::remove_file(&cookie_file_path);
            return ProbeResult {
                success: false,
                message: format!("Engine unavailable: {}", e),
            };
        }
    };

    let mut cmd = std::process::Command::new(&yt_dlp_path);
    cmd.args([
        "--dump-single-json",
        "--skip-download",
        "--no-playlist",
        "--no-warnings",
        "--force-ipv4",
        "--socket-timeout",
        "15",
        "--compat-options",
        "no-youtube-unavailable-videos",
        "--extractor-args",
        "youtube:player_client=default,web;skip=translated_subs,comments",
        "--js-runtimes",
        "node",
        "--cookies",
        &cookie_file_path.to_string_lossy(),
        "--",
        &target_url,
    ]);

    #[cfg(target_os = "windows")]
    cmd.creation_flags(0x08000000); // CREATE_NO_WINDOW

    let output_res = crate::run_command_with_timeout(cmd, 20, "auth verification probe");
    let _ = std::fs::remove_file(&cookie_file_path);
    if let Some(parent) = cookie_file_path.parent() {
        let _ = std::fs::remove_dir(parent);
    }

    match output_res {
        Ok(output) => {
            if output.status.success() {
                ProbeResult {
                    success: true,
                    message: "Authentication verified successfully!".to_string(),
                }
            } else {
                let stderr = String::from_utf8_lossy(&output.stderr).to_lowercase();
                if stderr.contains("sign in to confirm your age") || stderr.contains("age verification") {
                    ProbeResult {
                        success: false,
                        message: "This account has not verified its age with the platform. Please verify your age in your browser or switch accounts.".to_string(),
                    }
                } else if stderr.contains("login required") || stderr.contains("sign in to confirm") || stderr.contains("401 unauthorized") || stderr.contains("403 forbidden") {
                    ProbeResult {
                        success: false,
                        message: "Account is not signed in or session expired. Please finish signing in inside the window.".to_string(),
                    }
                } else if stderr.contains("timed out") || stderr.contains("timeout") {
                    ProbeResult {
                        success: false,
                        message: "Verification timed out. Check your internet connection and try again.".to_string(),
                    }
                } else {
                    // Extract first error line
                    let err_line = stderr
                        .lines()
                        .find(|l| l.contains("error:"))
                        .unwrap_or("Access verification failed.")
                        .trim();
                    ProbeResult {
                        success: false,
                        message: format!("Verification failed: {}", err_line),
                    }
                }
            }
        }
        Err(e) => ProbeResult {
            success: false,
            message: format!("Probe process error: {}", e),
        },
    }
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

    // Rule: The window strictly navigates to the site's sign-in page, never the video URL.
    let (login_url, display_title) = if let Some((url, title)) = get_default_login_url(&clean_site) {
        (url.to_string(), title.to_string())
    } else if let Some(custom) = custom_url {
        let trimmed = custom.trim();
        let valid_url = if trimmed.starts_with("http://") || trimmed.starts_with("https://") {
            trimmed.to_string()
        } else {
            format!("https://{}", trimmed)
        };
        (valid_url, format!("Site ({})", clean_site))
    } else if clean_site.starts_with("http://") || clean_site.starts_with("https://") {
        (clean_site.clone(), "Web Login".to_string())
    } else {
        (
            format!("https://{}.com/login", clean_site),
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

    // Isolated profile directory per site: %LOCALAPPDATA%\Devizee\webview_profiles\<site>
    let site_profile_dir = get_webview_profiles_dir().join(&clean_site);
    let _ = std::fs::create_dir_all(&site_profile_dir);

    let win = tauri::WebviewWindowBuilder::new(
        &app,
        &window_label,
        tauri::WebviewUrl::External(parsed_url),
    )
    .title(format!("Devizee Sign In — {}", display_title))
    .user_agent("Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36")
    .initialization_script(r#"
        (function() {
            try {
                // Remove WebView2 host object that triggers Google's disallowed_useragent
                if (window.chrome) {
                    try { delete window.chrome.webview; } catch (e) {}
                }
                // Mask webdriver flag
                try {
                    Object.defineProperty(navigator, 'webdriver', {
                        get: () => undefined,
                        configurable: true
                    });
                } catch (e) {}
            } catch (e) {}
        })();
    "#)
    .inner_size(960.0, 720.0)
    .center()
    .build()
    .map_err(|e| format!("Failed to open login window: {}", e))?;

    // Automatic login completion detection: monitors for destination session cookies and auto-closes window
    let win_monitor = win.clone();
    let site_monitor = clean_site.clone();
    let app_monitor = app.clone();
    let window_label_monitor = window_label.clone();
    tokio::spawn(async move {
        let mut check_count = 0;
        loop {
            tokio::time::sleep(tokio::time::Duration::from_millis(1000)).await;
            check_count += 1;
            if check_count > 300 {
                break;
            }

            if app_monitor.get_webview_window(&window_label_monitor).is_none() {
                break;
            }

            if let Ok(current_url) = win_monitor.url() {
                let url_str = current_url.to_string().to_lowercase();

                let is_target_site = if site_monitor == "youtube" || site_monitor == "google" {
                    url_str.contains("youtube.com")
                        && !url_str.contains("servicelogin")
                        && !url_str.contains("signin")
                } else if site_monitor == "instagram" {
                    url_str.contains("instagram.com")
                        && !url_str.contains("/login")
                        && !url_str.contains("/accounts/login")
                } else if site_monitor == "tiktok" {
                    url_str.contains("tiktok.com") && !url_str.contains("/login")
                } else if site_monitor == "twitter" || site_monitor == "x" {
                    (url_str.contains("twitter.com") || url_str.contains("x.com"))
                        && !url_str.contains("/login")
                        && !url_str.contains("/flow/login")
                } else {
                    !url_str.contains("login")
                        && !url_str.contains("signin")
                        && !url_str.contains("auth")
                };

                if is_target_site {
                    if let Ok(cookies) = win_monitor.cookies() {
                        let has_auth_token = cookies.iter().any(|c| {
                            let name = c.name().to_lowercase();
                            if site_monitor == "youtube" || site_monitor == "google" {
                                name == "login_info"
                                    || name == "__secure-1psid"
                                    || name == "__secure-3psid"
                                    || name == "sapisid"
                                    || name == "sid"
                            } else if site_monitor == "instagram" {
                                name == "sessionid" || name == "ds_user_id"
                            } else if site_monitor == "tiktok" {
                                name == "sessionid" || name == "sessionid_ss"
                            } else if site_monitor == "twitter" || site_monitor == "x" {
                                name == "auth_token" || name == "ct0"
                            } else {
                                name.contains("session")
                                    || name.contains("auth")
                                    || name.contains("token")
                                    || name.contains("user")
                            }
                        });

                        if has_auth_token {
                            eprintln!(
                                "[Devizee Auth] Detected authenticated session for {} on URL: {}",
                                site_monitor, url_str
                            );
                            let _ = write_netscape_cookies(&site_monitor, &cookies);
                            if site_monitor == "youtube" {
                                let _ = write_netscape_cookies("google", &cookies);
                            } else if site_monitor == "google" {
                                let _ = write_netscape_cookies("youtube", &cookies);
                            } else if site_monitor == "twitter" {
                                let _ = write_netscape_cookies("x", &cookies);
                            } else if site_monitor == "x" {
                                let _ = write_netscape_cookies("twitter", &cookies);
                            }

                            let status = check_session_status(&site_monitor);
                            let _ = app_monitor.emit("auth-session-updated", status);

                            tokio::time::sleep(tokio::time::Duration::from_millis(1200)).await;
                            let _ = win_monitor.close();
                            break;
                        }
                    }
                }
            }
        }
    });

    // On window close, automatically save cookies to encrypted vault while window handle is still alive
    let win_for_event = win.clone();
    let site_for_event = site_clone.clone();
    let app_for_event = app_clone.clone();
    win.on_window_event(move |event| {
        if let tauri::WindowEvent::CloseRequested { .. } = event {
            // Synchronous extraction on CloseRequested ensures the COM interface is still valid
            if let Ok(cookies) = win_for_event.cookies() {
                if !cookies.is_empty() {
                    let _ = write_netscape_cookies(&site_for_event, &cookies);
                    if site_for_event == "twitter" {
                        let _ = write_netscape_cookies("x", &cookies);
                    } else if site_for_event == "x" {
                        let _ = write_netscape_cookies("twitter", &cookies);
                    } else if site_for_event == "youtube" {
                        let _ = write_netscape_cookies("google", &cookies);
                    } else if site_for_event == "google" {
                        let _ = write_netscape_cookies("youtube", &cookies);
                    }
                    let status = check_session_status(&site_for_event);
                    let _ = app_for_event.emit("auth-session-updated", status);
                }
            }
        }
    });

    Ok(())
}

#[tauri::command]
pub async fn save_session_cookies(
    site: String,
    probe_url: Option<String>,
    app: tauri::AppHandle,
) -> Result<ProbeResult, String> {
    let clean_site = site.trim().to_lowercase();
    let window_label = format!("devizee_auth_{}", clean_site);

    if let Some(win) = app.get_webview_window(&window_label) {
        let cookies = win
            .cookies()
            .map_err(|e| format!("Failed to extract cookies from WebView: {}", e))?;

        if cookies.is_empty() {
            return Ok(ProbeResult {
                success: false,
                message: "No cookies detected in the sign-in window yet. Please complete login first.".to_string(),
            });
        }

        // Write cookies into vault for live verification probe
        let _ = write_netscape_cookies(&clean_site, &cookies)?;
        if clean_site == "twitter" {
            let _ = write_netscape_cookies("x", &cookies);
        } else if clean_site == "x" {
            let _ = write_netscape_cookies("twitter", &cookies);
        } else if clean_site == "youtube" {
            let _ = write_netscape_cookies("google", &cookies);
        } else if clean_site == "google" {
            let _ = write_netscape_cookies("youtube", &cookies);
        }

        // Run live probe verification against the pending URL or default target
        let probe = verify_session_probe(&clean_site, probe_url, &app).await;
        if probe.success {
            // Close window ONLY when probe succeeds
            let _ = win.close();
        }
        let status = check_session_status(&clean_site);
        let _ = app.emit("auth-session-updated", status);

        return Ok(probe);
    }

    // Window was not found (user may have already closed it), run probe against vault
    let probe = verify_session_probe(&clean_site, probe_url, &app).await;
    let status = check_session_status(&clean_site);
    let _ = app.emit("auth-session-updated", status);
    Ok(probe)
}

#[tauri::command]
pub async fn probe_session(
    site: String,
    probe_url: Option<String>,
    app: tauri::AppHandle,
) -> Result<ProbeResult, String> {
    let clean_site = site.trim().to_lowercase();
    Ok(verify_session_probe(&clean_site, probe_url, &app).await)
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

    let vault_dir = get_vault_dir();
    if let Ok(entries) = std::fs::read_dir(&vault_dir) {
        for entry in entries.flatten() {
            let path = entry.path();
            if path.extension().and_then(|e| e.to_str()) == Some("enc") {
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
    
    // 1. Delete encrypted vault file (.enc)
    let vault_path = get_vault_file_path(&clean_site);
    if vault_path.exists() {
        let _ = std::fs::remove_file(&vault_path);
    }

    // 2. Delete legacy plaintext cookie file (.txt)
    let legacy_path = get_cookie_file_path(&clean_site);
    if legacy_path.exists() {
        let _ = std::fs::remove_file(&legacy_path);
    }

    // 3. Delete dedicated WebView2 profile directory
    let site_profile_dir = get_webview_profiles_dir().join(&clean_site);
    if site_profile_dir.exists() {
        let _ = std::fs::remove_dir_all(&site_profile_dir);
    }

    // 4. Close login window if still open
    let window_label = format!("devizee_auth_{}", clean_site);
    if let Some(win) = app.get_webview_window(&window_label) {
        let _ = win.close();
    }

    // Synchronize paired platform keys
    let paired_site = match clean_site.as_str() {
        "twitter" => Some("x"),
        "x" => Some("twitter"),
        "youtube" => Some("google"),
        "google" => Some("youtube"),
        _ => None,
    };

    if let Some(paired) = paired_site {
        let p_vault = get_vault_file_path(paired);
        if p_vault.exists() {
            let _ = std::fs::remove_file(&p_vault);
        }
        let p_status = check_session_status(paired);
        let _ = app.emit("auth-session-updated", p_status);
    }

    let status = check_session_status(&clean_site);
    let _ = app.emit("auth-session-updated", status);
    Ok(())
}

fn detect_sites_from_domain(domain: &str, detected: &mut std::collections::HashSet<String>) {
    let lower = domain.to_lowercase();
    if lower.contains("youtube.com") || lower.contains("google.com") {
        detected.insert("youtube".to_string());
    }
    if lower.contains("instagram.com") {
        detected.insert("instagram".to_string());
    }
    if lower.contains("tiktok.com") {
        detected.insert("tiktok".to_string());
    }
    if lower.contains("twitter.com") || lower.contains("x.com") {
        detected.insert("twitter".to_string());
        detected.insert("x".to_string());
    }
    if lower.contains("reddit.com") {
        detected.insert("reddit".to_string());
    }
    if lower.contains("coursera.org") {
        detected.insert("coursera".to_string());
    }
    if lower.contains("vimeo.com") {
        detected.insert("vimeo".to_string());
    }
    if lower.contains("udemy.com") {
        detected.insert("udemy".to_string());
    }
    if lower.contains("patreon.com") {
        detected.insert("patreon".to_string());
    }
    if lower.contains("soundcloud.com") {
        detected.insert("soundcloud".to_string());
    }
    if lower.contains("twitch.tv") {
        detected.insert("twitch".to_string());
    }
    if lower.contains("facebook.com") {
        detected.insert("facebook".to_string());
    }
    if lower.contains("dailymotion.com") {
        detected.insert("dailymotion".to_string());
    }
    if lower.contains("bilibili.com") {
        detected.insert("bilibili".to_string());
    }
    if lower.contains("linkedin.com") {
        detected.insert("linkedin".to_string());
    }
    if lower.contains("pinterest.com") {
        detected.insert("pinterest".to_string());
    }
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct ImportCookiesResult {
    pub success: bool,
    pub sites: Vec<String>,
    pub cookie_count: usize,
    pub message: String,
}

#[tauri::command]
pub fn import_cookies_text(
    site: Option<String>,
    content: String,
    app: tauri::AppHandle,
) -> Result<ImportCookiesResult, String> {
    let raw = content.trim();
    if raw.is_empty() {
        return Err("The cookie file is empty.".to_string());
    }

    let mut valid_lines = Vec::new();
    let mut detected_sites = std::collections::HashSet::new();

    for line in raw.lines() {
        let trimmed_line = line.trim();
        if trimmed_line.is_empty() {
            continue;
        }
        if trimmed_line.starts_with('#') {
            if trimmed_line.starts_with("#HttpOnly_") {
                let parts: Vec<&str> = trimmed_line.split('\t').collect();
                if parts.len() >= 7 {
                    valid_lines.push(trimmed_line.to_string());
                    let domain = parts[0].trim_start_matches("#HttpOnly_");
                    detect_sites_from_domain(domain, &mut detected_sites);
                }
            }
            continue;
        }
        let parts: Vec<&str> = trimmed_line.split('\t').collect();
        if parts.len() >= 7 {
            valid_lines.push(trimmed_line.to_string());
            let domain = parts[0];
            detect_sites_from_domain(domain, &mut detected_sites);
        }
    }

    if valid_lines.is_empty() {
        return Err("No valid Netscape format cookies found. Ensure the file has tab-separated cookie entries (domain, path, name, value).".to_string());
    }

    let mut target_sites: Vec<String> = if let Some(s) = site {
        let clean = sanitize_site_key(&s);
        if clean.is_empty() || clean == "default" || clean == "auto" {
            detected_sites.into_iter().collect()
        } else {
            vec![clean]
        }
    } else if !detected_sites.is_empty() {
        detected_sites.into_iter().collect()
    } else {
        vec!["custom".to_string()]
    };

    if target_sites.is_empty() {
        target_sites.push("custom".to_string());
    }

    target_sites.sort();

    let full_content = format!(
        "# Netscape HTTP Cookie File\n# http://curl.haxx.se/rfc/cookie_spec.html\n# This is an encrypted session jar managed by Devizee Lite. Do not edit.\n\n{}\n",
        valid_lines.join("\n")
    );

    let count = valid_lines.len();
    for ts in &target_sites {
        let _ = write_vault_cookies(ts, &full_content)?;
        if ts == "twitter" {
            let _ = write_vault_cookies("x", &full_content);
        } else if ts == "x" {
            let _ = write_vault_cookies("twitter", &full_content);
        } else if ts == "youtube" {
            let _ = write_vault_cookies("google", &full_content);
        } else if ts == "google" {
            let _ = write_vault_cookies("youtube", &full_content);
        }
        let status = check_session_status(ts);
        let _ = app.emit("auth-session-updated", status);
    }

    let summary = target_sites.join(", ");
    Ok(ImportCookiesResult {
        success: true,
        sites: target_sites,
        cookie_count: count,
        message: format!("Successfully imported {} cookies for {}!", count, summary),
    })
}

#[tauri::command]
pub async fn import_cookies_from_browser(
    browser: String,
    app: tauri::AppHandle,
) -> Result<ImportCookiesResult, String> {
    let clean_browser = browser.trim().to_lowercase();
    if clean_browser.is_empty() {
        return Err("Browser name cannot be empty".to_string());
    }

    let yt_dlp_path = crate::engine::get_yt_dlp_path(&app)
        .map_err(|e| format!("Engine unavailable: {}", e))?;

    let temp_dir = get_temp_cookies_dir();
    let timestamp = std::time::SystemTime::now()
        .duration_since(std::time::UNIX_EPOCH)
        .unwrap_or_default()
        .as_millis();
    let temp_cookie_file = temp_dir.join(format!("browser_import_{}_{}.txt", clean_browser, timestamp));

    let mut cmd = std::process::Command::new(&yt_dlp_path);
    cmd.args([
        "--cookies-from-browser",
        &clean_browser,
        "--cookies",
        &temp_cookie_file.to_string_lossy(),
        "--dump-single-json",
        "--skip-download",
        "--no-playlist",
        "--no-warnings",
        "--socket-timeout",
        "10",
        "--",
        "https://www.youtube.com",
    ]);

    #[cfg(target_os = "windows")]
    cmd.creation_flags(0x08000000); // CREATE_NO_WINDOW

    let output_res = crate::run_command_with_timeout(cmd, 15, "browser cookie import");

    let file_exists = temp_cookie_file.exists();
    let cookie_content = if file_exists {
        std::fs::read_to_string(&temp_cookie_file).ok()
    } else {
        None
    };

    let _ = std::fs::remove_file(&temp_cookie_file);

    if let Some(content) = cookie_content {
        if !content.trim().is_empty() {
            return import_cookies_text(None, content, app);
        }
    }

    match output_res {
        Ok(out) => {
            let stderr = String::from_utf8_lossy(&out.stderr).to_lowercase();
            if stderr.contains("failed to decrypt with dpapi") || stderr.contains("could not copy") || stderr.contains("app-bound") || stderr.contains("permission denied") {
                Err(format!(
                    "{} cookies are locked or protected by Windows App-Bound encryption. Please choose 'Import from cookies.txt file' (exported with a browser extension) or use In-App 'Sign In'.",
                    clean_browser
                ))
            } else if stderr.contains("could not find") || stderr.contains("database") {
                Err(format!(
                    "No cookie database found for {}. Please make sure you are signed into websites in {} first.",
                    clean_browser, clean_browser
                ))
            } else {
                Err(format!(
                    "Could not extract cookies directly from {}. Please choose 'Import from cookies.txt file' or use In-App 'Sign In'.",
                    clean_browser
                ))
            }
        }
        Err(e) => Err(format!(
            "Browser extraction error: {}. Please use 'Import from cookies.txt file' instead.",
            e
        )),
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn test_dpapi_roundtrip() {
        let sample = b"# Netscape HTTP Cookie File\n.youtube.com\tTRUE\t/\tTRUE\t1893456000\tSID\tsecret_val\n";
        let encrypted = encrypt_dpapi(sample).expect("DPAPI encryption must succeed");
        assert_ne!(encrypted, sample, "Ciphertext must not match plaintext");
        let decrypted = decrypt_dpapi(&encrypted).expect("DPAPI decryption must succeed");
        assert_eq!(decrypted, sample, "Decrypted data must match original plaintext");
    }

    #[test]
    fn test_extract_site_key_from_url() {
        assert_eq!(extract_site_key_from_url("https://www.youtube.com/watch?v=dQw4w9WgXcQ"), Some("youtube".to_string()));
        assert_eq!(extract_site_key_from_url("https://youtu.be/dQw4w9WgXcQ"), Some("youtube".to_string()));
        assert_eq!(extract_site_key_from_url("https://instagram.com/reel/12345"), Some("instagram".to_string()));
        assert_eq!(extract_site_key_from_url("https://x.com/user/status/12345"), Some("twitter".to_string()));
        assert_eq!(extract_site_key_from_url("https://twitter.com/user/status/12345"), Some("twitter".to_string()));
        assert_eq!(extract_site_key_from_url("https://www.tiktok.com/@user/video/12345"), Some("tiktok".to_string()));
        assert_eq!(extract_site_key_from_url("https://www.coursera.org/learn/test"), Some("coursera".to_string()));
    }

    #[test]
    fn test_default_login_urls() {
        let (yt_url, _) = get_default_login_url("youtube").unwrap();
        assert!(yt_url.contains("accounts.google.com"));
        assert!(!yt_url.contains("watch?v="));

        let (ig_url, _) = get_default_login_url("instagram").unwrap();
        assert!(ig_url.contains("instagram.com/accounts/login/"));

        let (x_url, _) = get_default_login_url("x").unwrap();
        assert!(x_url.contains("x.com/i/flow/login"));
    }

    #[test]
    fn test_detect_sites_from_domain() {
        let mut detected = std::collections::HashSet::new();
        detect_sites_from_domain(".youtube.com", &mut detected);
        assert!(detected.contains("youtube"));

        detect_sites_from_domain("instagram.com", &mut detected);
        assert!(detected.contains("instagram"));

        detect_sites_from_domain(".x.com", &mut detected);
        assert!(detected.contains("twitter"));
        assert!(detected.contains("x"));
    }
}

