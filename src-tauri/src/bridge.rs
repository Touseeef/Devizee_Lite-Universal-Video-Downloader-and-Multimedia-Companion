use std::io::{Read, Write};
use tauri::{Emitter, Manager};

/// Detects installed web browsers on the user's PC for one-click session authentication
#[tauri::command]
pub fn get_installed_browsers() -> Vec<String> {
    let mut browsers = Vec::new();
    let local_app_data = std::env::var("LOCALAPPDATA").unwrap_or_default();
    let app_data = std::env::var("APPDATA").unwrap_or_default();

    if !local_app_data.is_empty() {
        let p = std::path::Path::new(&local_app_data);
        if p.join("Google").join("Chrome").join("User Data").exists() {
            browsers.push("chrome".to_string());
        }
        if p.join("Microsoft").join("Edge").join("User Data").exists() {
            browsers.push("edge".to_string());
        }
        if p.join("BraveSoftware")
            .join("Brave-Browser")
            .join("User Data")
            .exists()
        {
            browsers.push("brave".to_string());
        }
        if p.join("Vivaldi").join("User Data").exists() {
            browsers.push("vivaldi".to_string());
        }
    }

    if !app_data.is_empty() {
        let p = std::path::Path::new(&app_data);
        if p.join("Mozilla").join("Firefox").join("Profiles").exists() {
            browsers.push("firefox".to_string());
        }
        if p.join("Opera Software").join("Opera Stable").exists() {
            browsers.push("opera".to_string());
        }
    }

    browsers
}

pub const DEFAULT_BRIDGE_PORT: u16 = 42421;
pub const BRIDGE_TOKEN_FILE: &str = "bridge_token";
pub const HEADER_TOKEN: &str = "x-devizee-token";
const MAX_REQUEST_BODY_BYTES: usize = 65_536; // 64 KB limit to prevent DoS

/// Constant-time string comparison to prevent timing attacks on token verification
pub fn constant_time_eq(a: &str, b: &str) -> bool {
    let a_bytes = a.as_bytes();
    let b_bytes = b.as_bytes();
    if a_bytes.len() != b_bytes.len() {
        return false;
    }
    let mut diff = 0u8;
    for (x, y) in a_bytes.iter().zip(b_bytes.iter()) {
        diff |= x ^ y;
    }
    diff == 0
}

/// Generates a cryptographically secure random token using Windows system RNG
fn generate_secure_token() -> String {
    let mut bytes = [0u8; 32];
    #[cfg(target_os = "windows")]
    unsafe {
        #[link(name = "advapi32")]
        extern "system" {
            fn SystemFunction036(random_buffer: *mut u8, random_buffer_length: u32) -> u8;
        }
        let res = SystemFunction036(bytes.as_mut_ptr(), bytes.len() as u32);
        if res == 0 {
            use sha2::{Digest, Sha256};
            let mut hasher = Sha256::new();
            hasher.update(
                std::time::SystemTime::now()
                    .duration_since(std::time::UNIX_EPOCH)
                    .unwrap_or_default()
                    .as_nanos()
                    .to_le_bytes(),
            );
            hasher.update(std::process::id().to_le_bytes());
            return format!("{:x}", hasher.finalize());
        }
    }
    #[cfg(not(target_os = "windows"))]
    {
        use sha2::{Digest, Sha256};
        let mut hasher = Sha256::new();
        hasher.update(
            std::time::SystemTime::now()
                .duration_since(std::time::UNIX_EPOCH)
                .unwrap_or_default()
                .as_nanos()
                .to_le_bytes(),
        );
        hasher.update(std::process::id().to_le_bytes());
        return format!("{:x}", hasher.finalize());
    }
    bytes.iter().map(|b| format!("{:02x}", b)).collect()
}

/// Retrieves the existing per-install bridge token, or generates and persists a new one
fn get_or_create_bridge_token(app_handle: &tauri::AppHandle) -> String {
    if let Ok(app_dir) = app_handle.path().app_local_data_dir() {
        let _ = std::fs::create_dir_all(&app_dir);
        let token_path = app_dir.join(BRIDGE_TOKEN_FILE);
        if let Ok(existing) = std::fs::read_to_string(&token_path) {
            let trimmed = existing.trim();
            if trimmed.len() >= 32 && trimmed.chars().all(|c| c.is_ascii_hexdigit()) {
                return trimmed.to_string();
            }
        }
        let new_token = generate_secure_token();
        let _ = std::fs::write(&token_path, new_token.as_bytes());
        return new_token;
    }
    generate_secure_token()
}

