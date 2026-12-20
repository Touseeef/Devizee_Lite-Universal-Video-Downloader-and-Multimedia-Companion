use serde::{Deserialize, Serialize};
use std::io::{BufRead, BufReader, Read};
use std::path::PathBuf;
use std::process::{Command, Stdio};
use std::sync::{Arc, Mutex};
use tauri::{Emitter, Manager};

use crate::db;
use crate::engine::{get_ffmpeg_path, get_ffprobe_path, get_yt_dlp_path};
use crate::is_safe_to_kill;
use crate::metadata::cookies_args;
use crate::status::DownloadStatus;
use crate::AppState;

#[cfg(target_os = "windows")]
use std::os::windows::process::CommandExt;

/// Progress event emitted to the frontend in real time
#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct DownloadProgressPayload {
    pub task_id: String,
    pub percent: f32,
    pub speed: String,
    pub eta: String,
    pub status: DownloadStatus,
    pub error_code: Option<String>,
    pub error: Option<String>,
    pub file_path: Option<String>,
    pub downloaded_bytes: Option<String>,
    pub total_bytes: Option<String>,
    #[serde(default)]
    pub format: Option<String>,
}

/// Probes a downloaded media file using ffprobe to extract actual resolution and codec.
pub fn probe_file_format(
    app: &tauri::AppHandle,
    file_path: &std::path::Path,
    is_audio_only: bool,
    download_sections: Option<&str>,
) -> Option<String> {
    let ffprobe_path = get_ffprobe_path(app)?;

    // 1. Video stream probe: query v:0 codec_name and height
    if !is_audio_only {
        let mut cmd = Command::new(&ffprobe_path);
        cmd.args([
            "-v",
            "error",
            "-select_streams",
            "v:0",
            "-show_entries",
            "stream=codec_name,width,height",
            "-of",
            "csv=p=0",
        ]);
        cmd.arg(file_path);
        #[cfg(target_os = "windows")]
        cmd.creation_flags(0x08000000); // CREATE_NO_WINDOW

        if let Ok(output) = cmd.output() {
            if output.status.success() {
                let stdout = String::from_utf8_lossy(&output.stdout);
                let trimmed = stdout.trim();
                if !trimmed.is_empty() {
                    let parts: Vec<&str> = trimmed
                        .split([',', '\n', '\r'])
                        .filter(|s| !s.trim().is_empty())
                        .collect();
                    let mut codec_found: Option<String> = None;
                    let mut width_found: Option<u64> = None;
                    let mut height_found: Option<u64> = None;

                    for part in parts {
                        let p = part.trim();
                        if let Ok(num) = p.parse::<u64>() {
                            if width_found.is_none() {
                                width_found = Some(num);
                            } else if height_found.is_none() {
                                height_found = Some(num);
                            }
                        } else if !p.is_empty() {
                            codec_found = Some(p.to_string());
                        }
                    }

                    let (w, h) = match (width_found, height_found) {
                        (Some(w), Some(h)) => (w.max(h), w.min(h)),
                        (Some(w), None) => (w, 0),
                        (None, Some(h)) => (0, h),
                        _ => (0, 0),
                    };

                    if w > 0 || h > 0 {
                        let codec_lower = codec_found.as_deref().unwrap_or("").to_lowercase();
                        let codec_label = match codec_lower.as_str() {
                            "av01" | "av1" => "AV1",
                            "vp9" | "vp09" => "VP9",
                            "h264" | "avc" | "avc1" => "H.264",
                            "hevc" | "h265" | "hev1" | "hvc1" => "HEVC",
                            "vp8" => "VP8",
                            other if !other.is_empty() => other,
                            _ => "Video",
                        };

                        let res_label = if w >= 7680 || h >= 4320 {
                            "8K".to_string()
                        } else if w >= 3840 || h >= 2160 {
                            "4K".to_string()
                        } else if w >= 2560 || h >= 1440 {
                            "2K".to_string()
                        } else if w >= 1920 || h >= 1080 {
                            "1080p".to_string()
                        } else if w >= 1280 || h >= 720 {
                            "720p".to_string()
                        } else if w >= 854 || h >= 480 {
                            "480p".to_string()
                        } else if w >= 640 || h >= 360 {
                            "360p".to_string()
                        } else if w >= 426 || h >= 240 {
                            "240p".to_string()
                        } else if w >= 256 || h >= 144 {
                            "144p".to_string()
                        } else {
                            format!("{}p", h.max(w))
                        };

                        let clip_suffix = if download_sections
                            .map(|s| !s.trim().is_empty())
                            .unwrap_or(false)
                        {
                            format!(" [Clip {}]", download_sections.unwrap().trim())
                        } else {
                            String::new()
                        };

                        return Some(format!("{} ({}){}", res_label, codec_label, clip_suffix));
                    }
                }
            }
        }
    }

    // 2. Audio-only stream probe: query a:0 codec_name
    let mut cmd_audio = Command::new(&ffprobe_path);
    cmd_audio.args([
        "-v",
        "error",
        "-select_streams",
        "a:0",
        "-show_entries",
        "stream=codec_name",
        "-of",
        "csv=p=0",
    ]);
    cmd_audio.arg(file_path);
    #[cfg(target_os = "windows")]
    cmd_audio.creation_flags(0x08000000);

    if let Ok(output) = cmd_audio.output() {
        if output.status.success() {
            let stdout = String::from_utf8_lossy(&output.stdout);
            let codec = stdout.trim();
            if !codec.is_empty() {
                let codec_lower = codec.to_lowercase();
                let codec_label = match codec_lower.as_str() {
                    "aac" | "mp4a" => "AAC",
                    "mp3" => "MP3",
                    "opus" => "Opus",
                    "flac" => "FLAC",
                    "vorbis" => "Vorbis",
                    "wav" | "pcm_s16le" => "WAV",
                    other => other,
                };
                let clip_suffix = if download_sections
                    .map(|s| !s.trim().is_empty())
                    .unwrap_or(false)
                {
                    format!(" [Clip {}]", download_sections.unwrap().trim())
                } else {
                    String::new()
                };
                return Some(format!("Audio ({}){}", codec_label, clip_suffix));
            }
        }
    }

    None
}

pub(crate) fn categorize_error(stderr: &str) -> &'static str {
    let lower = stderr.to_lowercase();
    if lower.contains("no space left on device")
        || lower.contains("disk full")
        || lower.contains("not enough space")
        || lower.contains("os error 112")
    {
        "disk_full"
    } else if lower.contains("could not copy")
        || lower.contains("cookie database")
        || lower.contains("failed to decrypt with dpapi")
        || (lower.contains("permission denied") && lower.contains("cookie"))
    {
        "cookie_locked"
    } else if lower.contains("sign in to confirm")
        || lower.contains("not a bot")
        || lower.contains("bot detection")
        || lower.contains("cookies-from-browser")
        || lower.contains("sign in to confirm your age")
        || lower.contains("age-restricted")
        || lower.contains("login required")
        || lower.contains("requires login")
        || lower.contains("account login required")
        || lower.contains("private video")
        || lower.contains("this video is private")
    {
        "auth_required"
    } else if lower.contains("http error 429")
        || lower.contains("too many requests")
        || lower.contains("rate-limit")
        || lower.contains("rate limit")
    {
        "rate_limited"
    } else if lower.contains("unable to extract")
        || lower.contains("extractor error")
        || lower.contains("youtube said")
        || lower.contains("please report this issue")
        || lower.contains("update yt-dlp")
        || lower.contains("nsig extraction failed")
        || lower.contains("js player")
        || lower.contains("signature extraction failed")
    {
        "engine_update_required"
    } else if lower.contains("video unavailable")
        || lower.contains("video is unavailable")
        || lower.contains("unavailable")
        || lower.contains("this video has been removed")
        || lower.contains("copyright claim")
        || lower.contains("not available in your country")
        || lower.contains("requested format is not available")
        || lower.contains("http error 404")
        || lower.contains("http error 403")
    {
        "unavailable"
    } else if lower.contains("timed out")
        || lower.contains("timeout")
        || lower.contains("socket timeout")
        || lower.contains("read timeout")
        || lower.contains("connection timed out")
    {
        "network_timeout"
    } else if lower.contains("network is unreachable")
        || lower.contains("connection refused")
        || lower.contains("connection reset")
        || lower.contains("unable to download webpage")
        || lower.contains("temporary failure in name resolution")
        || lower.contains("getaddrinfo failed")
        || lower.contains("errno 11001")
        || lower.contains("ssl: certificate_verify_failed")
        || lower.contains("http error 5")
    {
        "network"
    } else if lower.contains("verification failed") || lower.contains("corrupt") {
        "verification_failed"
    } else {
        "unknown"
    }
}

pub(crate) fn friendly_user_error(error_code: &str) -> &'static str {
    match error_code {
        "disk_full" => "Not enough disk space. Please free up space on your drive or select a different download folder.",
        "cookie_locked" => "Chrome is locking its cookie database. Close Chrome or disable 'Use Chrome Session' in Settings.",
        "auth_required" => "This video requires you to be signed in. Go to Settings > Accounts & Sessions to Sign In.",
        "auth_expired" => "Your session has expired. Please go to Settings > Accounts & Sessions to re-login.",
        "rate_limited" => "Rate limit or bot check detected. Please sign in via Settings > Accounts & Sessions or wait a short moment.",
        "engine_update_required" => "Update extraction engine: video platform format changed. Please update the engine in Settings.",
        "unavailable" => "This video is unavailable, private, or has been removed by the platform.",
        "network_timeout" => "Network timeout. Please check your internet connection and try again.",
        "network" => "Network connection error. Please check your internet connection and try again.",
        "verification_failed" => "Media file stream integrity verification failed. Please try downloading again.",
        "spawn_failed" => "Failed to start download process. Please restart Devizee.",
        _ => "Download failed. Update the engine if the issue persists.",
    }
}

/// Robust Filename Sanitizer:
/// Strips garbage tokens like "Official_Music_Video", video IDs "[Pd1yGW-g2T8]",
/// normalizes underscores to separators/spaces (e.g. Ashke_Music_Video_Karan_Aujla_Mxrci_Aujla_Szn_1 [Pd1yGW-g2T8] -> Ashke - Karan Aujla),
/// removes forbidden Windows characters, protects against Windows reserved device names, and caps length safely.
pub fn sanitize_clean_stem(raw_stem: &str) -> String {
    let mut s = raw_stem.trim().to_string();

    // 1. Remove bracketed video ID at the end: e.g. [Pd1yGW-g2T8] or [dQw4w9WgXcQ]
    if let Some(open_idx) = s.rfind('[') {
        if let Some(close_idx) = s.rfind(']') {
            if close_idx > open_idx && close_idx == s.len() - 1 {
                let inside = &s[open_idx + 1..close_idx];
                if inside.len() >= 6
                    && inside.len() <= 15
                    && inside
                        .chars()
                        .all(|c| c.is_alphanumeric() || c == '_' || c == '-')
                {
                    s = s[..open_idx].trim().to_string();
                }
            }
        }
    }

    // 2. Remove common garbage phrases with underscores or spaces or brackets
    let garbage_phrases = [
        "Official_Music_Video",
        "Official Music Video",
        "(Official Music Video)",
        "[Official Music Video]",
        "Official_Video",
        "Official Video",
        "(Official Video)",
        "[Official Video]",
        "Music_Video",
        "Music Video",
        "(Music Video)",
        "[Music Video]",
        "Official_Audio",
        "Official Audio",
        "(Official Audio)",
        "[Official Audio]",
        "Audio_Video",
        "Audio Video",
        "Full_Video",
        "Full Video",
        "Full_Song",
        "Full Song",
        "Lyric_Video",
        "Lyric Video",
        "(Lyric Video)",
        "[Lyric Video]",
        "Lyrics_Video",
        "Lyrics Video",
        "Official_Lyric_Video",
        "Official Lyric Video",
        "Official_Visualizer",
        "Official Visualizer",
        "Visualizer",
        "4K_Video",
        "4K Video",
        "HD_Video",
        "HD Video",
        "1080p_60fps",
        "1080p",
        "4K_60FPS",
        "4K",
        "HD",
        "MV",
        "Mxrci",
        "Aujla_Szn_1",
        "Aujla Szn 1",
        "Prod_by",
        "Prod by",
    ];

    for phrase in garbage_phrases {
        // Case-insensitive replacement with segment separator " - "
        loop {
            let lower = s.to_lowercase();
            let target = phrase.to_lowercase();
            if let Some(pos) = lower.find(&target) {
                s.replace_range(pos..pos + target.len(), " - ");
            } else {
                break;
            }
        }
    }

    // 3. Delimiters: replace pipes | with " - "
    s = s.replace('|', " - ");

    // 4. Underscores to spaces
    s = s.replace('_', " ");

    // 5. Clean up multiple dashes and spaces
    while s.contains("  ") {
        s = s.replace("  ", " ");
    }
    while s.contains("--") {
        s = s.replace("--", "-");
    }
    while s.contains(" - - ") {
        s = s.replace(" - - ", " - ");
    }

    // 6. Split by " - " and filter out redundant/empty chunks
    let parts: Vec<&str> = s
        .split(" - ")
        .map(|p| p.trim().trim_matches(['-', '.', ',', '_']))
        .filter(|p| !p.is_empty() && *p != "-")
        .collect();

    let mut result = if parts.len() > 1 {
        parts.join(" - ")
    } else {
        s.trim().to_string()
    };

    // 7. Strip forbidden Windows characters: < > : " / \ | ? * and control chars
    result = result
        .chars()
        .filter(|&c| {
            !matches!(c, '<' | '>' | ':' | '"' | '/' | '\\' | '|' | '?' | '*') && !c.is_control()
        })
        .collect::<String>()
        .trim()
        .trim_matches(['.', '-', ' '])
        .to_string();

    // 8. Handle Windows reserved device names: CON, PRN, AUX, NUL, COM1-9, LPT1-9
    const RESERVED: &[&str] = &[
        "CON", "PRN", "AUX", "NUL", "COM1", "COM2", "COM3", "COM4", "COM5", "COM6", "COM7", "COM8",
        "COM9", "LPT1", "LPT2", "LPT3", "LPT4", "LPT5", "LPT6", "LPT7", "LPT8", "LPT9",
    ];
    let upper = result.to_uppercase();
    if RESERVED.iter().any(|&r| upper == r) {
        result = format!("_{}", result);
    }

    // 9. Enforce length limits (Windows MAX_PATH safety, cap stem to 120 chars)
    if result.len() > 120 {
        result.truncate(120);
        result = result.trim_end_matches([' ', '-', '.']).to_string();
    }

    if result.is_empty() {
        "download".to_string()
    } else {
        result
    }
}