fn is_private_172(host: &str) -> bool {
    let parts: Vec<&str> = host.split('.').collect();
    if parts.len() >= 2 {
        if let Ok(second) = parts[1].parse::<u8>() {
            return (16..=31).contains(&second);
        }
    }
    false
}

/// Validates whether a URL is a safe public HTTP/HTTPS URL and not a local/private target (SSRF prevention)
pub fn is_safe_web_url(url: &str) -> bool {
    let trimmed = url.trim();
    if trimmed.len() < 10 || trimmed.len() > 2048 {
        return false;
    }
    if trimmed.contains('\0') || trimmed.chars().any(|c| c.is_control() && c != '\t') {
        return false;
    }
    let lower = trimmed.to_lowercase();
    if !lower.starts_with("http://") && !lower.starts_with("https://") {
        return false;
    }

    let host_part = lower
        .trim_start_matches("http://")
        .trim_start_matches("https://");
    let host = host_part
        .split('/')
        .next()
        .unwrap_or("")
        .split(':')
        .next()
        .unwrap_or("");

    if host.is_empty()
        || host == "localhost"
        || host == "127.0.0.1"
        || host == "0.0.0.0"
        || host == "::1"
        || host == "[::1]"
        || host == "169.254.169.254"
        || host.ends_with(".localhost")
        || host.ends_with(".local")
        || host.ends_with(".internal")
        || host.starts_with("10.")
        || host.starts_with("192.168.")
        || (host.starts_with("172.") && is_private_172(host))
    {
        return false;
    }

    true
}

#[derive(serde::Deserialize)]
struct DownloadPayload {
    url: String,
}

#[derive(serde::Deserialize)]
struct BatchDownloadPayload {
    urls: Vec<String>,
}

#[derive(serde::Deserialize)]
struct FileActionPayload {
    path: String,
}

/// Spawns a lightweight local HTTP server bound exclusively to 127.0.0.1.
/// Allows the Devizee browser extension to communicate securely with zero configuration.
pub fn start_local_http_bridge(app_handle: tauri::AppHandle, port: u16) {
    let addr = ("127.0.0.1", port);
    let listener = match std::net::TcpListener::bind(addr) {
        Ok(l) => l,
        Err(e) => {
            eprintln!(
                "[Devizee Bridge] Local port {} unavailable (already running or in use): {}",
                port, e
            );
            return;
        }
    };

    let token = get_or_create_bridge_token(&app_handle);

    println!("[Devizee Bridge] Listening on http://127.0.0.1:{}", port);

    let token_clone = token.clone();
    std::thread::spawn(move || {
        for mut stream in listener.incoming().flatten() {
            let app = app_handle.clone();
            let token = token_clone.clone();
            std::thread::spawn(move || {
                handle_bridge_connection(&mut stream, &app, &token);
            });
        }
    });
}