/// Max size of downloads.log before rotation. If the file exceeds this
/// size, it is renamed to downloads.log.1 (replacing any previous .1) and
/// a fresh downloads.log is created. Disk usage stays bounded at ~2x this.
const MAX_LOG_SIZE: u64 = 5 * 1024 * 1024; // 5 MB

fn rotate_log_if_needed(log_file: &std::path::Path) {
    // Only rotate if the file exists and exceeds the cap
    let size = match std::fs::metadata(log_file) {
        Ok(m) => m.len(),
        Err(_) => return, // doesn't exist — nothing to rotate
    };
    if size < MAX_LOG_SIZE {
        return;
    }

    let backup = log_file.with_extension("log.1");
    // Remove the old backup if it exists (ignore errors — we're about to
    // overwrite it anyway, and losing the previous .1 is acceptable)
    let _ = std::fs::remove_file(&backup);
    // Move the current file to .1
    if std::fs::rename(log_file, &backup).is_err() {
        // If rename fails (file locked, permission), truncate as fallback
        // so we don't infinitely grow.
        let _ = std::fs::write(log_file, b"");
    }
}

fn sanitize_url_for_logging(url: &str) -> String {
    if let Some(idx) = url.find('?') {
        format!("{}?[REDACTED_QUERY]", &url[..idx])
    } else {
        url.to_string()
    }
}

fn sanitize_stderr_for_logging(stderr: &str) -> String {
    let mut cleaned = stderr.to_string();
    if let Ok(userprofile) = std::env::var("USERPROFILE") {
        if !userprofile.is_empty() {
            cleaned = cleaned.replace(&userprofile, "%USERPROFILE%");
        }
    }
    if let Ok(localappdata) = std::env::var("LOCALAPPDATA") {
        if !localappdata.is_empty() {
            cleaned = cleaned.replace(&localappdata, "%LOCALAPPDATA%");
        }
    }
    // Redact cookie paths and cookie arguments
    let mut sanitized_lines = Vec::new();
    for line in cleaned.lines() {
        if line.contains("--cookies") || line.contains("cookies.txt") || line.contains(".enc") {
            sanitized_lines.push("[REDACTED_COOKIE_DIAGNOSTIC]");
        } else {
            sanitized_lines.push(line);
        }
    }
    sanitized_lines.join("\n")
}

pub(crate) fn log_download_error(
    app: &tauri::AppHandle,
    task_id: &str,
    url: &str,
    error_code: &str,
    stderr: &str,
) {
    if let Ok(app_dir) = app.path().app_local_data_dir() {
        let logs_dir = app_dir.join("logs");
        let _ = std::fs::create_dir_all(&logs_dir);
        let log_file = logs_dir.join("downloads.log");

        // Rotate BEFORE opening for append so a giant file doesn't block us.
        rotate_log_if_needed(&log_file);

        use std::io::Write;
        if let Ok(mut file) = std::fs::OpenOptions::new()
            .create(true)
            .append(true)
            .open(log_file)
        {
            let timestamp = std::time::SystemTime::now()
                .duration_since(std::time::UNIX_EPOCH)
                .unwrap_or_default()
                .as_secs();
            let safe_url = sanitize_url_for_logging(url);
            let safe_stderr = sanitize_stderr_for_logging(stderr);
            let _ = writeln!(
                file,
                "[{}] Task: {} | URL: {} | Code: {}\nStderr:\n{}\n----------------------------------------",
                timestamp, task_id, safe_url, error_code, safe_stderr
            );
        }
    }
}

pub(crate) fn append_task_log_entry(app: &tauri::AppHandle, task_id: &str, line: &str) {
    let sanitized = sanitize_stderr_for_logging(line);
    if let Some(state) = app.try_state::<crate::AppState>() {
        if let Ok(mut logs_map) = state.active_task_logs.lock() {
            if let Some(list) = logs_map.get_mut(task_id) {
                if list.len() < 1000 {
                    list.push(sanitized);
                }
            } else {
                let mut list = Vec::new();
                list.push(sanitized);
                logs_map.insert(task_id.to_string(), list);
            }
        }
    }
}

pub(crate) fn flush_task_log_to_disk(app: &tauri::AppHandle, task_id: &str) {
    if !task_id.chars().all(|c| c.is_alphanumeric() || c == '-' || c == '_') {
        return;
    }
    if let Ok(app_dir) = app.path().app_local_data_dir() {
        let task_logs_dir = app_dir.join("logs").join("tasks");
        let _ = std::fs::create_dir_all(&task_logs_dir);
        let log_file = task_logs_dir.join(format!("{}.log", task_id));

        let lines_to_write = if let Some(state) = app.try_state::<crate::AppState>() {
            if let Ok(mut logs_map) = state.active_task_logs.lock() {
                logs_map.remove(task_id)
            } else {
                None
            }
        } else {
            None
        };

        if let Some(lines) = lines_to_write {
            let content = lines.join("\n");
            let _ = std::fs::write(log_file, content);
        }
    }
}

/// Retrieves the sanitized terminal log for a task (active or completed)
#[tauri::command]
pub fn get_task_log(app: tauri::AppHandle, task_id: String) -> Result<String, String> {
    if !task_id.chars().all(|c| c.is_alphanumeric() || c == '-' || c == '_') {
        return Err("Invalid task ID".to_string());
    }
    // 1. Check live in-memory logs
    if let Some(state) = app.try_state::<crate::AppState>() {
        if let Ok(logs_map) = state.active_task_logs.lock() {
            if let Some(lines) = logs_map.get(&task_id) {
                if !lines.is_empty() {
                    return Ok(lines.join("\n"));
                }
            }
        }
    }

    // 2. Check per-task disk log
    if let Ok(app_dir) = app.path().app_local_data_dir() {
        let task_log = app_dir.join("logs").join("tasks").join(format!("{}.log", task_id));
        if task_log.exists() {
            if let Ok(content) = std::fs::read_to_string(&task_log) {
                if !content.trim().is_empty() {
                    return Ok(content);
                }
            }
        }

        // 3. Fallback: check downloads.log
        let main_log = app_dir.join("logs").join("downloads.log");
        if main_log.exists() {
            if let Ok(content) = std::fs::read_to_string(&main_log) {
                let marker = format!("Task: {}", task_id);
                let sections: Vec<&str> = content.split("----------------------------------------").collect();
                for sec in sections.iter().rev() {
                    if sec.contains(&marker) {
                        return Ok(sec.trim().to_string());
                    }
                }
            }
        }
    }

    Ok("No log entries recorded for this task yet.".to_string())
}

// ─── W3-2: Disk space pre-flight ───
// Query free bytes on the volume containing the given path. Uses the
// widest-available Windows API. Returns None on non-Windows or if the
// query fails (caller should treat as "unknown, proceed anyway").
#[cfg(target_os = "windows")]
pub(crate) fn free_space_bytes_for_path(path: &std::path::Path) -> Option<u64> {
    use std::os::windows::ffi::OsStrExt;
    use windows_sys::Win32::Storage::FileSystem::GetDiskFreeSpaceExW;

    // Canonicalize the parent directory (the file itself may not exist yet)
    let dir = if path.is_dir() {
        path.to_path_buf()
    } else {
        path.parent()?.to_path_buf()
    };
    // If the target dir doesn't exist yet, walk up until we find an existing one
    let mut probe = dir.as_path();
    while !probe.exists() {
        probe = probe.parent()?;
    }

    let wide: Vec<u16> = std::ffi::OsStr::new(probe)
        .encode_wide()
        .chain(std::iter::once(0))
        .collect();

    let mut free_bytes: u64 = 0;
    let mut total_bytes: u64 = 0;
    let mut total_free: u64 = 0;

    let ok = unsafe {
        GetDiskFreeSpaceExW(
            wide.as_ptr(),
            &mut free_bytes as *mut u64,
            &mut total_bytes as *mut u64,
            &mut total_free as *mut u64,
        )
    };

    if ok == 0 {
        None
    } else {
        // On older Windows without large-disk support, total_free is authoritative
        Some(if total_free > 0 {
            total_free
        } else {
            free_bytes
        })
    }
}

#[cfg(not(target_os = "windows"))]
pub(crate) fn free_space_bytes_for_path(_path: &std::path::Path) -> Option<u64> {
    None
}

/// Single Source of Truth for Output Path Resolution
#[allow(clippy::too_many_arguments)]
pub(crate) fn resolve_output_dir(
    app: &tauri::AppHandle,
    base_dir: Option<String>,
    video_dir: Option<String>,
    audio_dir: Option<String>,
    docs_dir: Option<String>,
    comp_dir: Option<String>,
    prog_dir: Option<String>,
    ext: &str,
    is_audio_only: bool,
) -> PathBuf {
    let home_downloads = app
        .path()
        .download_dir()
        .unwrap_or_else(|_| PathBuf::from("."));
    let default_base = home_downloads.join("Devizee");

    let resolved_base = match base_dir {
        Some(dir) if !dir.trim().is_empty() => {
            let p = PathBuf::from(dir.trim());
            if p.is_absolute() {
                p
            } else {
                let trimmed = dir
                    .trim()
                    .trim_start_matches("Downloads/")
                    .trim_start_matches("Downloads\\");
                home_downloads.join(trimmed)
            }
        }
        _ => default_base,
    };

    let ext_lower = ext.to_lowercase();
    let ext_str = ext_lower.as_str();

    let (default_subfolder, target_override) =
        if is_audio_only || ["mp3", "m4a", "flac", "wav", "opus", "aac"].contains(&ext_str) {
            ("Music", audio_dir)
        } else if ["mp4", "mkv", "webm", "avi", "mov"].contains(&ext_str) {
            ("Videos", video_dir)
        } else if ["zip", "rar", "7z", "tar", "gz"].contains(&ext_str) {
            ("Compressed", comp_dir)
        } else if ["exe", "msi", "apk", "dmg"].contains(&ext_str) {
            ("Programs", prog_dir)
        } else if ["pdf", "docx", "txt", "epub"].contains(&ext_str) {
            ("Documents", docs_dir)
        } else {
            ("General", None)
        };

    match target_override {
        Some(dir) if !dir.trim().is_empty() => {
            let p = PathBuf::from(dir.trim());
            if p.is_absolute() {
                p
            } else if dir.trim().starts_with("Downloads/") || dir.trim().starts_with("Downloads\\")
            {
                let trimmed = dir
                    .trim()
                    .trim_start_matches("Downloads/")
                    .trim_start_matches("Downloads\\");
                home_downloads.join(trimmed)
            } else {
                resolved_base.join(p)
            }
        }
        _ => resolved_base.join(default_subfolder),
    }
}

// ─── W3-5: Orphan .part / .ytdl cleanup ───
// yt-dlp stages downloads as *.part and *.ytdl files. If a download is
// cancelled or the app crashes, those stay behind. On startup we walk the
// download root and remove any temp file older than 48 hours. Files newer
// than 48h are left alone (they may belong to a paused/interrupted task).
pub(crate) fn cleanup_orphan_part_files(root: &std::path::Path) -> usize {
    const MAX_AGE_SECS: u64 = 48 * 60 * 60; // 48 hours
    let mut removed = 0usize;
    let cutoff = std::time::SystemTime::now()
        .checked_sub(std::time::Duration::from_secs(MAX_AGE_SECS))
        .unwrap_or(std::time::SystemTime::UNIX_EPOCH);

    fn walk(dir: &std::path::Path, cutoff: std::time::SystemTime, removed: &mut usize) {
        let entries = match std::fs::read_dir(dir) {
            Ok(e) => e,
            Err(_) => return, // unreadable dir — skip silently
        };
        for entry in entries.flatten() {
            let path = entry.path();
            let meta = match entry.metadata() {
                Ok(m) => m,
                Err(_) => continue,
            };
            if meta.is_dir() {
                let dir_name = path.file_name().and_then(|n| n.to_str()).unwrap_or("");
                if dir_name == ".devizee_tmp" {
                    if let Ok(subentries) = std::fs::read_dir(&path) {
                        for sub in subentries.flatten() {
                            let sub_path = sub.path();
                            if let Ok(sub_meta) = sub.metadata() {
                                if let Ok(mtime) = sub_meta.modified() {
                                    if mtime < cutoff {
                                        if sub_meta.is_dir() {
                                            if std::fs::remove_dir_all(&sub_path).is_ok() {
                                                *removed += 1;
                                            }
                                        } else if std::fs::remove_file(&sub_path).is_ok() {
                                            *removed += 1;
                                        }
                                    }
                                }
                            }
                        }
                    }
                    continue;
                }
                walk(&path, cutoff, removed);
                continue;
            }
            if !meta.is_file() {
                continue;
            }
            let ext = path
                .extension()
                .and_then(|e| e.to_str())
                .map(|s| s.to_lowercase());
            let is_temp = matches!(ext.as_deref(), Some("part") | Some("ytdl") | Some("temp"));
            if !is_temp {
                continue;
            }
            if let Ok(mtime) = meta.modified() {
                if mtime < cutoff && std::fs::remove_file(&path).is_ok() {
                    *removed += 1;
                }
            }
        }
    }

    walk(root, cutoff, &mut removed);
    removed
}