fn handle_bridge_connection(
    stream: &mut std::net::TcpStream,
    app: &tauri::AppHandle,
    expected_token: &str,
) {
    let _ = stream.set_read_timeout(Some(std::time::Duration::from_millis(1500)));

    let mut buf = [0u8; MAX_REQUEST_BODY_BYTES];
    let bytes_read = match stream.read(&mut buf) {
        Ok(n) if n > 0 => n,
        _ => return,
    };

    let req = String::from_utf8_lossy(&buf[..bytes_read]);
    let mut lines = req.lines();
    let request_line = match lines.next() {
        Some(l) => l,
        None => return,
    };

    let mut parts = request_line.split_whitespace();
    let method = parts.next().unwrap_or("");
    let path = parts.next().unwrap_or("");

    // Extract headers
    let mut origin: Option<String> = None;
    let mut token_header: Option<String> = None;
    let mut host_header: Option<String> = None;
    let mut content_length: Option<usize> = None;

    for line in lines {
        if line.is_empty() {
            break;
        }
        let lower = line.to_lowercase();
        if lower.starts_with("origin:") {
            origin = Some(line["origin:".len()..].trim().to_string());
        } else if lower.starts_with("x-devizee-token:") {
            token_header = Some(line["x-devizee-token:".len()..].trim().to_string());
        } else if lower.starts_with("host:") {
            host_header = Some(line["host:".len()..].trim().to_string());
        } else if lower.starts_with("content-length:") {
            content_length = line["content-length:".len()..].trim().parse::<usize>().ok();
        }
    }

    // DNS REBINDING PROTECTION:
    // Ensure Host header resolves strictly to local loopback (127.0.0.1 or localhost)
    let is_valid_host = match host_header.as_deref() {
        Some(h) => {
            let h_clean = h.trim().to_lowercase();
            let h_name = h_clean.split(':').next().unwrap_or("");
            h_name == "127.0.0.1" || h_name == "localhost"
        }
        None => false,
    };

    if !is_valid_host {
        let resp = "HTTP/1.1 403 Forbidden\r\nConnection: close\r\n\r\nForbidden: Invalid Host header (DNS rebinding protection).";
        let _ = stream.write_all(resp.as_bytes());
        let _ = stream.flush();
        return;
    }

    // ORIGIN VALIDATION:
    // Only extension origins (chrome-extension://, moz-extension://) are permitted.
    // Reject any external website Origin (including null, http, https).
    let is_extension_origin = match origin.as_deref() {
        Some(o) => o.starts_with("chrome-extension://") || o.starts_with("moz-extension://"),
        None => false,
    };

    if origin.is_some() && !is_extension_origin {
        let resp = "HTTP/1.1 403 Forbidden\r\nContent-Type: text/plain\r\nConnection: close\r\n\r\nForbidden: Cross-origin web requests are blocked.";
        let _ = stream.write_all(resp.as_bytes());
        let _ = stream.flush();
        return;
    }

    // AUTHENTICATION & EXTENSION PAIRING:
    // 1. Secret Token Authentication (constant-time comparison)
    let is_authenticated_token = match token_header.as_deref() {
        Some(t) => constant_time_eq(t, expected_token),
        None => false,
    };

    // 2. Extension Origin Pairing Check (Trust-On-First-Use)
    // Prevents rogue third-party extensions from triggering unauthorized actions.
    let is_paired_extension = if let Some(ref o) = origin {
        if is_extension_origin {
            if let Some(state) = app.try_state::<crate::AppState>() {
                if let Ok(conn) = state.db_conn.lock() {
                    let settings = crate::db::get_all_settings(&conn).unwrap_or_default();
                    if let Some(paired) = settings.get("paired_extension") {
                        if !paired.trim().is_empty() {
                            paired.trim() == o.trim()
                        } else {
                            // First extension connection: auto-bind and persist
                            let _ = crate::db::save_setting(&conn, "paired_extension", o.trim());
                            true
                        }
                    } else {
                        // First connection: auto-bind and persist
                        let _ = crate::db::save_setting(&conn, "paired_extension", o.trim());
                        true
                    }
                } else {
                    false
                }
            } else {
                false
            }
        } else {
            false
        }
    } else {
        false
    };

    let is_authorized = is_authenticated_token || is_paired_extension;

    // CORS Headers: Never wildcard. Only echo verified extension origin when present.
    let cors_headers = if let Some(ref o) = origin {
        if is_extension_origin {
            format!(
                "Access-Control-Allow-Origin: {}\r\nAccess-Control-Allow-Methods: GET, POST, OPTIONS\r\nAccess-Control-Allow-Headers: Content-Type, X-Devizee-Token\r\nAccess-Control-Max-Age: 86400\r\nConnection: close",
                o
            )
        } else {
            "Connection: close".to_string()
        }
    } else {
        "Connection: close".to_string()
    };

    if method == "OPTIONS" {
        let resp = format!("HTTP/1.1 204 No Content\r\n{}\r\n\r\n", cors_headers);
        let _ = stream.write_all(resp.as_bytes());
        let _ = stream.flush();
        return;
    }

    // Extract request body safely
    let body_str = if let Some(body_start) = req.find("\r\n\r\n") {
        &req[body_start + 4..]
    } else {
        ""
    };

    // Body size validation
    if let Some(cl) = content_length {
        if cl > MAX_REQUEST_BODY_BYTES || body_str.len() > MAX_REQUEST_BODY_BYTES {
            let resp = format!(
                "HTTP/1.1 413 Payload Too Large\r\n{}\r\n\r\nPayload Too Large",
                cors_headers
            );
            let _ = stream.write_all(resp.as_bytes());
            let _ = stream.flush();
            return;
        }
    }

    // ─── Route: /status & /ping ───
    // Reveals zero sensitive data, zero file paths, zero tokens
    if (method == "GET" || method == "POST") && (path == "/status" || path == "/ping") {
        let app_version = app.package_info().version.to_string();
        let body = serde_json::json!({
            "status": "ok",
            "app": "Devizee Lite",
            "version": app_version
        })
        .to_string();
        let resp = format!(
            "HTTP/1.1 200 OK\r\nContent-Type: application/json\r\nContent-Length: {}\r\n{}\r\n\r\n{}",
            body.len(),
            cors_headers,
            body
        );
        let _ = stream.write_all(resp.as_bytes());
        let _ = stream.flush();
        return;
    }

    // All subsequent endpoints require authorization
    if !is_authorized {
        let body = serde_json::json!({"error": "unauthorized"}).to_string();
        let resp = format!(
            "HTTP/1.1 401 Unauthorized\r\nContent-Type: application/json\r\nContent-Length: {}\r\n{}\r\n\r\n{}",
            body.len(),
            cors_headers,
            body
        );
        let _ = stream.write_all(resp.as_bytes());
        let _ = stream.flush();
        return;
    }

    // ─── Route: /history ───
    if method == "GET" && path == "/history" {
        if let Some(state) = app.try_state::<crate::AppState>() {
            if let Ok(conn) = state.db_conn.lock() {
                if let Ok(recs) = crate::db::get_all_downloads(&conn) {
                    let body = serde_json::to_string(&recs).unwrap_or_else(|_| "[]".to_string());
                    let resp = format!(
                        "HTTP/1.1 200 OK\r\nContent-Type: application/json\r\nContent-Length: {}\r\n{}\r\n\r\n{}",
                        body.len(),
                        cors_headers,
                        body
                    );
                    let _ = stream.write_all(resp.as_bytes());
                    let _ = stream.flush();
                    return;
                }
            }
        }
        let body = "[]";
        let resp = format!(
            "HTTP/1.1 200 OK\r\nContent-Type: application/json\r\nContent-Length: {}\r\n{}\r\n\r\n{}",
            body.len(),
            cors_headers,
            body
        );
        let _ = stream.write_all(resp.as_bytes());
        let _ = stream.flush();
        return;
    }

    // ─── Route: /open-file ───
    if method == "POST" && path == "/open-file" {
        if let Ok(payload) = serde_json::from_str::<FileActionPayload>(body_str) {
            let p = payload.path.trim();
            if !p.is_empty() && !p.contains('\0') {
                let path_obj = std::path::Path::new(p);
                // Verify path actually exists, is a file, and belongs to downloads DB
                if path_obj.is_file() {
                    let is_known = if let Some(state) = app.try_state::<crate::AppState>() {
                        if let Ok(conn) = state.db_conn.lock() {
                            conn.query_row(
                                "SELECT 1 FROM downloads WHERE file_path = ?1 LIMIT 1",
                                rusqlite::params![p],
                                |_| Ok(()),
                            )
                            .is_ok()
                        } else {
                            false
                        }
                    } else {
                        false
                    };

                    if is_known {
                        use tauri_plugin_opener::OpenerExt;
                        let _ = app.opener().open_path(p, None::<&str>);
                        let body = serde_json::json!({"success": true}).to_string();
                        let resp = format!(
                            "HTTP/1.1 200 OK\r\nContent-Type: application/json\r\nContent-Length: {}\r\n{}\r\n\r\n{}",
                            body.len(),
                            cors_headers,
                            body
                        );
                        let _ = stream.write_all(resp.as_bytes());
                        let _ = stream.flush();
                        return;
                    }
                }
            }
        }
        let body = serde_json::json!({"error": "invalid_or_forbidden_path"}).to_string();
        let resp = format!(
            "HTTP/1.1 400 Bad Request\r\nContent-Type: application/json\r\nContent-Length: {}\r\n{}\r\n\r\n{}",
            body.len(),
            cors_headers,
            body
        );
        let _ = stream.write_all(resp.as_bytes());
        let _ = stream.flush();
        return;
    }

    // ─── Route: /open-folder ───
    if method == "POST" && path == "/open-folder" {
        if let Ok(payload) = serde_json::from_str::<FileActionPayload>(body_str) {
            let p = payload.path.trim();
            if !p.is_empty() && !p.contains('\0') {
                let path_obj = std::path::Path::new(p);
                if path_obj.exists() {
                    let is_known = if let Some(state) = app.try_state::<crate::AppState>() {
                        if let Ok(conn) = state.db_conn.lock() {
                            conn.query_row(
                                "SELECT 1 FROM downloads WHERE file_path = ?1 LIMIT 1",
                                rusqlite::params![p],
                                |_| Ok(()),
                            )
                            .is_ok()
                        } else {
                            false
                        }
                    } else {
                        false
                    };

                    if is_known {
                        use tauri_plugin_opener::OpenerExt;
                        if path_obj.is_file() {
                            let _ = app.opener().reveal_item_in_dir(p);
                        } else {
                            let _ = app.opener().open_path(p, None::<&str>);
                        }
                        let body = serde_json::json!({"success": true}).to_string();
                        let resp = format!(
                            "HTTP/1.1 200 OK\r\nContent-Type: application/json\r\nContent-Length: {}\r\n{}\r\n\r\n{}",
                            body.len(),
                            cors_headers,
                            body
                        );
                        let _ = stream.write_all(resp.as_bytes());
                        let _ = stream.flush();
                        return;
                    }
                }
            }
        }
        let body = serde_json::json!({"error": "invalid_or_forbidden_path"}).to_string();
        let resp = format!(
            "HTTP/1.1 400 Bad Request\r\nContent-Type: application/json\r\nContent-Length: {}\r\n{}\r\n\r\n{}",
            body.len(),
            cors_headers,
            body
        );
        let _ = stream.write_all(resp.as_bytes());
        let _ = stream.flush();
        return;
    }

    // ─── Route: /remove-download ───
    if method == "POST" && (path == "/remove-download" || path == "/hide-download" || path == "/delete-download") {
        #[derive(serde::Deserialize)]
        struct RemovePayload {
            id: String,
        }
        if let Ok(payload) = serde_json::from_str::<RemovePayload>(body_str) {
            let id = payload.id.trim();
            if !id.is_empty() {
                if let Some(state) = app.try_state::<crate::AppState>() {
                    if let Ok(conn) = state.db_conn.lock() {
                        let _ = crate::db::hide_download(&conn, id);
                        let _ = app.emit("history-updated", ());
                        let body = serde_json::json!({"success": true}).to_string();
                        let resp = format!(
                            "HTTP/1.1 200 OK\r\nContent-Type: application/json\r\nContent-Length: {}\r\n{}\r\n\r\n{}",
                            body.len(),
                            cors_headers,
                            body
                        );
                        let _ = stream.write_all(resp.as_bytes());
                        let _ = stream.flush();
                        return;
                    }
                }
            }
        }
        let body = serde_json::json!({"error": "invalid_request"}).to_string();
        let resp = format!(
            "HTTP/1.1 400 Bad Request\r\nContent-Type: application/json\r\nContent-Length: {}\r\n{}\r\n\r\n{}",
            body.len(),
            cors_headers,
            body
        );
        let _ = stream.write_all(resp.as_bytes());
        let _ = stream.flush();
        return;
    }

    // ─── Route: /download ───
    if method == "POST" && path.starts_with("/download") {
        if let Ok(payload) = serde_json::from_str::<DownloadPayload>(body_str) {
            let clean_url = payload.url.trim().to_string();
            if is_safe_web_url(&clean_url) {
                if crate::metadata::is_known_drm_service(&clean_url) {
                    let body = serde_json::json!({
                        "error": "drm_protected",
                        "message": "This platform uses hardware-level DRM encryption and cannot be downloaded."
                    }).to_string();
                    let resp = format!(
                        "HTTP/1.1 400 Bad Request\r\nContent-Type: application/json\r\nContent-Length: {}\r\n{}\r\n\r\n{}",
                        body.len(),
                        cors_headers,
                        body
                    );
                    let _ = stream.write_all(resp.as_bytes());
                    let _ = stream.flush();
                    return;
                }

                if let Some(win) = app.get_webview_window("main") {
                    let _ = win.show();
                    let _ = win.unminimize();
                    let _ = win.set_focus();
                }
                let _ = app.emit("open-url", clean_url);

                let body = serde_json::json!({"status": "queued"}).to_string();
                let resp = format!(
                    "HTTP/1.1 200 OK\r\nContent-Type: application/json\r\nContent-Length: {}\r\n{}\r\n\r\n{}",
                    body.len(),
                    cors_headers,
                    body
                );
                let _ = stream.write_all(resp.as_bytes());
                let _ = stream.flush();
                return;
            }
        }

        let body = serde_json::json!({"error": "invalid_url", "message": "URL must be a valid public HTTP or HTTPS web address."}).to_string();
        let resp = format!(
            "HTTP/1.1 400 Bad Request\r\nContent-Type: application/json\r\nContent-Length: {}\r\n{}\r\n\r\n{}",
            body.len(),
            cors_headers,
            body
        );
        let _ = stream.write_all(resp.as_bytes());
        let _ = stream.flush();
        return;
    }

    // ─── Route: /batch-download ───
    if method == "POST" && (path == "/batch-download" || path == "/batch") {
        if let Ok(payload) = serde_json::from_str::<BatchDownloadPayload>(body_str) {
            let mut target_urls: Vec<String> = Vec::new();
            for u in payload.urls.into_iter().take(100) {
                let clean = u.trim().to_string();
                if is_safe_web_url(&clean) && !crate::metadata::is_known_drm_service(&clean) {
                    target_urls.push(clean);
                }
            }

            if !target_urls.is_empty() {
                if let Some(win) = app.get_webview_window("main") {
                    let _ = win.show();
                    let _ = win.unminimize();
                    let _ = win.set_focus();
                }
                let count = target_urls.len();
                let _ = app.emit("open-batch-urls", target_urls);

                let body = serde_json::json!({"status": "queued", "count": count}).to_string();
                let resp = format!(
                    "HTTP/1.1 200 OK\r\nContent-Type: application/json\r\nContent-Length: {}\r\n{}\r\n\r\n{}",
                    body.len(),
                    cors_headers,
                    body
                );
                let _ = stream.write_all(resp.as_bytes());
                let _ = stream.flush();
                return;
            }
        }

        let body = serde_json::json!({"error": "no_valid_urls", "message": "No valid public HTTP or HTTPS web addresses provided."}).to_string();
        let resp = format!(
            "HTTP/1.1 400 Bad Request\r\nContent-Type: application/json\r\nContent-Length: {}\r\n{}\r\n\r\n{}",
            body.len(),
            cors_headers,
            body
        );
        let _ = stream.write_all(resp.as_bytes());
        let _ = stream.flush();
        return;
    }

    let body = "Not Found";
    let resp = format!(
        "HTTP/1.1 404 Not Found\r\nContent-Length: {}\r\n{}\r\n\r\n{}",
        body.len(),
        cors_headers,
        body
    );
    let _ = stream.write_all(resp.as_bytes());
    let _ = stream.flush();
}