/// Helper to identify temporary staging, multi-stream, and incomplete download files:
/// Matches .part, .ytdl, .temp.*, and multi-stream intermediate files (.f140.m4a, .f609.mp4, etc.)
pub(crate) fn is_intermediate_staging_file(fname: &str, video_id: &str, title_stem: &str) -> bool {
    let id_pattern = if video_id.is_empty() {
        String::new()
    } else {
        format!("[{}]", video_id)
    };
    let matches_video =
        !video_id.is_empty() && (fname.contains(video_id) || fname.contains(&id_pattern));
    let matches_title =
        !title_stem.is_empty() && title_stem.len() >= 3 && fname.contains(title_stem);
    if !matches_video && !matches_title {
        return false;
    }

    if fname.ends_with(".part") || fname.ends_with(".ytdl") || fname.contains(".temp.") {
        return true;
    }

    // Match intermediate format streams like .f140.m4a, .f609.mp4, .f137.mp4, .f137.mp4.part
    if let Some(f_idx) = fname.find(".f") {
        let rest = &fname[f_idx + 2..];
        if let Some(dot_idx) = rest.find('.') {
            let digits = &rest[..dot_idx];
            if !digits.is_empty() && digits.chars().all(|c| c.is_ascii_digit()) {
                return true;
            }
        }
    }

    false
}

/// Frontend calls this on startup with the current saveFolder path.
/// Returns the number of orphan files removed (0 if none).
#[tauri::command]
pub async fn cleanup_orphan_parts(root: String) -> Result<usize, String> {
    let trimmed = root.trim();
    if trimmed.is_empty() {
        return Ok(0);
    }
    let path = std::path::Path::new(trimmed);
    if !path.exists() || !path.is_dir() {
        return Ok(0);
    }
    // Run on a blocking task so the async runtime isn't held up by a
    // potentially large filesystem walk.
    let owned = path.to_path_buf();
    let removed = tauri::async_runtime::spawn_blocking(move || cleanup_orphan_part_files(&owned))
        .await
        .map_err(|e| format!("Cleanup task failed: {}", e))?;

    if removed > 0 {
        eprintln!(
            "[Devizee] Startup cleanup: removed {} orphan .part/.ytdl file(s)",
            removed
        );
    }
    Ok(removed)
}