/// Returns the current local loopback bridge token for extension pairing
#[tauri::command]
pub fn get_bridge_token(app: tauri::AppHandle) -> Result<String, String> {
    Ok(get_or_create_bridge_token(&app))
}

/// Returns the currently paired browser extension origin (if any)
#[tauri::command]
pub fn get_paired_extension(app: tauri::AppHandle) -> Result<Option<String>, String> {
    if let Some(state) = app.try_state::<crate::AppState>() {
        if let Ok(conn) = state.db_conn.lock() {
            let settings = crate::db::get_all_settings(&conn).unwrap_or_default();
            if let Some(paired) = settings.get("paired_extension") {
                if !paired.trim().is_empty() {
                    return Ok(Some(paired.trim().to_string()));
                }
            }
        }
    }
    Ok(None)
}

/// Resets extension pairing so a new browser extension or reinstalled profile can pair
#[tauri::command]
pub fn reset_extension_pairing(app: tauri::AppHandle) -> Result<(), String> {
    if let Some(state) = app.try_state::<crate::AppState>() {
        if let Ok(conn) = state.db_conn.lock() {
            crate::db::save_setting(&conn, "paired_extension", "")
                .map_err(|e| e.to_string())?;
            return Ok(());
        }
    }
    Err("Database unavailable".to_string())
}