/// Starts a download (spawns yt-dlp in background thread)
#[tauri::command]
#[allow(clippy::too_many_arguments)]
pub async fn start_download(
    task_id: String,
    url: String,
    title: String,
    format_id: String,
    format_label: Option<String>,
    is_audio_only: bool,
    ext: String,
    base_dir: Option<String>,
    video_dir: Option<String>,
    audio_dir: Option<String>,
    docs_dir: Option<String>,
    comp_dir: Option<String>,
    prog_dir: Option<String>,
    temp_dir: Option<String>,
    speed_limit: Option<String>,
    proxy: Option<String>,
    custom_flags: Option<String>,
    scan_antivirus: Option<bool>,
    download_sections: Option<String>,
    cookies_from_browser: Option<String>,
    filename_template: Option<String>,
    estimated_size_bytes: Option<u64>,
    download_subtitles: Option<bool>,
    subtitle_languages: Option<String>,
    subtitles_in_subfolder: Option<bool>,
    subtitles_dir: Option<String>,
    allow_insecure_ssl: Option<bool>,
    app: tauri::AppHandle,
) -> Result<(), String> {
    if !crate::bridge::is_safe_web_url(&url) {
        return Err(
            "Invalid or forbidden URL. Only public HTTP/HTTPS URLs are supported.".to_string(),
        );
    }

    let url = crate::metadata::sanitize_media_url_for_metadata(&url);

    let yt_dlp_path = get_yt_dlp_path(&app)?;
    let ffmpeg_path_opt = get_ffmpeg_path(&app);

    const VALID_EXTENSIONS: &[&str] = &[
        "mp4", "webm", "mkv", "mov", "avi", "flv", "wmv", "mp3", "m4a", "wav", "flac", "opus",
        "aac", "ogg",
    ];
    let ext_lower = ext.to_lowercase();
    let mut ext = if VALID_EXTENSIONS.contains(&ext_lower.as_str()) {
        ext_lower
    } else if is_audio_only {
        "mp3".to_string()
    } else {
        "mp4".to_string()
    };
    // SPRINT FIX: If ext is webm, fall back immediately to mp4 (or opus for audio)
    if ext == "webm" {
        ext = if is_audio_only {
            "opus".to_string()
        } else {
            "mp4".to_string()
        };
    }

    let download_dir = resolve_output_dir(
        &app,
        base_dir.clone(),
        video_dir,
        audio_dir,
        docs_dir,
        comp_dir,
        prog_dir,
        &ext,
        is_audio_only,
    );

    // Edge Case: Validate destination directory write access / drive connectivity
    if !download_dir.exists() {
        if let Err(e) = std::fs::create_dir_all(&download_dir) {
            return Err(format!(
                "Cannot access download destination '{:?}': {}. Please check folder permissions or external drive connection.",
                download_dir, e
            ));
        }
    }

    let canonical_download_dir = download_dir
        .canonicalize()
        .unwrap_or_else(|_| download_dir.clone());

    // ─── W3-2: Disk-space pre-flight ───
    // If the caller provided an estimated size, verify at least that much
    // space is available (plus a 500 MB safety margin). This catches the
    // "50 GB download onto a 40 GB drive" case before we spawn yt-dlp and
    // trash the volume.
    if let Some(estimated) = estimated_size_bytes {
        const SAFETY_MARGIN_BYTES: u64 = 500 * 1024 * 1024; // 500 MB
        if let Some(free) = free_space_bytes_for_path(&download_dir) {
            let required = estimated.saturating_add(SAFETY_MARGIN_BYTES);
            if free < required {
                let free_gb = free as f64 / 1_073_741_824.0;
                let needed_gb = required as f64 / 1_073_741_824.0;
                return Err(format!(
                    "Not enough disk space. This download needs approximately {:.2} GB free, but the destination drive only has {:.2} GB available. Free up space or choose a different folder.",
                    needed_gb, free_gb
                ));
            }
        }
    }

    let staging_base_dir = match temp_dir {
        Some(ref tdir) if !tdir.trim().is_empty() => {
            let tp = PathBuf::from(tdir.trim());
            let final_tp = if tp.is_absolute() {
                tp
            } else {
                download_dir.join(tp)
            };
            if !final_tp.exists() {
                let _ = std::fs::create_dir_all(&final_tp);
            }
            if !final_tp.starts_with(&download_dir)
                && !final_tp.starts_with(&canonical_download_dir)
            {
                return Err("Temporary directory escapes allowed download scope.".to_string());
            }
            final_tp
        }
        _ => {
            let base = download_dir.join(".devizee_tmp");
            let _ = std::fs::create_dir_all(&base);
            #[cfg(target_os = "windows")]
            {
                use std::os::windows::process::CommandExt;
                let _ = std::process::Command::new("attrib")
                    .args(["+h", base.to_string_lossy().as_ref()])
                    .creation_flags(0x08000000) // CREATE_NO_WINDOW
                    .output();
            }
            base
        }
    };

    // Per-job isolated temp subfolder to guarantee concurrent downloads never collide or delete each other's files
    let safe_task_dir: String = task_id
        .chars()
        .filter(|c| c.is_alphanumeric() || *c == '-' || *c == '_')
        .collect();
    let job_temp_dir = staging_base_dir.join(if safe_task_dir.is_empty() {
        "task"
    } else {
        &safe_task_dir
    });
    let _ = std::fs::create_dir_all(&job_temp_dir);
    let resolved_temp_dir = Some(job_temp_dir.clone());

    fn disambiguate_filename_template(
        target_dir: &std::path::Path,
        title: &str,
        ext: &str,
        format_label: Option<&str>,
        format_id: &str,
        is_audio_only: bool,
        download_sections: Option<&str>,
        base_template: &str,
        video_id: &str,
    ) -> String {
        let quality_tag = format_label
            .and_then(|l| {
                let lower = l.to_lowercase();
                if lower.contains("8k") || lower.contains("4320") {
                    Some("8K")
                } else if lower.contains("4k") || lower.contains("2160") {
                    Some("4K")
                } else if lower.contains("1440") || lower.contains("2k") {
                    Some("1440p")
                } else if lower.contains("1080") {
                    Some("1080p")
                } else if lower.contains("720") {
                    Some("720p")
                } else if lower.contains("480") {
                    Some("480p")
                } else if lower.contains("360") {
                    Some("360p")
                } else if lower.contains("240") {
                    Some("240p")
                } else if lower.contains("144") {
                    Some("144p")
                } else if lower.contains("320") {
                    Some("320k")
                } else if lower.contains("128") {
                    Some("128k")
                } else {
                    None
                }
            })
            .map(String::from)
            .unwrap_or_else(|| {
                if is_audio_only {
                    ext.to_uppercase()
                } else if format_id.contains("4320") {
                    "8K".to_string()
                } else if format_id.contains("2160") {
                    "4K".to_string()
                } else if format_id.contains("1440") {
                    "1440p".to_string()
                } else if format_id.contains("1080") {
                    "1080p".to_string()
                } else if format_id.contains("720") {
                    "720p".to_string()
                } else if format_id.contains("480") {
                    "480p".to_string()
                } else if format_id.contains("360") {
                    "360p".to_string()
                } else {
                    ext.to_uppercase()
                }
            });

        let clip_tag = download_sections
            .filter(|s| !s.trim().is_empty())
            .map(|s| {
                let clean = s.trim().trim_start_matches('*').replace(':', "_");
                format!(" [Clip {}]", clean)
            })
            .unwrap_or_default();

        let tag_insertion = format!(" [{quality_tag}]{clip_tag}");

        let mut template = base_template.to_string();
        if !template.contains(&format!("[{quality_tag}]")) {
            if template.contains(" [%(id)s]") {
                template = template.replace(" [%(id)s]", &format!("{tag_insertion} [%(id)s]"));
            } else if template.contains("[%(id)s]") {
                template = template.replace("[%(id)s]", &format!("{tag_insertion} [%(id)s]"));
            } else if template.contains(".%(ext)s") {
                template = template.replace(".%(ext)s", &format!("{tag_insertion}.%(ext)s"));
            } else if template.contains("%(title)s") {
                template = template.replace("%(title)s", &format!("%(title)s{tag_insertion}"));
            } else {
                template = format!("{template}{tag_insertion}");
            }
        } else if !clip_tag.is_empty() && !template.contains("[Clip") {
            if template.contains(" [%(id)s]") {
                template = template.replace(" [%(id)s]", &format!("{clip_tag} [%(id)s]"));
            } else if template.contains(".%(ext)s") {
                template = template.replace(".%(ext)s", &format!("{clip_tag}.%(ext)s"));
            }
        }

        let stem = sanitize_clean_stem(title);
        let mut collision_detected = false;
        let mut existing_matching_files: Vec<String> = Vec::new();

        if target_dir.exists() {
            if let Ok(entries) = std::fs::read_dir(target_dir) {
                for entry in entries.flatten() {
                    if let Ok(ft) = entry.file_type() {
                        if ft.is_file() {
                            let fname = entry.file_name().to_string_lossy().to_string();
                            let ext_match = entry
                                .path()
                                .extension()
                                .map(|e| e.to_string_lossy().eq_ignore_ascii_case(ext))
                                .unwrap_or(false);
                            if !ext_match {
                                continue;
                            }

                            let video_match = (!video_id.is_empty() && fname.contains(video_id))
                                || (!stem.is_empty()
                                    && (fname.starts_with(&stem) || fname.contains(&stem)));
                            if !video_match {
                                continue;
                            }

                            let quality_match = fname.contains(&format!("[{quality_tag}]"));
                            if !quality_match {
                                continue;
                            }

                            let clip_match = if !clip_tag.is_empty() {
                                fname.contains(&clip_tag)
                            } else {
                                !fname.contains("[Clip")
                            };
                            if !clip_match {
                                continue;
                            }

                            collision_detected = true;
                            existing_matching_files.push(fname);
                        }
                    }
                }
            }
        }

        if collision_detected {
            for i in 1..=100 {
                let num_needle = format!(" ({i})");
                let already_taken = existing_matching_files
                    .iter()
                    .any(|f| f.contains(&num_needle));
                if !already_taken {
                    if template.contains(" [%(id)s]") {
                        return template.replace(" [%(id)s]", &format!(" ({i}) [%(id)s]"));
                    } else if template.contains("[%(id)s]") {
                        return template.replace("[%(id)s]", &format!(" ({i}) [%(id)s]"));
                    } else if template.contains(".%(ext)s") {
                        return template.replace(".%(ext)s", &format!(" ({i}).%(ext)s"));
                    } else {
                        return format!("{template} ({i})");
                    }
                }
            }
        }

        template
    }

    let raw_template = filename_template
        .as_deref()
        .map(|s| s.trim())
        .filter(|s| !s.is_empty())
        .unwrap_or("%(title)s [%(id)s].%(ext)s");

    let video_id_from_task = {
        if let Some(idx) = task_id.rfind('-') {
            task_id[..idx].to_string()
        } else {
            task_id.clone()
        }
    };

    let template = disambiguate_filename_template(
        &download_dir,
        &title,
        &ext,
        format_label.as_deref(),
        &format_id,
        is_audio_only,
        download_sections.as_deref(),
        raw_template,
        &video_id_from_task,
    );

    // SEC-7: Block path traversal and reserved device names in the filename template.
    if template.contains("..")
        || template.contains('/')
        || template.contains('\\')
        || template.contains('\0')
        || template.chars().any(|c| c.is_control() && c != '\t')
    {
        return Err(
            "Filename template must not contain path separators, control characters, or '..'."
                .to_string(),
        );
    }

    let template_stem = template
        .split('.')
        .next()
        .unwrap_or("")
        .trim()
        .to_uppercase();
    const WINDOWS_RESERVED: &[&str] = &[
        "CON", "PRN", "AUX", "NUL", "COM1", "COM2", "COM3", "COM4", "COM5", "COM6", "COM7", "COM8",
        "COM9", "LPT1", "LPT2", "LPT3", "LPT4", "LPT5", "LPT6", "LPT7", "LPT8", "LPT9",
    ];
    if WINDOWS_RESERVED.contains(&template_stem.as_str()) {
        return Err("Filename template cannot use reserved Windows device names.".to_string());
    }

    // Edge Case: Windows 260-char MAX_PATH protection.
    let safe_template = if template.contains("%(title)s") {
        let dir_len = download_dir.to_string_lossy().len();
        let max_title_len = 240usize.saturating_sub(dir_len).clamp(30, 100);
        template.replace("%(title)s", &format!("%(title).{}B", max_title_len))
    } else {
        template.to_string()
    };

    let out_template = download_dir.join(&safe_template);
    if !out_template.starts_with(&download_dir)
        && !out_template.starts_with(&canonical_download_dir)
    {
        return Err("Output template path escapes target download directory.".to_string());
    }
    let out_template_str = out_template.to_string_lossy().to_string();

    let task_id_clone = task_id.clone();
    let app_clone = app.clone();

    let initial_file_path = Some(download_dir.to_string_lossy().to_string());
    let record = db::DownloadRecord {
        id: task_id.clone(),
        url: url.clone(),
        title: title.clone(),
        file_path: initial_file_path.clone(),
        status: DownloadStatus::Queued,
        percent: 0.0,
        format: format_label.clone().unwrap_or_else(|| format_id.clone()),
        format_id: format_id.clone(),
        date_added: std::time::SystemTime::now()
            .duration_since(std::time::UNIX_EPOCH)
            .unwrap()
            .as_secs() as i64,
        hidden: false,
        file_size: None,
        error_code: None,
        error_message: None,
    };

    // W3-4: use the shared connection from AppState instead of opening a new
    // one per download. Falls back to a fresh init only if AppState is
    // missing (should never happen in practice).
    if let Some(state) = app.try_state::<AppState>() {
        if let Ok(conn) = state.db_conn.lock() {
            let _ = db::insert_download(&conn, &record);
        }
    }

    // ─── F-09: Emit Queued, then await a concurrency slot ───
    // Emit "Queued" first so the frontend stops showing the optimistic
    // "Starting" state while we wait for a permit.
    let _ = app.emit(
        "download-progress",
        DownloadProgressPayload {
            task_id: task_id.clone(),
            percent: 0.0,
            speed: "Queued".to_string(),
            eta: "--".to_string(),
            status: DownloadStatus::Queued,
            error_code: None,
            error: None,
            file_path: initial_file_path.clone(),
            downloaded_bytes: None,
            total_bytes: None,
            format: None,
        },
    );

    // Acquire a slot from the global concurrency limiter. If all slots are
    // taken (3 concurrent downloads already running), this awaits until one
    // frees up. The permit is moved into the worker thread and released
    // automatically when the thread exits — no manual cleanup needed.
    let semaphore = app.state::<AppState>().download_semaphore.clone();
    let _permit = semaphore
        .acquire_owned()
        .await
        .map_err(|_| "Download queue was closed".to_string())?;

    let download_dir_clone = download_dir.clone();
    let url_clone = crate::metadata::sanitize_media_url_for_metadata(&url);
    let (auth_cookie_args, staged_cookie_path, cookie_site) =
        crate::auth::get_ephemeral_cookie_args(&url_clone, &task_id);
    let has_auth_cookies = !auth_cookie_args.is_empty();
    let cookies_clone = cookies_from_browser.clone();
    let allow_insecure_ssl_clone = allow_insecure_ssl;
    let title_clone = title.clone();
    let video_id_for_cleanup = {
        let tid = task_id.clone();
        if let Some(idx) = tid.rfind('-') {
            tid[..idx].to_string()
        } else {
            tid
        }
    };

    // Phase 4: Dynamic intermediate staging file migration if the download directory was changed
    let mut old_dir_to_check: Option<PathBuf> = None;
    if let Some(state) = app.try_state::<AppState>() {
        if let Ok(conn) = state.db_conn.lock() {
            if let Ok(records) = db::get_all_downloads(&conn) {
                if let Some(prev) = records
                    .into_iter()
                    .find(|r| r.id == task_id || r.url == url)
                {
                    if let Some(prev_path_str) = prev.file_path {
                        let prev_p = PathBuf::from(prev_path_str);
                        let prev_dir = if prev_p.is_dir() {
                            Some(prev_p)
                        } else {
                            prev_p.parent().map(|p| p.to_path_buf())
                        };
                        if let Some(pdir) = prev_dir {
                            if pdir != download_dir && pdir.exists() {
                                old_dir_to_check = Some(pdir);
                            }
                        }
                    }
                }
            }
        }
    }

    // If an old directory has matching staging files, migrate them to download_dir for seamless resumption
    let title_stem = sanitize_clean_stem(&title_clone);
    if let Some(ref old_dir) = old_dir_to_check {
        if let Ok(entries) = std::fs::read_dir(old_dir) {
            for entry in entries.flatten() {
                let p = entry.path();
                if p.is_file() {
                    let fname = p
                        .file_name()
                        .map(|n| n.to_string_lossy().to_string())
                        .unwrap_or_default();
                    if is_intermediate_staging_file(&fname, &video_id_for_cleanup, &title_stem) {
                        let dest = download_dir.join(&fname);
                        if std::fs::rename(&p, &dest).is_err() {
                            let _ = std::fs::copy(&p, &dest);
                            let _ = std::fs::remove_file(&p);
                        }
                    }
                }
            }
        }
    }

    let old_dir_for_thread = old_dir_to_check.clone();
    let job_temp_dir_for_thread = job_temp_dir.clone();

    std::thread::spawn(move || {
        // Hold the concurrency permit for the entire lifetime of this
        // download. Drop fires automatically when the closure exits,
        // whether by completion, error, or cancellation.
        let _permit = _permit;
        let active_cookies = cookies_clone;
        let is_trimmed = download_sections
            .as_deref()
            .map(|s| !s.trim().is_empty())
            .unwrap_or(false);

        let mut attempt = 0;
        while attempt < 3 {
            attempt += 1;
            let download_start_time = std::time::Instant::now();
            let mut cmd = Command::new(&yt_dlp_path);
            let progress_template = "DEVIZEE_PROGRESS:%(progress._percent_str)s|%(progress._speed_str)s|%(progress._eta_str)s|%(progress._downloaded_bytes_str)s|%(progress._total_bytes_str)s|%(progress._total_bytes_estimate_str)s|vcodec:%(info.vcodec)s|acodec:%(info.acodec)s|format:%(info.format_id)s|ext:%(info.ext)s";

            let download_progress_template = format!("download:{}", progress_template);
            cmd.env("PYTHONIOENCODING", "utf-8");
            cmd.args([
                "--windows-filenames",
                "--encoding",
                "utf-8",
                "--progress",
                "--no-quiet",
                "--newline",
                "--no-colors",
                "--progress-template",
                &download_progress_template,
                "--print",
                "after_move:filepath",
                "-o",
                &out_template_str,
                "--no-playlist",
                "--force-overwrites",
                "--no-warnings",
                "--force-ipv4",
                "--geo-bypass",
                "--concurrent-fragments",
                "4",
                "--compat-options",
                "no-youtube-unavailable-videos",
                "--extractor-args",
                "youtube:player_client=default,web,mweb,web_embedded,ios;skip=translated_subs,comments",
                "--js-runtimes",
                "node",
                // W3-8: Network resilience for DASH/HLS multi-fragment downloads.
                // A single dropped fragment on a shaky Wi-Fi connection used to
                // abort the entire download. These flags retry each fragment up
                // to 10 times with exponential backoff before giving up.
                "--retries",
                "10",
                "--fragment-retries",
                "10",
                "--retry-sleep",
                "2",
                "--retry-sleep",
                "fragment:exp=1:20",
                "--file-access-retries",
                "5",
                "--socket-timeout",
                "30",
                "--convert-thumbnails",
                "jpg",
            ]);

            // Step 5: Faststart — configure one --ppa flag per postprocessor (Merger, VideoRemuxer, VideoConvertor)
            // to place the moov atom before mdat for instant, seamless playback & seeking in MP4.
            if ext == "mp4" {
                cmd.args(["--ppa", "Merger:-c:a aac -b:a 192k -movflags +faststart"]);
                cmd.args(["--ppa", "VideoRemuxer:-movflags +faststart"]);
                cmd.args(["--ppa", "VideoConvertor:-movflags +faststart"]);
            } else if ext == "mov" || ext == "m4a" {
                cmd.args(["--ppa", "Merger:-movflags +faststart"]);
                cmd.args(["--ppa", "VideoRemuxer:-movflags +faststart"]);
                cmd.args(["--ppa", "VideoConvertor:-movflags +faststart"]);
            }

            if allow_insecure_ssl_clone == Some(true) {
                cmd.arg("--no-check-certificates");
            }

            // Priority 9: Stage temp/.part files into separate temp folder if configured
            if let Some(ref tp) = resolved_temp_dir {
                cmd.args(["-P", &format!("temp:{}", tp.to_string_lossy())]);
            }

            // Cookies: use authenticated in-app session if available, else browser cookies fallback
            if has_auth_cookies {
                for arg in &auth_cookie_args {
                    cmd.arg(arg);
                }
            } else {
                for arg in cookies_args(active_cookies.clone()) {
                    cmd.arg(arg);
                }
            }

            if is_audio_only {
                let audio_selector = if ext == "m4a" || ext == "aac" {
                    "bestaudio[ext=m4a]/bestaudio/best"
                } else if ext == "opus" || ext == "webm" {
                    "bestaudio[ext=webm]/bestaudio[acodec^=opus]/bestaudio/best"
                } else {
                    "bestaudio/best"
                };

                let effective_fmt = if format_id.contains("bestaudio")
                    || format_id.is_empty()
                    || format_id.contains('(')
                    || format_id.contains(' ')
                    || format_id == "best"
                {
                    audio_selector.to_string()
                } else if !format_id.contains('/') && !format_id.contains('+') {
                    format!("{}/bestaudio/best", format_id)
                } else {
                    format_id.clone()
                };

                cmd.args([
                    "-f",
                    &effective_fmt,
                    "-x",
                    "--audio-format",
                    &ext,
                    "--audio-quality",
                    "0",
                    "--embed-metadata",
                    "--embed-thumbnail",
                ]);
            } else {
                let is_trimmed = download_sections
                    .as_deref()
                    .map(|s| !s.trim().is_empty())
                    .unwrap_or(false);
                let extract_preset_height = |id: &str, label: Option<&str>| -> Option<u64> {
                    let id_lower = id.to_lowercase();
                    let label_lower = label.unwrap_or("").to_lowercase();
                    if let Some(idx) = id.find("height<=") {
                        let after = &id[idx + "height<=".len()..];
                        let num_str: String =
                            after.chars().take_while(|c| c.is_ascii_digit()).collect();
                        if let Ok(h) = num_str.parse::<u64>() {
                            return Some(h);
                        }
                    }
                    if id_lower.contains("preset_")
                        || id_lower.contains('p')
                        || id_lower.contains('k')
                        || label_lower.contains('p')
                        || label_lower.contains('k')
                    {
                        if id_lower.contains("4320")
                            || id_lower.contains("8k")
                            || label_lower.contains("4320")
                            || label_lower.contains("8k")
                        {
                            Some(4320)
                        } else if id_lower.contains("2160")
                            || id_lower.contains("4k")
                            || label_lower.contains("2160")
                            || label_lower.contains("4k")
                        {
                            Some(2160)
                        } else if id_lower.contains("1440")
                            || id_lower.contains("2k")
                            || label_lower.contains("1440")
                            || label_lower.contains("2k")
                        {
                            Some(1440)
                        } else if id_lower.contains("1080") || label_lower.contains("1080") {
                            Some(1080)
                        } else if id_lower.contains("720") || label_lower.contains("720") {
                            Some(720)
                        } else if id_lower.contains("480") || label_lower.contains("480") {
                            Some(480)
                        } else if id_lower.contains("360") || label_lower.contains("360") {
                            Some(360)
                        } else if id_lower.contains("240") || label_lower.contains("240") {
                            Some(240)
                        } else if id_lower.contains("144") || label_lower.contains("144") {
                            Some(144)
                        } else {
                            None
                        }
                    } else {
                        None
                    }
                };

                let sanitized_fmt = if format_id.starts_with("preset_") {
                    if let Some(h) = extract_preset_height(&format_id, format_label.as_deref()) {
                        if ext == "webm" {
                            format!(
                                "bv*[height<={h}][ext=webm]+ba*[ext=webm]/bv*[height<={h}]+ba*/bestvideo[height<={h}]+bestaudio/best[height<={h}]/best",
                                h = h
                            )
                        } else {
                            format!(
                                "bestvideo[height<={h}]+bestaudio/bestvideo[height<={h}]+bestaudio[ext=m4a]/bestvideo+bestaudio/best[height<={h}]/best",
                                h = h
                            )
                        }
                    } else if ext == "webm" {
                        "bv*[ext=webm]+ba*[ext=webm]/bestvideo+bestaudio/best".to_string()
                    } else {
                        "bestvideo+bestaudio/best".to_string()
                    }
                } else if is_trimmed {
                    if let Some(h) = extract_preset_height(&format_id, format_label.as_deref()) {
                        format!(
                            "bestvideo[height<={h}]+bestaudio/bestvideo[height<={h}]+bestaudio[ext=m4a]/bestvideo+bestaudio/best[height<={h}]/best",
                            h = h
                        )
                    } else {
                        "bestvideo+bestaudio/bestvideo[ext=mp4]+bestaudio[ext=m4a]/best".to_string()
                    }
                } else if format_id.is_empty()
                    || format_id == "best"
                    || format_id.contains('(')
                    || format_id.contains(' ')
                {
                    if ext == "webm" {
                        "bv*[ext=webm]+ba*[ext=webm]/bv*[vcodec^=vp9]+ba*[acodec^=opus]/bestvideo+bestaudio/best".to_string()
                    } else {
                        "bestvideo+bestaudio/best".to_string()
                    }
                } else if !format_id.contains('/')
                    && !format_id.contains('+')
                    && !format_id.contains("best")
                {
                    if ext == "webm" {
                        format!(
                            "{}+ba*[ext=webm]/ba*[acodec^=opus]/{}+bestaudio/{}/best",
                            format_id, format_id, format_id
                        )
                    } else {
                        format!("{}+bestaudio/{}/best", format_id, format_id)
                    }
                } else {
                    if !format_id.contains("/best") {
                        format!("{}/best", format_id)
                    } else {
                        format_id.clone()
                    }
                };

                cmd.args(["-f", &sanitized_fmt]);

                if is_trimmed {
                    if ext == "mp4" {
                        cmd.args(["--recode-video", "mp4"]);
                        // Step 2: Sort res first to preserve resolution; prefer VP9 over AV1 above 1080p
                        cmd.args(["-S", "res,vcodec:h264>vp9>av01,acodec:m4a,ext:mp4:m4a"]);
                    } else {
                        cmd.args(["--remux-video", &ext]);
                        if ext == "webm" {
                            cmd.args(["-S", "res,vcodec:vp9>av01,acodec:opus,ext:webm:webm"]);
                        }
                    }
                } else {
                    let merge_fmt = match ext.as_str() {
                        "mkv" => "mkv",
                        "webm" => "webm",
                        _ => "mp4",
                    };
                    cmd.args(["--merge-output-format", merge_fmt]);
                    if ext == "mp4" {
                        // Step 2: Sort res first so codec preference never forces lower-resolution streams.
                        // Prefers H.264 at <=1080p for NLE compatibility while selecting VP9 over AV1 above 1080p.
                        cmd.args(["-S", "res,vcodec:h264>vp9>av01,acodec:m4a,ext:mp4:m4a"]);
                    } else if ext == "webm" {
                        // NATIVE OPEN WEB STREAM SORT (WebM / VP9 / Opus):
                        // Prioritize native WebM container streams (VP9/AV1 video + Opus audio) with zero transcoding overhead.
                        cmd.args(["-S", "res,vcodec:vp9>av01,acodec:opus,ext:webm:webm"]);
                    } else {
                        cmd.args(["--remux-video", &ext]);
                    }
                }
            }

            if !is_audio_only && download_subtitles.unwrap_or(false) && download_sections.is_none()
            {
                let subs_dir = if let Some(ref s) = subtitles_dir {
                    let trimmed = s.trim();
                    if !trimmed.is_empty() {
                        let p = std::path::PathBuf::from(trimmed);
                        if p.is_absolute() {
                            p
                        } else if trimmed.starts_with("Downloads/")
                            || trimmed.starts_with("Downloads\\")
                        {
                            let rel = trimmed
                                .trim_start_matches("Downloads/")
                                .trim_start_matches("Downloads\\");
                            let home_downloads = app_clone
                                .path()
                                .download_dir()
                                .unwrap_or_else(|_| PathBuf::from("."));
                            home_downloads.join(rel)
                        } else {
                            download_dir.join(p)
                        }
                    } else if subtitles_in_subfolder.unwrap_or(true) {
                        download_dir.join("Subtitles")
                    } else {
                        download_dir.clone()
                    }
                } else if subtitles_in_subfolder.unwrap_or(true) {
                    download_dir.join("Subtitles")
                } else {
                    download_dir.clone()
                };
                let _ = std::fs::create_dir_all(&subs_dir);
                let subs_dir_str = subs_dir.to_string_lossy().replace('\\', "/");
                let clean_subs_dir = subs_dir_str.replace('%', "%%");
                cmd.args([
                    "-o",
                    &format!("subtitle:{}/%(title)s.%(ext)s", clean_subs_dir),
                ]);

                let langs = subtitle_languages
                    .as_deref()
                    .map(|s| s.trim())
                    .filter(|s| !s.is_empty())
                    .unwrap_or("en.*,en");

                if langs == "all" {
                    // When "all" is requested, only write official/manual subtitles.
                    // Requesting 100+ machine-translated auto-subs triggers YouTube HTTP 429 Too Many Requests.
                    cmd.args(["--write-subs", "--embed-subs"]);
                } else {
                    cmd.args([
                        "--write-subs",
                        "--write-auto-subs",
                        "--sub-langs",
                        langs,
                        "--embed-subs",
                    ]);
                }
            }

            if let Some(ref sec) = download_sections {
                let sec_str = sec.trim();
                if !sec_str.is_empty() {
                    if !is_audio_only {
                        cmd.args(["--download-sections", sec_str, "--force-keyframes-at-cuts"]);
                    } else {
                        cmd.args(["--download-sections", sec_str]);
                    }
                }
            }

            if let Some(ref ffmpeg_path) = ffmpeg_path_opt {
                cmd.arg("--ffmpeg-location");
                cmd.arg(ffmpeg_path);
            }

            if let Some(ref limit) = speed_limit {
                let limit_str = limit.trim();
                if !limit_str.is_empty() && limit_str.to_lowercase() != "unlimited" {
                    cmd.args(["--limit-rate", limit_str]);
                }
            }

            // F-22: proxy credentials in --proxy user:pass@host:port are visible
            // to any local process via Task Manager / wmic / Process Explorer.
            // Pass via HTTP_PROXY / HTTPS_PROXY env vars instead. yt-dlp reads
            // these natively and they don't appear in the process command line.
            if let Some(ref prx) = proxy {
                let prx_str = prx.trim();
                if !prx_str.is_empty() {
                    cmd.env("HTTP_PROXY", prx_str);
                    cmd.env("HTTPS_PROXY", prx_str);
                    cmd.env("http_proxy", prx_str);
                    cmd.env("https_proxy", prx_str);
                }
            }

            // SEC-1: Argument injection guard.
            // custom_flags is split by whitespace and each token is passed as a discrete
            // Command::arg() call (no shell), but yt-dlp flags like --exec / --config-location
            // / --batch-file can still be weaponised. Use a strict allowlist.
            // Value-flag pairs (e.g. "--retries 3") must appear consecutively; the value
            // following a known value-flag is admitted verbatim but is bounded to 256 chars.
            let mut resolved_flags = custom_flags.clone().unwrap_or_default();
            if let Some(state) = app_clone.try_state::<AppState>() {
                if let Ok(conn) = state.db_conn.lock() {
                    let settings = db::get_all_settings(&conn).unwrap_or_default();
                    if settings.get("enable_sponsorblock").map(|v| v == "true").unwrap_or(false) {
                        if !resolved_flags.contains("--sponsorblock-remove") {
                            if !resolved_flags.is_empty() {
                                resolved_flags.push(' ');
                            }
                            resolved_flags.push_str("--sponsorblock-remove all");
                        }
                    }
                }
            }

            if !resolved_flags.trim().is_empty() {
                // Flags that stand alone (no following value)
                // F-21: removed --no-check-certificates. It enables MITM by any
                // network attacker. If a user has a legitimate need (self-signed
                // proxy cert), they can add the yt-dlp arg via a config file —
                // not through Devizee's UI.
                const ALLOWED_LONE: &[&str] = &[
                    "--geo-bypass",
                    "--no-part",
                    "--no-playlist",
                    "--prefer-free-formats",
                    "--force-overwrites",
                    "--no-overwrites",
                    "--mark-watched",
                    "--no-mark-watched",
                ];
                // Flags that take exactly one value token after them
                const ALLOWED_VALUE: &[&str] = &[
                    "--limit-rate",
                    // --proxy removed: proxy credentials passed via HTTP_PROXY /
                    // HTTPS_PROXY env vars (see F-22) to prevent leaking through
                    // Task Manager. Users configure proxy in Settings → Connection.
                    "--retries",
                    "--fragment-retries",
                    "--concurrent-fragments",
                    "--socket-timeout",
                    "--source-address",
                    "--sleep-interval",
                    "--max-sleep-interval",
                    "--sponsorblock-remove",
                    "--sponsorblock-mark",
                ];

                let tokens: Vec<&str> = resolved_flags.split_whitespace().collect();
                let mut i = 0;
                while i < tokens.len() {
                    let tok = tokens[i];
                    if ALLOWED_LONE.contains(&tok) {
                        cmd.arg(tok);
                        i += 1;
                    } else if ALLOWED_VALUE.contains(&tok) {
                        if i + 1 < tokens.len() {
                            let val = tokens[i + 1];
                            // Bound value length and reject any shell metacharacters
                            let safe = val.len() <= 256
                                && !val.contains('"')
                                && !val.contains('\'')
                                && !val.contains('`')
                                && !val.contains('&')
                                && !val.contains('|')
                                && !val.contains(';')
                                && !val.contains('\n');
                            if safe {
                                cmd.arg(tok);
                                cmd.arg(val);
                            }
                            i += 2;
                        } else {
                            i += 1; // dangling flag with no value — skip silently
                        }
                    } else {
                        // Unrecognised or dangerous flag — silently dropped
                        i += 1;
                    }
                }
            }

            cmd.arg("--");
            cmd.arg(&url_clone);

            #[cfg(target_os = "windows")]
            cmd.creation_flags(0x08000000);

            cmd.stdin(Stdio::null());
            cmd.stdout(Stdio::piped());
            cmd.stderr(Stdio::piped());

            #[cfg(target_os = "windows")]
            static GLOBAL_JOB_OBJECT: std::sync::OnceLock<windows_sys::Win32::Foundation::HANDLE> =
                std::sync::OnceLock::new();

            #[cfg(target_os = "windows")]
            fn assign_child_to_job(child: &std::process::Child) {
                use std::os::windows::io::AsRawHandle;
                use windows_sys::Win32::Foundation::HANDLE;
                use windows_sys::Win32::System::JobObjects::{
                    AssignProcessToJobObject, CreateJobObjectW, JobObjectExtendedLimitInformation,
                    SetInformationJobObject, JOBOBJECT_EXTENDED_LIMIT_INFORMATION,
                    JOB_OBJECT_LIMIT_KILL_ON_JOB_CLOSE,
                };

                let job_handle = *GLOBAL_JOB_OBJECT.get_or_init(|| unsafe {
                    let job = CreateJobObjectW(std::ptr::null_mut(), std::ptr::null());
                    if job != 0 as HANDLE {
                        let mut info: JOBOBJECT_EXTENDED_LIMIT_INFORMATION = std::mem::zeroed();
                        info.BasicLimitInformation.LimitFlags = JOB_OBJECT_LIMIT_KILL_ON_JOB_CLOSE;
                        let res = SetInformationJobObject(
                            job,
                            JobObjectExtendedLimitInformation,
                            &info as *const _ as *const std::ffi::c_void,
                            std::mem::size_of::<JOBOBJECT_EXTENDED_LIMIT_INFORMATION>() as u32,
                        );
                        if res != 0 {
                            return job;
                        }
                    }
                    0 as HANDLE
                });

                if job_handle != 0 as windows_sys::Win32::Foundation::HANDLE {
                    unsafe {
                        let _ =
                            AssignProcessToJobObject(job_handle, child.as_raw_handle() as HANDLE);
                    }
                }
            }

            let mut child = match cmd.spawn() {
                Ok(c) => c,
                Err(e) => {
                    let err_str = e.to_string();
                    log_download_error(
                        &app_clone,
                        &task_id_clone,
                        &url_clone,
                        "spawn_failed",
                        &err_str,
                    );
                    let spawn_user_msg = friendly_user_error("spawn_failed").to_string();
                    let _ = app_clone.emit(
                        "download-progress",
                        DownloadProgressPayload {
                            task_id: task_id_clone.clone(),
                            percent: 0.0,
                            speed: "0 B/s".to_string(),
                            eta: "--".to_string(),
                            status: DownloadStatus::Error,
                            error_code: Some("spawn_failed".to_string()),
                            error: Some(spawn_user_msg.clone()),
                            file_path: None,
                            downloaded_bytes: None,
                            total_bytes: None,
                            format: None,
                        },
                    );
                    if let Some(state) = app_clone.try_state::<AppState>() {
                        let conn = state.db_conn.lock().unwrap();
                        let _ = db::update_download_status(
                            &conn,
                            &task_id_clone,
                            &DownloadStatus::Error,
                            0.0,
                            None,
                            Some("spawn_failed"),
                            Some(&spawn_user_msg),
                        );
                    }
                    return;
                }
            };

            let pid = child.id();
            if let Some(state) = app_clone.try_state::<AppState>() {
                if let Ok(mut procs) = state.active_processes.lock() {
                    procs.insert(task_id_clone.clone(), pid);
                }
            }

            #[cfg(target_os = "windows")]
            assign_child_to_job(&child);

            append_task_log_entry(
                &app_clone,
                &task_id_clone,
                &format!("[INIT] Task spawned (PID: {}). Target: {}", pid, sanitize_url_for_logging(&url_clone)),
            );

            let _ = app_clone.emit(
                "download-progress",
                DownloadProgressPayload {
                    task_id: task_id_clone.clone(),
                    percent: 0.0,
                    speed: "Booting engine...".to_string(),
                    eta: "Waiting for connection".to_string(),
                    status: DownloadStatus::Starting,
                    error_code: None,
                    error: None,
                    file_path: None,
                    downloaded_bytes: None,
                    total_bytes: None,
                    format: None,
                },
            );

            // ─── F-11: Inactivity watchdog ───
            // If yt-dlp emits nothing on stdout/stderr for an extended period,
            // assume the socket is dead and kill the process tree.
            // During active network download: 90s timeout.
            // During ffmpeg post-processing / audio conversion / format muxing: 300s (5m) timeout.
            let last_activity = Arc::new(Mutex::new(std::time::Instant::now()));
            let last_activity_stderr = last_activity.clone();
            let last_activity_stdout = last_activity.clone();
            let is_postprocessing = Arc::new(std::sync::atomic::AtomicBool::new(false));
            let is_postprocessing_watchdog = is_postprocessing.clone();
            let is_postprocessing_stderr = is_postprocessing.clone();
            let is_postprocessing_stdout = is_postprocessing.clone();
            let watchdog_alive = Arc::new(std::sync::atomic::AtomicBool::new(true));
            let watchdog_alive_clone = watchdog_alive.clone();
            let watchdog_pid = pid;
            let watchdog_task_id = task_id_clone.clone();
            let watchdog_app = app_clone.clone();

            std::thread::spawn(move || {
                const CHECK_INTERVAL_SECS: u64 = 15;
                const WATCHDOG_GRACE_SECS: u64 = 45;

                // Grace period: metadata extraction + first TCP handshake can
                // legitimately take 20-30s on slow networks.
                std::thread::sleep(std::time::Duration::from_secs(WATCHDOG_GRACE_SECS));

                loop {
                    if !watchdog_alive_clone.load(std::sync::atomic::Ordering::SeqCst) {
                        return;
                    }
                    std::thread::sleep(std::time::Duration::from_secs(CHECK_INTERVAL_SECS));
                    if !watchdog_alive_clone.load(std::sync::atomic::Ordering::SeqCst) {
                        return;
                    }

                    let since_last = match last_activity.lock() {
                        Ok(t) => t.elapsed().as_secs(),
                        Err(_) => continue,
                    };

                    let inactivity_limit =
                        if is_postprocessing_watchdog.load(std::sync::atomic::Ordering::SeqCst) {
                            300 // 5 minutes during muxing / audio conversion / post-processing
                        } else {
                            90 // 90 seconds during network downloading
                        };

                    if since_last >= inactivity_limit {
                        eprintln!(
                        "[Devizee Watchdog] No output from PID {} for {}s (postprocessing: {}) — killing (task {})",
                        watchdog_pid, since_last, is_postprocessing_watchdog.load(std::sync::atomic::Ordering::SeqCst), watchdog_task_id
                    );

                        // Bug 5: verify image name before kill to prevent PID-recycle hits.
                        if is_safe_to_kill(watchdog_pid) {
                            #[cfg(target_os = "windows")]
                            {
                                let mut kill_cmd = Command::new("taskkill");
                                kill_cmd.args(["/F", "/T", "/PID", &watchdog_pid.to_string()]);
                                kill_cmd.creation_flags(0x08000000);
                                let _ = kill_cmd.status();
                            }
                            #[cfg(not(target_os = "windows"))]
                            {
                                let _ = Command::new("kill")
                                    .args(["-9", &watchdog_pid.to_string()])
                                    .status();
                            }
                        } else {
                            eprintln!(
                                "[Devizee Watchdog] PID {} no longer matches — skipping kill",
                                watchdog_pid
                            );
                        }

                        let _ = watchdog_app.emit(
                        "download-progress",
                        DownloadProgressPayload {
                            task_id: watchdog_task_id.clone(),
                            percent: 0.0,
                            speed: "".to_string(),
                            eta: "".to_string(),
                            status: DownloadStatus::Error,
                            error_code: Some("network".to_string()),
                            error: Some(format!(
                                "Download stalled — no data received for {} seconds. The connection may be dead. Retry from the Downloads tab.",
                                since_last
                            )),
                            file_path: None,
                            downloaded_bytes: None,
                            total_bytes: None,
                            format: None,
                        },
                    );

                        if let Some(state) = watchdog_app.try_state::<AppState>() {
                            if let Ok(conn) = state.db_conn.lock() {
                                let _ = db::update_download_status(
                                &conn,
                                &watchdog_task_id,
                                &DownloadStatus::Error,
                                0.0,
                                None,
                                Some("network"),
                                Some("Download stalled — no data received. Retry from Downloads tab."),
                            );
                            }
                            if let Ok(mut procs) = state.active_processes.lock() {
                                procs.remove(&watchdog_task_id);
                            }
                        }

                        append_task_log_entry(&watchdog_app, &watchdog_task_id, "[ERROR] Stalled — no data received for 45 seconds.");
                        flush_task_log_to_disk(&watchdog_app, &watchdog_task_id);

                        return;
                    }
                }
            });

            let stderr = child.stderr.take().unwrap();
            let error_logs = Arc::new(Mutex::new(Vec::new()));
            let error_logs_clone = error_logs.clone();
            let app_stderr = app_clone.clone();
            let task_id_stderr = task_id_clone.clone();
            std::thread::spawn(move || {
                // W3-7: Cap stderr accumulation. A chatty yt-dlp error loop can
                // emit thousands of warning lines on long downloads, previously
                // growing this Vec unboundedly. We keep only the last 1000 lines —
                // which is more than enough context for error categorization and
                // log display. Older lines are dropped.
                const MAX_STDERR_LINES: usize = 1000;
                let mut reader = BufReader::new(stderr);
                let mut chunk = [0u8; 4096];
                let mut line_buf = Vec::new();
                while let Ok(n) = reader.read(&mut chunk) {
                    if n == 0 {
                        break;
                    }
                    // F-11: touch activity timestamp on ANY stderr bytes (including \r carriage returns from ffmpeg)
                    if let Ok(mut t) = last_activity_stderr.lock() {
                        *t = std::time::Instant::now();
                    }

                    for &byte in &chunk[..n] {
                        if byte == b'\n' || byte == b'\r' {
                            if !line_buf.is_empty() {
                                let line = String::from_utf8_lossy(&line_buf).trim().to_string();
                                line_buf.clear();
                                if !line.is_empty() {
                                    append_task_log_entry(&app_stderr, &task_id_stderr, &line);
                                    if line.contains("Postprocessing")
                                        || line.contains("ExtractAudio")
                                        || line.contains("Merger")
                                        || line.contains("Slicing section")
                                    {
                                        is_postprocessing_stderr
                                            .store(true, std::sync::atomic::Ordering::SeqCst);
                                    }
                                    let mut logs = error_logs_clone.lock().unwrap();
                                    logs.push(line);
                                    if logs.len() > MAX_STDERR_LINES {
                                        let excess = logs.len() - MAX_STDERR_LINES;
                                        logs.drain(0..excess);
                                    }
                                }
                            }
                        } else {
                            line_buf.push(byte);
                        }
                    }
                }
            });

            let mut final_file_path = None;

            // ─── F-24: Throttle progress DB writes & IPC emits ───
            // yt-dlp emits DEVIZEE_PROGRESS lines dozens of times per second. Writing
            // to SQLite on every tick blocks the DB mutex under multi-download
            // load and stalls the UI. We write to the DB at most once per second
            // per task, PLUS immediately whenever the status changes (Downloading
            // → Muxing, etc.). Final states (Completed/Error) are written outside
            // this loop and are always flushed.
            let mut last_db_write = std::time::Instant::now()
                .checked_sub(std::time::Duration::from_secs(10))
                .unwrap_or_else(std::time::Instant::now);
            let mut last_db_status: Option<DownloadStatus> = None;
            const DB_WRITE_INTERVAL: std::time::Duration = std::time::Duration::from_millis(1000);

            let mut last_ipc_emit = std::time::Instant::now()
                .checked_sub(std::time::Duration::from_millis(500))
                .unwrap_or_else(std::time::Instant::now);
            let mut last_ipc_percent: f32 = -1.0;
            const IPC_EMIT_INTERVAL: std::time::Duration = std::time::Duration::from_millis(180);

            let is_multi_stream = !is_audio_only
                && (format_id.contains('+')
                    || format_id.contains("bestvideo")
                    || format_id.is_empty()
                    || format_id == "best");
            let mut detected_stream_count: Option<usize> = None;
            let mut destination_count: usize = 0;

            if let Some(stdout) = child.stdout.take() {
                let mut reader = BufReader::new(stdout);
                let mut buf = Vec::new();
                while let Ok(n) = reader.read_until(b'\n', &mut buf) {
                    if n == 0 {
                        break;
                    }
                    // F-11: touch activity timestamp on every stdout line
                    if let Ok(mut t) = last_activity_stdout.lock() {
                        *t = std::time::Instant::now();
                    }
                    let line = String::from_utf8_lossy(&buf).trim_end().to_string();
                    buf.clear();

                    if !line.is_empty() && !line.starts_with("DEVIZEE_PROGRESS:") {
                        append_task_log_entry(&app_clone, &task_id_clone, &line);
                    }

                    if line.contains("Merging formats into")
                        || line.contains("Postprocessing")
                        || line.contains("[ExtractAudio]")
                        || line.contains("[Merger]")
                        || line.contains("Slicing section")
                        || line.contains("[VideoConvertor]")
                    {
                        is_postprocessing_stdout.store(true, std::sync::atomic::Ordering::SeqCst);
                    }

                    if line.contains("format(s)") && line.contains("Downloading") {
                        if line.contains('+') {
                            let plus_count = line.matches('+').count();
                            detected_stream_count = Some(plus_count + 1);
                        } else if let Some(pos) = line.find(" format(s)") {
                            if let Some(space_pos) = line[..pos].rfind(' ') {
                                if let Ok(count) = line[space_pos + 1..pos].parse::<usize>() {
                                    detected_stream_count = Some(count);
                                }
                            }
                        }
                    }

                    if line.contains("Destination:") {
                        let is_aux_file = line.ends_with(".vtt")
                            || line.ends_with(".srt")
                            || line.ends_with(".sub")
                            || line.ends_with(".ass")
                            || line.ends_with(".ttml")
                            || line.ends_with(".sbv")
                            || line.ends_with(".lrc")
                            || line.ends_with(".jpg")
                            || line.ends_with(".webp")
                            || line.ends_with(".png")
                            || line.contains("/Subtitles/")
                            || line.contains("\\Subtitles\\")
                            || line.contains("/subtitles/")
                            || line.contains("\\subtitles\\");
                        if !is_aux_file {
                            destination_count += 1;
                        }
                        if let Some(idx) = line.find("Destination:") {
                            let fp = line[idx + "Destination:".len()..]
                                .trim()
                                .trim_matches('"')
                                .to_string();
                            if !fp.is_empty() && !is_aux_file {
                                final_file_path = Some(fp.clone());
                                if let Some(state) = app_clone.try_state::<AppState>() {
                                    if let Ok(conn) = state.db_conn.lock() {
                                        let _ = db::update_download_status(
                                            &conn,
                                            &task_id_clone,
                                            &DownloadStatus::Downloading,
                                            0.0,
                                            Some(&fp),
                                            None,
                                            None,
                                        );
                                    }
                                }
                            }
                        }
                    } else if line.contains("DEVIZEE_PROGRESS:") {
                        let parts_str = line.replace("DEVIZEE_PROGRESS:", "");
                        let parts: Vec<&str> = parts_str.split('|').collect();
                        if parts.len() >= 3 {
                            let percent_str = parts[0].trim().replace('%', "");
                            let raw_percent: f32 = percent_str.parse().unwrap_or(0.0);
                            let speed = parts[1].trim().to_string();
                            let raw_eta = parts[2].trim().to_string();

                            let downloaded_bytes = if parts.len() > 3 {
                                let s = parts[3].trim();
                                if s != "NA" && s != "N/A" && !s.is_empty() {
                                    Some(s.to_string())
                                } else {
                                    None
                                }
                            } else {
                                None
                            };

                            let total_bytes = if parts.len() > 4 {
                                let s = parts[4].trim();
                                if s != "NA" && s != "N/A" && !s.is_empty() {
                                    Some(s.to_string())
                                } else if parts.len() > 5 {
                                    let est = parts[5].trim();
                                    if est != "NA" && est != "N/A" && !est.is_empty() {
                                        Some(format!("~{}", est))
                                    } else {
                                        None
                                    }
                                } else {
                                    None
                                }
                            } else {
                                None
                            };

                            let vcodec = parts
                                .iter()
                                .find(|p| p.starts_with("vcodec:"))
                                .map(|p| &p[7..])
                                .unwrap_or("");
                            let acodec = parts
                                .iter()
                                .find(|p| p.starts_with("acodec:"))
                                .map(|p| &p[7..])
                                .unwrap_or("");
                            let format_info = parts
                                .iter()
                                .find(|p| p.starts_with("format:"))
                                .map(|p| &p[7..])
                                .unwrap_or("");
                            let ext_info = parts
                                .iter()
                                .find(|p| p.starts_with("ext:"))
                                .map(|p| &p[4..])
                                .unwrap_or("");

                            // Filter out auxiliary downloads (subtitles, thumbnails) so their 100% completion does not jump the progress bar
                            let is_auxiliary = format_info == "NA"
                                || ext_info == "vtt"
                                || ext_info == "srt"
                                || ext_info == "lrc"
                                || ext_info == "ttml"
                                || ext_info == "jpg"
                                || ext_info == "webp"
                                || ext_info == "png";

                            if is_auxiliary {
                                continue;
                            }

                            // Stream type detection:
                            let is_video_stream =
                                vcodec != "none" && vcodec != "NA" && !vcodec.is_empty();
                            let is_audio_stream = (vcodec == "none" || vcodec.is_empty())
                                && acodec != "none"
                                && acodec != "NA"
                                && !acodec.is_empty();

                            // Multi-stream DASH smooth scaling:
                            // Tracks multi-stream downloads (e.g. YouTube DASH video+audio = 2, TikTok single = 1).
                            // Video stream is scaled to 0..88%, audio stream to 88..99%, avoiding premature 99% jumps.
                            let is_multi = is_multi_stream
                                || detected_stream_count.map(|c| c > 1).unwrap_or(false);
                            let percent: f32 = if is_multi {
                                if is_video_stream {
                                    (raw_percent * 0.88).min(88.0)
                                } else if is_audio_stream {
                                    (88.0 + (raw_percent * 0.11)).min(99.0)
                                } else if destination_count <= 1 {
                                    (raw_percent * 0.88).min(88.0)
                                } else {
                                    (88.0 + (raw_percent * 0.11)).min(99.0)
                                }
                            } else {
                                raw_percent.min(99.0)
                            };

                            let eta = if raw_eta != "NA"
                                && !raw_eta.is_empty()
                                && raw_eta.to_lowercase() != "none"
                                && raw_eta != "--"
                            {
                                raw_eta
                            } else if percent > 1.0 {
                                let elapsed = download_start_time.elapsed().as_secs_f32();
                                let remaining_secs =
                                    ((elapsed * (100.0 - percent)) / percent).round() as u64;
                                if remaining_secs > 3600 {
                                    format!(
                                        "{:02}:{:02}:{:02}",
                                        remaining_secs / 3600,
                                        (remaining_secs % 3600) / 60,
                                        remaining_secs % 60
                                    )
                                } else {
                                    format!("{:02}:{:02}", remaining_secs / 60, remaining_secs % 60)
                                }
                            } else {
                                "Calculating...".to_string()
                            };

                            let status = DownloadStatus::Downloading;

                            let now = std::time::Instant::now();
                            let should_emit_ipc = now.duration_since(last_ipc_emit)
                                >= IPC_EMIT_INTERVAL
                                || (percent - last_ipc_percent).abs() >= 1.0
                                || percent >= 99.0;

                            if should_emit_ipc {
                                last_ipc_emit = now;
                                last_ipc_percent = percent;
                                let _ = app_clone.emit(
                                    "download-progress",
                                    DownloadProgressPayload {
                                        task_id: task_id_clone.clone(),
                                        percent,
                                        speed,
                                        eta,
                                        status: status.clone(),
                                        error_code: None,
                                        error: None,
                                        file_path: None,
                                        downloaded_bytes,
                                        total_bytes,
                                        format: None,
                                    },
                                );
                            }

                            // F-24: Throttle DB writes — status change flushes
                            // immediately, otherwise at most once per second.
                            let status_changed = last_db_status.as_ref() != Some(&status);
                            let interval_elapsed =
                                now.duration_since(last_db_write) >= DB_WRITE_INTERVAL;

                            if status_changed || interval_elapsed {
                                if let Some(state) = app_clone.try_state::<AppState>() {
                                    let conn = state.db_conn.lock().unwrap();
                                    let _ = db::update_download_status(
                                        &conn,
                                        &task_id_clone,
                                        &status,
                                        percent,
                                        final_file_path.as_deref(),
                                        None,
                                        None,
                                    );
                                }
                                last_db_write = now;
                                last_db_status = Some(status.clone());
                            }
                        }
                    } else if is_trimmed
                        && (line.contains("Merging formats into")
                            || line.contains("Slicing section")
                            || line.contains("[VideoConvertor]"))
                    {
                        is_postprocessing_stdout.store(true, std::sync::atomic::Ordering::SeqCst);
                        if let Some(idx) = line.find("Merging formats into") {
                            let fp = line[idx + "Merging formats into".len()..]
                                .trim()
                                .trim_matches('"')
                                .to_string();
                            if !fp.is_empty() {
                                final_file_path = Some(fp);
                            }
                        }

                        let _ = app_clone.emit(
                            "download-progress",
                            DownloadProgressPayload {
                                task_id: task_id_clone.clone(),
                                percent: 99.5,
                                speed: "Trimming clip...".to_string(),
                                eta: "--".to_string(),
                                status: DownloadStatus::Trimming,
                                error_code: None,
                                error: None,
                                file_path: final_file_path.clone(),
                                downloaded_bytes: None,
                                total_bytes: None,
                                format: None,
                            },
                        );
                        if let Some(state) = app_clone.try_state::<AppState>() {
                            let conn = state.db_conn.lock().unwrap();
                            let _ = db::update_download_status(
                                &conn,
                                &task_id_clone,
                                &DownloadStatus::Trimming,
                                99.5,
                                final_file_path.as_deref(),
                                None,
                                None,
                            );
                        }
                    } else if line.contains("Merging formats into") {
                        is_postprocessing_stdout.store(true, std::sync::atomic::Ordering::SeqCst);
                        if let Some(idx) = line.find("Merging formats into") {
                            let fp = line[idx + "Merging formats into".len()..]
                                .trim()
                                .trim_matches('"')
                                .to_string();
                            if !fp.is_empty() {
                                final_file_path = Some(fp);
                            }
                        }

                        // F-XX: Real muxing phase begins now — the last thing
                        // before the file is finalized. Emit the status change.
                        let _ = app_clone.emit(
                            "download-progress",
                            DownloadProgressPayload {
                                task_id: task_id_clone.clone(),
                                percent: 99.5,
                                speed: "Finalizing".to_string(),
                                eta: "--".to_string(),
                                status: DownloadStatus::Muxing,
                                error_code: None,
                                error: None,
                                file_path: final_file_path.clone(),
                                downloaded_bytes: None,
                                total_bytes: None,
                                format: None,
                            },
                        );
                        if let Some(state) = app_clone.try_state::<AppState>() {
                            let conn = state.db_conn.lock().unwrap();
                            let _ = db::update_download_status(
                                &conn,
                                &task_id_clone,
                                &DownloadStatus::Muxing,
                                99.5,
                                final_file_path.as_deref(),
                                None,
                                None,
                            );
                        }
                    } else if line.contains("has already been downloaded") {
                        let cleaned = line
                            .replace("[download]", "")
                            .replace("has already been downloaded", "");
                        let fp = cleaned.trim().trim_matches('"').to_string();
                        if !fp.is_empty() {
                            final_file_path = Some(fp.clone());
                            if let Some(state) = app_clone.try_state::<AppState>() {
                                if let Ok(conn) = state.db_conn.lock() {
                                    let _ = db::update_download_status(
                                        &conn,
                                        &task_id_clone,
                                        &DownloadStatus::Completed,
                                        100.0,
                                        Some(&fp),
                                        None,
                                        None,
                                    );
                                }
                            }
                        }
                    } else if !line.starts_with('[')
                        && !line.starts_with("DEVIZEE_")
                        && !line.is_empty()
                    {
                        let trimmed = line.trim().trim_matches('"');
                        let p = std::path::Path::new(trimmed);
                        if p.is_absolute() {
                            let is_aux = trimmed.ends_with(".vtt")
                                || trimmed.ends_with(".srt")
                                || trimmed.ends_with(".sub")
                                || trimmed.ends_with(".ass")
                                || trimmed.ends_with(".ttml")
                                || trimmed.ends_with(".sbv")
                                || trimmed.ends_with(".lrc")
                                || trimmed.ends_with(".jpg")
                                || trimmed.ends_with(".webp")
                                || trimmed.ends_with(".png")
                                || trimmed.ends_with(".part")
                                || trimmed.ends_with(".ytdl")
                                || trimmed.contains("/Subtitles/")
                                || trimmed.contains("\\Subtitles\\")
                                || trimmed.contains("/subtitles/")
                                || trimmed.contains("\\subtitles\\");
                            if !is_aux {
                                final_file_path = Some(trimmed.to_string());
                            }
                        }
                    }
                }
            }

            let status = child.wait();

            // F-11: disarm the watchdog — process already exited, no need to kill
            watchdog_alive.store(false, std::sync::atomic::Ordering::SeqCst);

            let was_active = if let Some(state) = app_clone.try_state::<AppState>() {
                if let Ok(mut procs) = state.active_processes.lock() {
                    procs.remove(&task_id_clone).is_some()
                } else {
                    false
                }
            } else {
                false
            };

            let is_success = match status {
                Ok(s) => s.success(),
                Err(_) => false,
            };

            if !is_success && !was_active {
                return;
            }

            if is_success {
                let need_fallback = match &final_file_path {
                    Some(fp) => !std::path::Path::new(fp).exists(),
                    None => true,
                };
                if need_fallback {
                    let title_stem = sanitize_clean_stem(&title_clone);
                    if let Ok(entries) = std::fs::read_dir(&download_dir_clone) {
                        let mut best_candidate: Option<(std::path::PathBuf, std::time::Duration)> =
                            None;
                        for entry in entries.flatten() {
                            let p = entry.path();
                            if p.is_file() {
                                let fname = p
                                    .file_name()
                                    .map(|n| n.to_string_lossy().to_string())
                                    .unwrap_or_default();
                                if let Some(ext_os) = p.extension() {
                                    let ext_str = ext_os.to_string_lossy();
                                    if ext_str.eq_ignore_ascii_case(&ext) {
                                        let matches_id = !video_id_for_cleanup.is_empty()
                                            && fname.contains(&video_id_for_cleanup);
                                        let matches_title =
                                            !title_stem.is_empty() && fname.contains(&title_stem);
                                        if matches_id || matches_title {
                                            let clip_match = if is_trimmed {
                                                fname.contains("[Clip")
                                            } else {
                                                !fname.contains("[Clip")
                                            };
                                            if clip_match {
                                                if let Ok(meta) = p.metadata() {
                                                    if let Ok(mtime) = meta.modified() {
                                                        if let Ok(elapsed) = mtime.elapsed() {
                                                            if elapsed.as_secs() < 60 {
                                                                match &best_candidate {
                                                                    Some((_, best_elapsed))
                                                                        if elapsed
                                                                            < *best_elapsed =>
                                                                    {
                                                                        best_candidate = Some((
                                                                            p.clone(),
                                                                            elapsed,
                                                                        ));
                                                                    }
                                                                    None => {
                                                                        best_candidate = Some((
                                                                            p.clone(),
                                                                            elapsed,
                                                                        ));
                                                                    }
                                                                    _ => {}
                                                                }
                                                            }
                                                        }
                                                    }
                                                }
                                            }
                                        }
                                    }
                                }
                            }
                        }
                        if let Some((best_p, _)) = best_candidate {
                            final_file_path = Some(best_p.to_string_lossy().to_string());
                        }
                    }
                }

                // Clean up all intermediate staging, multi-stream, and incomplete files associated with this download
                let mut cleanup_dirs: Vec<PathBuf> = vec![download_dir_clone.clone()];
                if let Some(ref tp) = resolved_temp_dir {
                    if !cleanup_dirs.contains(tp) {
                        cleanup_dirs.push(tp.clone());
                    }
                }
                if let Some(ref old) = old_dir_for_thread {
                    if !cleanup_dirs.contains(old) {
                        cleanup_dirs.push(old.clone());
                    }
                }

                let title_stem = sanitize_clean_stem(&title_clone);
                let raw_title_stem = if title_clone.len() > 30 {
                    &title_clone[..30]
                } else {
                    &title_clone
                };
                for dir in cleanup_dirs {
                    if let Ok(entries) = std::fs::read_dir(&dir) {
                        for entry in entries.flatten() {
                            let p = entry.path();
                            if p.is_file() {
                                let fname = p
                                    .file_name()
                                    .map(|n| n.to_string_lossy().to_string())
                                    .unwrap_or_default();
                                let p_str = p.to_string_lossy().to_string();
                                // Guard: never delete the final successfully produced media file!
                                if final_file_path.as_deref() == Some(&p_str) {
                                    continue;
                                }
                                if is_intermediate_staging_file(
                                    &fname,
                                    &video_id_for_cleanup,
                                    &title_stem,
                                ) || is_intermediate_staging_file(
                                    &fname,
                                    &video_id_for_cleanup,
                                    raw_title_stem,
                                ) {
                                    let _ = std::fs::remove_file(&p);
                                }
                            }
                        }
                    }
                }

                #[cfg(target_os = "windows")]
                if scan_antivirus.unwrap_or(false) {
                    if let Some(ref fp) = final_file_path {
                        // F-18: modern Defender lives under ProgramData\...\Platform\<ver>\
                        let candidates: Vec<std::path::PathBuf> = {
                            let mut v = Vec::new();
                            v.push(std::path::PathBuf::from(
                                r"C:\Program Files\Windows Defender\MpCmdRun.exe",
                            ));
                            if let Ok(entries) = std::fs::read_dir(
                                r"C:\ProgramData\Microsoft\Windows Defender\Platform",
                            ) {
                                for e in entries.flatten() {
                                    let c = e.path().join("MpCmdRun.exe");
                                    if c.exists() {
                                        v.push(c);
                                    }
                                }
                            }
                            v
                        };
                        if let Some(mpcmdrun) = candidates.iter().find(|p| p.exists()) {
                            let mut av_cmd = Command::new(mpcmdrun);
                            av_cmd.args(["-Scan", "-ScanType", "3", "-File", fp]);
                            av_cmd.creation_flags(0x08000000);
                            let _ = av_cmd.status();
                        }
                    }
                }

                // Bug 2 fix: re-check DB status. AV scanning blocks for 2–8
                // seconds. If the user clicked Cancel during that window,
                // cancel_download has already set the record to Cancelled.
                // We must NOT overwrite that with Completed.
                if let Some(state) = app_clone.try_state::<AppState>() {
                    if let Ok(conn) = state.db_conn.lock() {
                        if let Ok(recs) = db::get_all_downloads(&conn) {
                            if let Some(rec) = recs.into_iter().find(|r| r.id == task_id_clone) {
                                if rec.status == DownloadStatus::Cancelled
                                    || rec.status == DownloadStatus::Interrupted
                                {
                                    eprintln!(
                                    "[Devizee] Task {} was cancelled during AV scan — not overriding to Completed",
                                    task_id_clone
                                );
                                    return;
                                }
                            }
                        }
                    }
                }

                // Step 3: Probe actual downloaded file to extract true resolution and codec
                let true_format = if let Some(ref fp) = final_file_path {
                    let p = std::path::Path::new(fp);
                    if p.exists() {
                        probe_file_format(
                            &app_clone,
                            p,
                            is_audio_only,
                            download_sections.as_deref(),
                        )
                    } else {
                        None
                    }
                } else {
                    None
                };

                let _ = app_clone.emit(
                    "download-progress",
                    DownloadProgressPayload {
                        task_id: task_id_clone.clone(),
                        percent: 100.0,
                        speed: "Done".to_string(),
                        eta: "".to_string(),
                        status: DownloadStatus::Completed,
                        error_code: None,
                        error: None,
                        file_path: final_file_path.clone(),
                        downloaded_bytes: None,
                        total_bytes: None,
                        format: true_format.clone(),
                    },
                );
                if let Some(state) = app_clone.try_state::<AppState>() {
                    let conn = state.db_conn.lock().unwrap();
                    let _ = db::update_download_status(
                        &conn,
                        &task_id_clone,
                        &DownloadStatus::Completed,
                        100.0,
                        final_file_path.as_deref(),
                        None,
                        None,
                    );
                    if let Some(ref tf) = true_format {
                        let _ = db::update_download_format(&conn, &task_id_clone, tf);
                    }
                }
                if job_temp_dir_for_thread.exists() {
                    let _ = std::fs::remove_dir_all(&job_temp_dir_for_thread);
                }

                append_task_log_entry(&app_clone, &task_id_clone, "[COMPLETE] Download and postprocessing finished successfully.");
                flush_task_log_to_disk(&app_clone, &task_id_clone);
                break;
            } else {
                let logs = error_logs.lock().unwrap().join("\n");
                let logs_lower = logs.to_lowercase();
                let is_age_issue = logs_lower.contains("age-restricted")
                    || logs_lower.contains("age restricted")
                    || logs_lower.contains("age verification")
                    || logs_lower.contains("sign in to confirm your age");

                if attempt == 1 && is_age_issue && (has_auth_cookies || active_cookies.is_some()) {
                    eprintln!("[Devizee] Age-restricted error detected with auth session, retrying once with web_safari,tv_embedded...");
                    let _ = app_clone.emit(
                        "download-progress",
                        DownloadProgressPayload {
                            task_id: task_id_clone.clone(),
                            percent: 0.0,
                            speed: "Retrying (age-restricted bypass)...".to_string(),
                            eta: "--".to_string(),
                            status: DownloadStatus::Starting,
                            error_code: None,
                            error: None,
                            file_path: None,
                            downloaded_bytes: None,
                            total_bytes: None,
                            format: None,
                        },
                    );
                    continue;
                }

                let is_bot_or_rate = logs_lower.contains("sign in to confirm you’re not a bot")
                    || logs_lower.contains("sign in to confirm you're not a bot")
                    || logs_lower.contains("not a bot")
                    || logs_lower.contains("bot detection")
                    || logs_lower.contains("http error 429")
                    || logs_lower.contains("too many requests");

                if attempt == 1 && is_bot_or_rate {
                    eprintln!("[Devizee] Bot check or rate limit detected on attempt 1, retrying with mweb,android client fallback...");
                    let _ = app_clone.emit(
                        "download-progress",
                        DownloadProgressPayload {
                            task_id: task_id_clone.clone(),
                            percent: 0.0,
                            speed: "Bypassing rate limit / bot check...".to_string(),
                            eta: "--".to_string(),
                            status: DownloadStatus::Starting,
                            error_code: None,
                            error: None,
                            file_path: None,
                            downloaded_bytes: None,
                            total_bytes: None,
                            format: None,
                        },
                    );
                    continue;
                }

                let is_non_retryable = logs_lower.contains("disk full")
                    || logs_lower.contains("no space left on device")
                    || logs_lower.contains("http error 403")
                    || logs_lower.contains("http error 404")
                    || logs_lower.contains("private video")
                    || logs_lower.contains("drm protected")
                    || logs_lower.contains("copyright claim")
                    || (logs_lower.contains("sign in to confirm") && !is_bot_or_rate)
                    || logs_lower.contains("login required");

                let is_transient_network = logs_lower.contains("timed out")
                    || logs_lower.contains("timeout")
                    || logs_lower.contains("socket timeout")
                    || logs_lower.contains("connection reset")
                    || logs_lower.contains("connection refused")
                    || logs_lower.contains("network is unreachable")
                    || logs_lower.contains("temporary failure in name resolution")
                    || logs_lower.contains("errno 11001")
                    || logs_lower.contains("http error 502")
                    || logs_lower.contains("http error 503")
                    || logs_lower.contains("http error 504");

                if attempt < 3 && is_transient_network && !is_non_retryable {
                    let backoff_ms = 1500u64 * (1u64 << (attempt - 1));
                    eprintln!(
                    "[Devizee] Transient network error for task {}, retrying in {}ms (attempt {}/3)...",
                    task_id_clone, backoff_ms, attempt + 1
                );
                    std::thread::sleep(std::time::Duration::from_millis(backoff_ms));
                    let _ = app_clone.emit(
                        "download-progress",
                        DownloadProgressPayload {
                            task_id: task_id_clone.clone(),
                            percent: 0.0,
                            speed: format!("Retrying (network attempt {}/3)...", attempt + 1),
                            eta: "--".to_string(),
                            status: DownloadStatus::Starting,
                            error_code: None,
                            error: None,
                            file_path: None,
                            downloaded_bytes: None,
                            total_bytes: None,
                            format: None,
                        },
                    );
                    continue;
                }

                let is_cookie_err = active_cookies.is_some()
                    && (logs_lower.contains("could not copy")
                        || logs_lower.contains("cookie database")
                        || logs_lower.contains("failed to decrypt with dpapi")
                        || (logs_lower.contains("permission denied")
                            && logs_lower.contains("cookie")));

                let (error_code, user_error_msg) = if is_cookie_err {
                    (
                        "cookie_locked",
                        friendly_user_error("cookie_locked").to_string(),
                    )
                } else {
                    let code = categorize_error(&logs);
                    let is_auth_fail = code == "auth_required"
                        || logs_lower.contains("login required")
                        || logs_lower.contains("sign in to confirm")
                        || logs_lower.contains("private video")
                        || logs_lower.contains("401 unauthorized");

                    if has_auth_cookies && is_auth_fail {
                        if let Some(site) = crate::auth::get_site_for_url(&url_clone) {
                            eprintln!(
                            "[Devizee Auth] Session for site '{}' has expired or is invalid. Prompting user to re-login.",
                            site
                        );
                        }
                        (
                            "auth_expired",
                            friendly_user_error("auth_expired").to_string(),
                        )
                    } else {
                        (code, friendly_user_error(code).to_string())
                    }
                };

                log_download_error(&app_clone, &task_id_clone, &url_clone, error_code, &logs);
                append_task_log_entry(&app_clone, &task_id_clone, &format!("[ERROR] {}: {}", error_code, user_error_msg));
                flush_task_log_to_disk(&app_clone, &task_id_clone);

                let _ = app_clone.emit(
                    "download-progress",
                    DownloadProgressPayload {
                        task_id: task_id_clone.clone(),
                        percent: 0.0,
                        speed: "".to_string(),
                        eta: "".to_string(),
                        status: DownloadStatus::Error,
                        error_code: Some(error_code.to_string()),
                        error: Some(user_error_msg.clone()),
                        file_path: None,
                        downloaded_bytes: None,
                        total_bytes: None,
                        format: None,
                    },
                );
                if let Some(state) = app_clone.try_state::<AppState>() {
                    let conn = state.db_conn.lock().unwrap();
                    let _ = db::update_download_status(
                        &conn,
                        &task_id_clone,
                        &DownloadStatus::Error,
                        0.0,
                        None,
                        Some(error_code),
                        Some(&user_error_msg),
                    );
                }
                break;
            }
        }

        let is_interrupted = if let Some(state) = app_clone.try_state::<AppState>() {
            state
                .db_conn
                .lock()
                .ok()
                .and_then(|conn| {
                    db::get_all_downloads(&conn).ok().and_then(|recs| {
                        recs.into_iter()
                            .find(|r| r.id == task_id_clone)
                            .map(|r| r.status == DownloadStatus::Interrupted)
                    })
                })
                .unwrap_or(false)
        } else {
            false
        };
        if !is_interrupted && job_temp_dir_for_thread.exists() {
            let _ = std::fs::remove_dir_all(&job_temp_dir_for_thread);
        }

        // Ephemeral cookie vault write-back & deletion
        if let (Some(staged), Some(site)) = (staged_cookie_path.as_ref(), cookie_site.as_ref()) {
            crate::auth::sync_vault_cookie_file_back(site, staged);
        }

        // Checkpoint SQLite WAL log to keep WAL file size bounded
        if let Some(state) = app_clone.try_state::<AppState>() {
            if let Ok(conn) = state.db_conn.lock() {
                db::checkpoint_db(&conn);
            }
        }
    });

    Ok(())
}

#[tauri::command]
pub async fn pause_download(
    task_id: String,
    state: tauri::State<'_, AppState>,
    app: tauri::AppHandle,
) -> Result<(), String> {
    let pid_opt = {
        let mut procs = state
            .active_processes
            .lock()
            .map_err(|_| "Process map lock poisoned")?;
        procs.remove(&task_id)
    };

    if let Some(pid) = pid_opt {
        // F-10: verify the PID still belongs to our yt-dlp/ffmpeg before kill.
        if is_safe_to_kill(pid) {
            #[cfg(target_os = "windows")]
            {
                let mut kill_cmd = Command::new("taskkill");
                kill_cmd.args(["/F", "/T", "/PID", &pid.to_string()]);
                kill_cmd.creation_flags(0x08000000);
                let _ = kill_cmd.status();
            }
            #[cfg(not(target_os = "windows"))]
            {
                let mut kill_cmd = Command::new("kill");
                kill_cmd.args(["-9", &pid.to_string()]);
                let _ = kill_cmd.status();
            }
        } else {
            eprintln!(
                "[Devizee] Pause: PID {} no longer matches yt-dlp/ffmpeg — skipping kill (already exited)",
                pid
            );
        }
    }

    let existing_file_path = {
        let conn = state.db_conn.lock().map_err(|_| "Database lock poisoned")?;
        let _ = db::update_status_only(&conn, &task_id, &DownloadStatus::Interrupted);
        db::get_all_downloads(&conn).ok().and_then(|recs| {
            recs.into_iter()
                .find(|r| r.id == task_id)
                .and_then(|r| r.file_path)
        })
    };

    let _ = app.emit(
        "download-progress",
        DownloadProgressPayload {
            task_id,
            percent: 0.0,
            speed: "Paused".to_string(),
            eta: "--".to_string(),
            status: DownloadStatus::Interrupted,
            error_code: None,
            error: None,
            file_path: existing_file_path,
            downloaded_bytes: None,
            total_bytes: None,
            format: None,
        },
    );

    Ok(())
}

#[tauri::command]
pub async fn cancel_download(
    task_id: String,
    state: tauri::State<'_, AppState>,
    app: tauri::AppHandle,
) -> Result<(), String> {
    let pid_opt = {
        let mut procs = state
            .active_processes
            .lock()
            .map_err(|_| "Process map lock poisoned")?;
        procs.remove(&task_id)
    };

    if let Some(pid) = pid_opt {
        // F-10: verify the PID still belongs to our yt-dlp/ffmpeg before kill.
        if is_safe_to_kill(pid) {
            #[cfg(target_os = "windows")]
            {
                let mut kill_cmd = Command::new("taskkill");
                kill_cmd.args(["/F", "/T", "/PID", &pid.to_string()]);
                kill_cmd.creation_flags(0x08000000);
                let _ = kill_cmd.status();
            }
            #[cfg(not(target_os = "windows"))]
            {
                let mut kill_cmd = Command::new("kill");
                kill_cmd.args(["-9", &pid.to_string()]);
                let _ = kill_cmd.status();
            }
        } else {
            eprintln!(
                "[Devizee] Cancel: PID {} no longer matches yt-dlp/ffmpeg — skipping kill (already exited)",
                pid
            );
        }
    }

    {
        let conn = state.db_conn.lock().map_err(|_| "Database lock poisoned")?;
        let _ = db::update_status_only(&conn, &task_id, &DownloadStatus::Cancelled);
        if let Ok(recs) = db::get_all_downloads(&conn) {
            if let Some(rec) = recs.into_iter().find(|r| r.id == task_id) {
                if let Some(fp_str) = rec.file_path {
                    let fp = std::path::PathBuf::from(fp_str);
                    let target_dir = if fp.is_dir() {
                        fp
                    } else {
                        fp.parent().map(|p| p.to_path_buf()).unwrap_or_default()
                    };
                    let safe_task_dir: String = task_id
                        .chars()
                        .filter(|c| c.is_alphanumeric() || *c == '-' || *c == '_')
                        .collect();
                    if !safe_task_dir.is_empty() {
                        let job_tmp = target_dir.join(".devizee_tmp").join(&safe_task_dir);
                        if job_tmp.exists() {
                            let _ = std::fs::remove_dir_all(&job_tmp);
                        }
                    }
                }
            }
        }
    }

    let _ = app.emit(
        "download-progress",
        DownloadProgressPayload {
            task_id,
            percent: 0.0,
            speed: "Cancelled".to_string(),
            eta: "--".to_string(),
            status: DownloadStatus::Cancelled,
            error_code: None,
            error: None,
            file_path: None,
            downloaded_bytes: None,
            total_bytes: None,
            format: None,
        },
    );

    Ok(())
}
