use serde::{Deserialize, Serialize};
use std::process::Command;

#[cfg(target_os = "windows")]
use std::os::windows::process::CommandExt;

use crate::engine::get_yt_dlp_path;
use crate::run_command_with_timeout;

/// Structure representing a clean, selectable format option for the user
#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct FormatOption {
    pub format_id: String,
    pub label: String,
    pub ext: String,
    pub is_audio_only: bool,
    pub resolution: Option<String>,
    pub filesize_approx: Option<u64>,
    #[serde(default)]
    pub is_highest_available: bool,
}

/// Chapter marker extracted from video metadata
#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct Chapter {
    pub start_time: f64,
    pub end_time: f64,
    pub title: String,
}

/// Normalized video metadata returned to the frontend
#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct VideoInfo {
    pub id: String,
    pub title: String,
    pub url: String,
    pub thumbnail: String,
    pub duration: Option<u64>,
    pub duration_string: String,
    pub uploader: String,
    pub video_formats: Vec<FormatOption>,
    pub audio_formats: Vec<FormatOption>,
    pub formats: Vec<FormatOption>,
    #[serde(default)]
    pub has_subtitles: Option<bool>,
    #[serde(default)]
    pub subtitle_languages: Option<Vec<String>>,
    #[serde(default)]
    pub chapters: Option<Vec<Chapter>>,
    #[serde(default)]
    pub preview_restricted: Option<bool>,
}

#[derive(Clone, Serialize, Deserialize)]
pub struct PlaylistEntry {
    pub id: String,
    pub title: String,
    pub url: String,
    pub thumbnail: String,
    pub duration_string: String,
}

#[derive(Clone, Serialize, Deserialize)]
pub struct PlaylistInfo {
    pub id: String,
    pub title: String,
    pub uploader: String,
    pub entries: Vec<PlaylistEntry>,
}

/// Returns extra yt-dlp args to load cookies from a browser's cookie store.
/// Returns empty when disabled. Browser value matches yt-dlp's
/// --cookies-from-browser spec: "chrome", "edge", "firefox", "brave", etc.
pub fn cookies_args(cookies_from_browser: Option<String>) -> Vec<String> {
    match cookies_from_browser.as_deref() {
        Some(b) if !b.is_empty() && b != "none" => {
            vec!["--cookies-from-browser".to_string(), b.to_string()]
        }
        _ => Vec::new(),
    }
}

/// Checks if a URL belongs to known DRM-restricted subscription services
pub fn is_known_drm_service(url: &str) -> bool {
    let lower = url.to_lowercase();
    lower.contains("netflix.com")
        || lower.contains("disneyplus.com")
        || lower.contains("primevideo.com")
        || lower.contains("hulu.com")
        || lower.contains("hbomax.com")
        || lower.contains("max.com")
        || lower.contains("peacocktv.com")
        || lower.contains("paramountplus.com")
        || (lower.contains("apple.com") && lower.contains("/tv"))
        || lower.contains("spotify.com")
}

/// Normalizes YouTube video links by stripping playlists (&list=...), mixes (list=RD...),
/// indexes (&index=...), and tracking parameters so yt-dlp single-video metadata extraction never hangs or fails.
pub fn sanitize_media_url_for_metadata(url: &str) -> String {
    let trimmed = url.trim();
    if trimmed.contains("youtube.com") || trimmed.contains("youtu.be") {
        let extract_11 = |s: &str| -> Option<String> {
            let clean = s.split(['?', '&', '/', '#']).next().unwrap_or(s).trim();
            if clean.len() == 11
                && clean
                    .chars()
                    .all(|c| c.is_ascii_alphanumeric() || c == '-' || c == '_')
            {
                Some(clean.to_string())
            } else {
                None
            }
        };

        if let Some(pos) = trimmed.find("v=") {
            if let Some(vid) = extract_11(&trimmed[pos + 2..]) {
                return format!("https://www.youtube.com/watch?v={}", vid);
            }
        }
        if let Some(pos) = trimmed.find("youtu.be/") {
            if let Some(vid) = extract_11(&trimmed[pos + 9..]) {
                return format!("https://www.youtube.com/watch?v={}", vid);
            }
        }
        if let Some(pos) = trimmed.find("shorts/") {
            if let Some(vid) = extract_11(&trimmed[pos + 7..]) {
                return format!("https://www.youtube.com/watch?v={}", vid);
            }
        }
        if let Some(pos) = trimmed.find("embed/") {
            if let Some(vid) = extract_11(&trimmed[pos + 6..]) {
                return format!("https://www.youtube.com/watch?v={}", vid);
            }
        }
        if let Some(pos) = trimmed.find("live/") {
            if let Some(vid) = extract_11(&trimmed[pos + 5..]) {
                return format!("https://www.youtube.com/watch?v={}", vid);
            }
        }
    }
    trimmed.to_string()
}

/// Tauri command to inspect any URL and extract metadata & format tiers
#[tauri::command]
pub async fn fetch_video_info(
    url: String,
    cookies_from_browser: Option<String>,
    allow_insecure_ssl: Option<bool>,
    app: tauri::AppHandle,
) -> Result<VideoInfo, String> {
    if !crate::bridge::is_safe_web_url(&url) {
        return Err(
            "Invalid or forbidden URL. Only public HTTP/HTTPS URLs are supported.".to_string(),
        );
    }

    if is_known_drm_service(&url) {
        return Err("DRM_PROTECTED: This platform uses hardware-level DRM encryption (Widevine/PlayReady) and cannot be downloaded.".to_string());
    }

    let target_url = sanitize_media_url_for_metadata(&url);
    let yt_dlp_path = get_yt_dlp_path(&app)?;

    let mut cmd = Command::new(&yt_dlp_path);
    cmd.args([
        "--dump-single-json",
        "--no-playlist",
        "--skip-download",
        "--no-warnings",
        "--force-ipv4",
        "--geo-bypass",
        "--socket-timeout",
        "10",
        "--retries",
        "1",
        "--compat-options",
        "no-youtube-unavailable-videos",
        "--extractor-args",
        "youtube:player_client=default,web,mweb,web_embedded,ios;skip=translated_subs,comments",
        "--js-runtimes",
        "node",
    ]);

    if allow_insecure_ssl == Some(true) {
        cmd.arg("--no-check-certificates");
    }

    let auth_cookie_args = crate::auth::get_authenticated_cookie_args(&target_url);
    if !auth_cookie_args.is_empty() {
        for arg in &auth_cookie_args {
            cmd.arg(arg);
        }
    } else {
        for arg in cookies_args(cookies_from_browser.clone()) {
            cmd.arg(arg);
        }
    }
    cmd.arg("--");
    cmd.arg(&target_url);

    #[cfg(target_os = "windows")]
    cmd.creation_flags(0x08000000); // CREATE_NO_WINDOW

    // Resilient 25s metadata timeout: prevents hanging while accommodating slower clients
    let mut output = run_command_with_timeout(cmd, 25, "yt-dlp metadata fetch")
        .map_err(|e| {
            if e.to_lowercase().contains("timed out") {
                "TIMEOUT_UNKNOWN: Platform response timed out after 25s. Format options could not be verified.".to_string()
            } else {
                e
            }
        })?;

    if !output.status.success() {
        let stderr = String::from_utf8_lossy(&output.stderr);
        let err_lower = stderr.to_lowercase();

        // If authenticated cookies were passed but caused rejection (e.g. "The page needs to be reloaded"),
        // fallback to public inspection to avoid blocking public videos.
        if !auth_cookie_args.is_empty()
            && (err_lower.contains("the page needs to be reloaded")
                || err_lower.contains("401 unauthorized")
                || err_lower.contains("expired"))
        {
            let mut retry_cmd = Command::new(&yt_dlp_path);
            retry_cmd.args([
                "--dump-single-json",
                "--no-playlist",
                "--skip-download",
                "--no-warnings",
                "--force-ipv4",
                "--geo-bypass",
                "--socket-timeout",
                "10",
                "--retries",
                "1",
                "--compat-options",
                "no-youtube-unavailable-videos",
                "--extractor-args",
                "youtube:player_client=default,web,mweb,web_embedded,ios;skip=translated_subs,comments",
                "--js-runtimes",
                "node",
            ]);
            if allow_insecure_ssl == Some(true) {
                retry_cmd.arg("--no-check-certificates");
            }
            retry_cmd.arg("--");
            retry_cmd.arg(&target_url);

            #[cfg(target_os = "windows")]
            retry_cmd.creation_flags(0x08000000);

            if let Ok(retry_res) =
                run_command_with_timeout(retry_cmd, 12, "yt-dlp metadata retry without cookies")
            {
                if retry_res.status.success() {
                    output = retry_res;
                }
            }
        }
    }

    if !output.status.success() {
        let stderr = String::from_utf8_lossy(&output.stderr);
        let full_err_lower = stderr.to_lowercase();

        // Check if Chrome/browser cookie database is locked
        let is_chrome_lock = full_err_lower.contains("cookie database")
            || full_err_lower.contains("could not copy")
            || full_err_lower.contains("failed to decrypt with dpapi")
            || (full_err_lower.contains("permission denied") && full_err_lower.contains("cookie"));

        if cookies_from_browser.is_some() && is_chrome_lock {
            return Err("Chrome is locking its cookie database. Close Chrome or disable 'Use Chrome Session' in Settings.".to_string());
        }

        if full_err_lower.contains("http error 429") || full_err_lower.contains("too many requests")
        {
            return Err("RATE_LIMITED: YouTube temporarily rate-limited this request (Too Many Requests / Bot check). Sign in via Settings > Accounts & Sessions or try again shortly.".to_string());
        }

        let cleaned_error = stderr
            .lines()
            .find(|line| line.starts_with("ERROR:"))
            .unwrap_or(&stderr)
            .to_string();

        let err_lower = cleaned_error.to_lowercase();
        if err_lower.contains("drm protected") {
            return Err("DRM_PROTECTED: This media is protected by Digital Rights Management (DRM) and cannot be downloaded.".to_string());
        } else if err_lower.contains("timed out")
            || err_lower.contains("timeout")
            || err_lower.contains("socket timeout")
            || err_lower.contains("read timeout")
            || err_lower.contains("connection timed out")
        {
            return Err("TIMEOUT_UNKNOWN: Platform response timed out after 35s. Format options could not be verified.".to_string());
        } else if full_err_lower.contains("sign in to confirm")
            || full_err_lower.contains("not a bot")
            || full_err_lower.contains("bot detection")
            || err_lower.contains("login required")
            || err_lower.contains("requires login")
            || err_lower.contains("private video")
            || err_lower.contains("this video is private")
            || err_lower.contains("account login required")
            || err_lower.contains("sign in to confirm your age")
            || err_lower.contains("only available to registered users")
            || err_lower.contains("age verification")
            || err_lower.contains("age-restricted")
            || err_lower.contains("age restricted")
            || err_lower.contains("cookies are needed")
            || err_lower.contains("401 unauthorized")
            || (err_lower.contains("403 forbidden")
                && (url.contains("instagram.com")
                    || url.contains("tiktok.com")
                    || url.contains("twitter.com")
                    || url.contains("x.com")
                    || url.contains("coursera.org")))
        {
            let is_age_issue = full_err_lower.contains("age-restricted")
                || full_err_lower.contains("age restricted")
                || full_err_lower.contains("age verification")
                || full_err_lower.contains("sign in to confirm your age");

            if !auth_cookie_args.is_empty() {
                if is_age_issue {
                    return Err("AUTH_EXPIRED: Your session has expired or requires adult account age-verification. Please sign in again under Settings > Accounts & Sessions.".to_string());
                }
                if let Some(site) = crate::auth::get_site_for_url(&target_url) {
                    eprintln!("[Devizee Auth] Session for site '{}' has expired or is invalid. Prompting user to re-login.", site);
                    return Err(format!("AUTH_EXPIRED: Your {} session has expired. Please go to Settings > Accounts & Sessions to re-login.", site));
                }
                return Err("AUTH_EXPIRED: Your session has expired. Please sign in again under Settings > Accounts & Sessions.".to_string());
            }

            return Err("AUTH_REQUIRED: This video is age-restricted or requires login. Go to Settings > Accounts & Sessions to Sign In.".to_string());
        } else if err_lower.contains("unable to extract")
            || err_lower.contains("nsig extraction")
            || err_lower.contains("extractor error")
            || err_lower.contains("signature extraction")
            || err_lower.contains("js player")
        {
            return Err("Update extraction engine: platform changes require updating the engine in Settings.".to_string());
        } else if err_lower.contains("video unavailable")
            || err_lower.contains("video is unavailable")
            || err_lower.contains("unavailable")
            || err_lower.contains("this video has been removed")
        {
            return Err(
                "This video is unavailable, private, or has been removed by the platform."
                    .to_string(),
            );
        } else if err_lower.contains("network")
            || err_lower.contains("errno 11001")
            || err_lower.contains("connection refused")
        {
            return Err(
                "Network connection error. Check your internet connection and try again."
                    .to_string(),
            );
        }

        // Return a clean single-line error without stack traces
        let first_clean_line = cleaned_error
            .lines()
            .find(|l| !l.trim().is_empty())
            .unwrap_or("Unable to inspect this link. Please check the URL and try again.")
            .trim_start_matches("ERROR:")
            .trim();
        return Err(first_clean_line.to_string());
    }

    let json_val: serde_json::Value = serde_json::from_slice(&output.stdout)
        .map_err(|e| format!("Failed to parse metadata JSON: {}", e))?;

    let id = json_val["id"].as_str().unwrap_or("unknown").to_string();
    let title = json_val["title"]
        .as_str()
        .unwrap_or("Untitled Video")
        .to_string();
    let thumbnail = json_val["thumbnail"].as_str().unwrap_or("").to_string();
    let duration = json_val["duration"].as_u64();
    let uploader = json_val["uploader"]
        .as_str()
        .or_else(|| json_val["channel"].as_str())
        .unwrap_or("Unknown Uploader")
        .to_string();

    let duration_string = match duration {
        Some(secs) => {
            let h = secs / 3600;
            let m = (secs % 3600) / 60;
            let s = secs % 60;
            if h > 0 {
                format!("{:02}:{:02}:{:02}", h, m, s)
            } else {
                format!("{:02}:{:02}", m, s)
            }
        }
        None => "--:--".to_string(),
    };

    let mut video_formats: Vec<FormatOption> = Vec::new();
    let mut audio_formats: Vec<FormatOption> = Vec::new();

    // Inspect the raw yt-dlp formats JSON array for actual available resolutions and approximate sizes
    use std::collections::{BTreeMap, BTreeSet};
    let mut detected_resolutions = BTreeSet::new();
    let mut res_filesizes: BTreeMap<u64, u64> = BTreeMap::new();

    let mut best_audio_filesize: u64 = 0;
    if let Some(formats_arr) = json_val.get("formats").and_then(|f| f.as_array()) {
        for f in formats_arr {
            let is_audio_stream = f.get("vcodec").and_then(|v| v.as_str()) == Some("none")
                || (f
                    .get("acodec")
                    .and_then(|a| a.as_str())
                    .map(|a| a != "none")
                    .unwrap_or(false)
                    && f.get("height").and_then(|h| h.as_u64()).unwrap_or(0) == 0);
            if is_audio_stream {
                let sz = f
                    .get("filesize")
                    .and_then(|s| s.as_u64())
                    .or_else(|| f.get("filesize_approx").and_then(|s| s.as_u64()))
                    .unwrap_or(0);
                if sz > best_audio_filesize {
                    best_audio_filesize = sz;
                }
            }
        }

        for f in formats_arr {
            let vcodec_str = f.get("vcodec").and_then(|v| v.as_str());
            let is_not_video = vcodec_str == Some("none");
            if is_not_video {
                continue;
            }

            let mut h = f.get("height").and_then(|h| h.as_u64()).unwrap_or(0);
            let w = f.get("width").and_then(|w| w.as_u64()).unwrap_or(0);

            if h == 0 {
                if let Some(res_str) = f.get("resolution").and_then(|r| r.as_str()) {
                    if let Some((_, h_part)) = res_str.split_once('x') {
                        h = h_part.trim().parse::<u64>().unwrap_or(0);
                    }
                }
            }

            if h == 0 && w == 0 {
                continue;
            }

            // Normalization: for vertical videos (height > width), the resolution tier is width
            let mut effective_h = if h > 0 && w > 0 && h > w { w } else { h };

            // Handle cinema widescreen formats (e.g. 1920x800 -> 1080p, 2560x1080 -> 1440p, 3840x1600 -> 2160p)
            if w >= 7680 && effective_h >= 3200 {
                effective_h = 4320;
            } else if w >= 3840 && effective_h >= 1600 {
                effective_h = 2160;
            } else if w >= 2560 && effective_h >= 1000 {
                effective_h = 1440;
            } else if w >= 1920 && effective_h >= 800 {
                effective_h = 1080;
            } else if w >= 1280 && effective_h >= 540 {
                effective_h = 720;
            } else if w >= 854 && effective_h >= 360 {
                effective_h = 480;
            } else if w >= 640 && effective_h >= 270 {
                effective_h = 360;
            }

            let tier = if effective_h >= 3800 {
                4320
            } else if effective_h >= 2000 {
                2160
            } else if effective_h >= 1300 {
                1440
            } else if effective_h >= 900 {
                1080
            } else if effective_h >= 600 {
                720
            } else if effective_h >= 420 {
                480
            } else if effective_h >= 300 {
                360
            } else if effective_h >= 200 {
                240
            } else if effective_h >= 100 {
                144
            } else {
                0
            };

            if tier > 0 {
                detected_resolutions.insert(tier);
                let raw_size = f
                    .get("filesize")
                    .and_then(|s| s.as_u64())
                    .or_else(|| f.get("filesize_approx").and_then(|s| s.as_u64()))
                    .unwrap_or(0);
                if raw_size > 0 {
                    let total_approx = if vcodec_str.is_some()
                        && f.get("acodec").and_then(|a| a.as_str()) == Some("none")
                    {
                        raw_size + best_audio_filesize
                    } else {
                        raw_size
                    };
                    let cur = res_filesizes.entry(tier).or_insert(0);
                    if total_approx > *cur {
                        *cur = total_approx;
                    }
                }
            }
        }
    }

    // Fallback if raw formats did not report individual stream heights
    let is_strictly_audio_only = json_val
        .get("formats")
        .and_then(|f| f.as_array())
        .map(|arr| {
            !arr.is_empty()
                && arr.iter().all(|f| {
                    f.get("vcodec").and_then(|v| v.as_str()) == Some("none")
                        && f.get("height").and_then(|h| h.as_u64()).unwrap_or(0) == 0
                })
        })
        .unwrap_or(false)
        || json_val.get("vcodec").and_then(|v| v.as_str()) == Some("none");

    if detected_resolutions.is_empty() && !is_strictly_audio_only {
        if let Some(top_h) = json_val.get("height").and_then(|h| h.as_u64()) {
            let max_tier = if top_h >= 3800 {
                4320
            } else if top_h >= 2000 {
                2160
            } else if top_h >= 1300 {
                1440
            } else if top_h >= 900 {
                1080
            } else if top_h >= 600 {
                720
            } else if top_h >= 420 {
                480
            } else {
                360
            };
            for &t in &[4320, 2160, 1440, 1080, 720, 480, 360] {
                if t <= max_tier {
                    detected_resolutions.insert(t);
                }
            }
        } else {
            detected_resolutions.insert(1080);
            detected_resolutions.insert(720);
            detected_resolutions.insert(480);
            detected_resolutions.insert(360);
        }
    }

    let max_height = detected_resolutions
        .iter()
        .next_back()
        .copied()
        .unwrap_or(1080);

    let standard_tiers: &[(u64, &str, &str, &str)] = &[
        (
            4320,
            "bestvideo[height<=4320][height>=2160]+bestaudio/bestvideo[width<=4320][width>=2160]+bestaudio/best[height<=4320][height>=2160]/best[width<=4320][width>=2160]",
            "8K (4320p Ultra HD)",
            "4320p",
        ),
        (
            2160,
            "bestvideo[height<=2160][height>=1440]+bestaudio/bestvideo[width<=2160][width>=1440]+bestaudio/best[height<=2160][height>=1440]/best[width<=2160][width>=1440]",
            "4K (2160p Ultra HD)",
            "2160p",
        ),
        (
            1440,
            "bestvideo[height<=1440][height>=1080]+bestaudio/bestvideo[width<=1440][width>=1080]+bestaudio/best[height<=1440][height>=1080]/best[width<=1440][width>=1080]",
            "2K (1440p QHD)",
            "1440p",
        ),
        (
            1080,
            "bestvideo[height<=1080][height>=720]+bestaudio/bestvideo[width<=1080][width>=720]+bestaudio/best[height<=1080][height>=720]/best[width<=1080][width>=720]",
            "1080p (Full HD)",
            "1080p",
        ),
        (
            720,
            "bestvideo[height<=720][height>=480]+bestaudio/bestvideo[width<=720][width>=480]+bestaudio/best[height<=720][height>=480]/best[width<=720][width>=480]",
            "720p (HD)",
            "720p",
        ),
        (
            480,
            "bestvideo[height<=480][height>=360]+bestaudio/bestvideo[width<=480][width>=360]+bestaudio/best[height<=480][height>=360]/best[width<=480][width>=360]",
            "480p (Standard)",
            "480p",
        ),
        (
            360,
            "bestvideo[height<=360]+bestaudio/bestvideo[width<=360]+bestaudio/best[height<=360]/best[width<=360]/best",
            "360p (SD)",
            "360p",
        ),
        (
            240,
            "bestvideo[height<=240]+bestaudio/bestvideo[width<=240]+bestaudio/best[height<=240]/best[width<=240]/best",
            "240p (Low)",
            "240p",
        ),
        (
            144,
            "bestvideo[height<=144]+bestaudio/bestvideo[width<=144]+bestaudio/best[height<=144]/best[width<=144]/best",
            "144p (Minimum)",
            "144p",
        ),
    ];

    for &(tier, fmt_id, label, res_str) in standard_tiers {
        if detected_resolutions.contains(&tier) {
            let approx = res_filesizes.get(&tier).copied().filter(|&s| s > 0);
            video_formats.push(FormatOption {
                format_id: fmt_id.to_string(),
                label: label.to_string(),
                ext: "mp4".to_string(),
                is_audio_only: false,
                resolution: Some(res_str.to_string()),
                filesize_approx: approx,
                is_highest_available: tier == max_height,
            });
        }
    }

    // -- AUDIO FORMATS (Primary + Dropdown) --
    let approx_audio_size = if best_audio_filesize > 0 {
        Some(best_audio_filesize)
    } else {
        None
    };
    audio_formats.push(FormatOption {
        format_id: "bestaudio/best".to_string(),
        label: "MP3 (320 kbps)".to_string(),
        ext: "mp3".to_string(),
        is_audio_only: true,
        resolution: None,
        filesize_approx: approx_audio_size,
        is_highest_available: false,
    });

    audio_formats.push(FormatOption {
        format_id: "bestaudio/best".to_string(),
        label: "M4A (256 kbps AAC)".to_string(),
        ext: "m4a".to_string(),
        is_audio_only: true,
        resolution: None,
        filesize_approx: approx_audio_size,
        is_highest_available: false,
    });

    audio_formats.push(FormatOption {
        format_id: "bestaudio/best".to_string(),
        label: "FLAC (Lossless)".to_string(),
        ext: "flac".to_string(),
        is_audio_only: true,
        resolution: None,
        filesize_approx: approx_audio_size,
        is_highest_available: false,
    });

    audio_formats.push(FormatOption {
        format_id: "bestaudio/best".to_string(),
        label: "WAV (Uncompressed)".to_string(),
        ext: "wav".to_string(),
        is_audio_only: true,
        resolution: None,
        filesize_approx: approx_audio_size,
        is_highest_available: false,
    });

    audio_formats.push(FormatOption {
        format_id: "bestaudio/best".to_string(),
        label: "Opus (160 kbps)".to_string(),
        ext: "opus".to_string(),
        is_audio_only: true,
        resolution: None,
        filesize_approx: approx_audio_size,
        is_highest_available: false,
    });

    let mut formats = video_formats.clone();
    formats.extend(audio_formats.clone());

    let mut sub_langs: Vec<String> = Vec::new();
    if let Some(subs) = json_val.get("subtitles").and_then(|s| s.as_object()) {
        for k in subs.keys() {
            if !sub_langs.contains(k) {
                sub_langs.push(k.clone());
            }
        }
    }
    if let Some(autos) = json_val
        .get("automatic_captions")
        .and_then(|s| s.as_object())
    {
        for k in autos.keys() {
            if !sub_langs.contains(k) {
                sub_langs.push(k.clone());
            }
        }
    }
    let has_subtitles = !sub_langs.is_empty();

    let chapters = json_val["chapters"].as_array().map(|arr| {
        arr.iter()
            .filter_map(|ch| {
                let start = ch["start_time"].as_f64()?;
                let end = ch["end_time"].as_f64().unwrap_or(start);
                let title = ch["title"].as_str().unwrap_or("Chapter").to_string();
                Some(Chapter {
                    start_time: start,
                    end_time: end,
                    title,
                })
            })
            .collect::<Vec<_>>()
    });

    Ok(VideoInfo {
        id,
        title,
        url,
        thumbnail,
        duration,
        duration_string,
        uploader,
        video_formats,
        audio_formats,
        formats,
        has_subtitles: Some(has_subtitles),
        subtitle_languages: Some(sub_langs),
        chapters,
        preview_restricted: Some(false),
    })
}

#[tauri::command]
pub async fn get_video_stream_url(
    url: String,
    cookies_from_browser: Option<String>,
    is_audio: Option<bool>,
    app: tauri::AppHandle,
) -> Result<String, String> {
    if !crate::bridge::is_safe_web_url(&url) {
        return Err(
            "Invalid or forbidden URL. Only public HTTP/HTTPS URLs are supported.".to_string(),
        );
    }
    if is_known_drm_service(&url) {
        return Err("DRM_PROTECTED: This platform uses hardware-level DRM encryption (Widevine/PlayReady) and cannot be streamed or downloaded.".to_string());
    }
    let yt_dlp_path = get_yt_dlp_path(&app)?;
    let mut cmd = Command::new(&yt_dlp_path);
    let format_selector = if is_audio.unwrap_or(false) {
        "bestaudio[ext=m4a]/bestaudio[ext=mp3]/bestaudio/best"
    } else {
        "best[vcodec!=none][acodec!=none][ext=mp4]/best[vcodec!=none][acodec!=none]/best[ext=mp4]/best"
    };
    cmd.args([
        "-f",
        format_selector,
        "-g",
        "--no-playlist",
        "--force-ipv4",
        "--geo-bypass",
        "--socket-timeout",
        "30",
        "--retries",
        "3",
        "--no-warnings",
        "--extractor-args",
        "youtube:player_client=web,default;skip=translated_subs,comments",
        "--js-runtimes",
        "node",
    ]);
    let target_url = sanitize_media_url_for_metadata(&url);
    let auth_cookie_args = crate::auth::get_authenticated_cookie_args(&target_url);
    if !auth_cookie_args.is_empty() {
        for arg in &auth_cookie_args {
            cmd.arg(arg);
        }
    } else {
        for arg in cookies_args(cookies_from_browser) {
            cmd.arg(arg);
        }
    }
    cmd.arg("--");
    cmd.arg(&target_url);
    #[cfg(target_os = "windows")]
    cmd.creation_flags(0x08000000);

    // Bug 8: 30s timeout.
    let output = run_command_with_timeout(cmd, 30, "yt-dlp video stream url")?;
    if output.status.success() {
        let stream_url = String::from_utf8_lossy(&output.stdout)
            .lines()
            .next()
            .unwrap_or("")
            .trim()
            .to_string();
        if !stream_url.is_empty() {
            return Ok(stream_url);
        }
    } else {
        let stderr = String::from_utf8_lossy(&output.stderr);
        let err_lower = stderr.to_lowercase();
        if err_lower.contains("drm protected") {
            return Err("DRM_PROTECTED: This media is protected by Digital Rights Management (DRM) and cannot be streamed or downloaded.".to_string());
        }
        if err_lower.contains("sign in to confirm")
            || err_lower.contains("login required")
            || err_lower.contains("requires login")
            || err_lower.contains("private video")
            || err_lower.contains("age-restricted")
            || err_lower.contains("age restricted")
            || err_lower.contains("embed")
            || err_lower.contains("403 forbidden")
        {
            return Err("PREVIEW_RESTRICTED: Inline stream is restricted by platform policy, but full offline download is supported.".to_string());
        }
    }
    Err("PREVIEW_RESTRICTED: Inline stream is restricted by platform policy, but full offline download is supported.".to_string())
}

#[tauri::command]
pub async fn fetch_playlist_info(
    url: String,
    cookies_from_browser: Option<String>,
    app: tauri::AppHandle,
) -> Result<PlaylistInfo, String> {
    if !crate::bridge::is_safe_web_url(&url) {
        return Err(
            "Invalid or forbidden URL. Only public HTTP/HTTPS URLs are supported.".to_string(),
        );
    }
    let yt_dlp_path = get_yt_dlp_path(&app)?;

    let mut cmd = Command::new(&yt_dlp_path);
    cmd.args([
        "--dump-single-json",
        "--flat-playlist",
        "--yes-playlist",
        "--playlist-end",
        "100",
        "--no-warnings",
        "--force-ipv4",
        "--geo-bypass",
        "--socket-timeout",
        "10",
        "--retries",
        "1",
        "--compat-options",
        "no-youtube-unavailable-videos",
        "--extractor-args",
        "youtube:player_client=web,default;skip=translated_subs,comments",
        "--js-runtimes",
        "node",
    ]);
    let auth_cookie_args = crate::auth::get_authenticated_cookie_args(&url);
    if !auth_cookie_args.is_empty() {
        for arg in &auth_cookie_args {
            cmd.arg(arg);
        }
    } else {
        for arg in cookies_args(cookies_from_browser) {
            cmd.arg(arg);
        }
    }
    cmd.arg("--");
    cmd.arg(&url);

    #[cfg(target_os = "windows")]
    cmd.creation_flags(0x08000000);

    // Fast 20s timeout for playlist flat listing
    let output = run_command_with_timeout(cmd, 20, "yt-dlp playlist fetch")?;

    if !output.status.success() {
        let stderr = String::from_utf8_lossy(&output.stderr);
        let err_lower = stderr.to_lowercase();
        if err_lower.contains("timed out")
            || err_lower.contains("timeout")
            || err_lower.contains("socket timeout")
            || err_lower.contains("read timeout")
            || err_lower.contains("connection timed out")
        {
            return Err(
                "Network timeout. Please check your internet connection and try again.".to_string(),
            );
        } else if err_lower.contains("sign in to confirm")
            || err_lower.contains("login required")
            || err_lower.contains("requires login")
            || err_lower.contains("private video")
            || err_lower.contains("this video is private")
            || err_lower.contains("account login required")
            || err_lower.contains("sign in to confirm your age")
        {
            if !auth_cookie_args.is_empty() {
                if let Some(site) = crate::auth::get_site_for_url(&url) {
                    eprintln!("[Devizee Auth] Session for site '{}' has expired or is invalid. Prompting user to re-login.", site);
                    return Err(format!("AUTH_EXPIRED: Your {} session has expired. Please go to Settings > Accounts & Sessions to re-login.", site));
                }
            }
            return Err("AUTH_REQUIRED: This playlist requires you to be signed in. Go to Settings > Accounts & Sessions to Sign In.".to_string());
        }
        let first_clean_line = stderr
            .lines()
            .find(|l| !l.trim().is_empty())
            .unwrap_or("Unable to inspect this playlist link. Please check the URL and try again.")
            .trim_start_matches("ERROR:")
            .trim();
        return Err(first_clean_line.to_string());
    }

    let json_val: serde_json::Value = serde_json::from_slice(&output.stdout)
        .map_err(|e| format!("Failed to parse JSON: {}", e))?;

    let id = json_val["id"].as_str().unwrap_or("unknown").to_string();
    let title = json_val["title"]
        .as_str()
        .unwrap_or("Untitled Playlist")
        .to_string();
    let uploader = json_val["uploader"]
        .as_str()
        .or_else(|| json_val["channel"].as_str())
        .unwrap_or("Unknown")
        .to_string();

    let mut entries = Vec::new();
    if let Some(entries_arr) = json_val["entries"].as_array() {
        for entry in entries_arr {
            let entry_id = entry["id"].as_str().unwrap_or("").to_string();
            let entry_title = entry["title"]
                .as_str()
                .unwrap_or("Unknown Title")
                .to_string();
            let entry_url = entry["url"].as_str().unwrap_or("").to_string();

            let final_url = if (!entry_url.starts_with("http") || entry_url.is_empty())
                && !entry_id.is_empty()
            {
                format!("https://www.youtube.com/watch?v={}", entry_id)
            } else {
                entry_url
            };

            let thumbnail = entry["thumbnail"]
                .as_str()
                .or_else(|| {
                    entry["thumbnails"]
                        .as_array()
                        .and_then(|arr| arr.last())
                        .and_then(|t| t["url"].as_str())
                })
                .map(|s| s.to_string())
                .unwrap_or_else(|| {
                    if !entry_id.is_empty() {
                        format!("https://i.ytimg.com/vi/{}/hqdefault.jpg", entry_id)
                    } else {
                        "".to_string()
                    }
                });

            let duration_secs = entry["duration"].as_u64();
            let duration_string = match duration_secs {
                Some(secs) => {
                    let m = secs / 60;
                    let s = secs % 60;
                    format!("{}:{:02}", m, s)
                }
                None => "--:--".to_string(),
            };

            if !entry_id.is_empty() {
                entries.push(PlaylistEntry {
                    id: entry_id,
                    title: entry_title,
                    url: final_url,
                    thumbnail,
                    duration_string,
                });
            }
        }
    }

    Ok(PlaylistInfo {
        id,
        title,
        uploader,
        entries,
    })
}

#[tauri::command]
pub async fn search_youtube(
    query: String,
    cookies_from_browser: Option<String>,
    app: tauri::AppHandle,
) -> Result<Vec<PlaylistEntry>, String> {
    let yt_dlp_path = get_yt_dlp_path(&app)?;
    let clean_query = query.trim();
    if clean_query.is_empty() {
        return Ok(Vec::new());
    }
    if clean_query.len() > 256
        || clean_query.contains('\0')
        || clean_query.chars().any(|c| c.is_control() && c != '\t')
    {
        return Err(
            "Search query contains invalid characters or exceeds 256 characters.".to_string(),
        );
    }
    let search_term = format!("ytsearch5:{}", clean_query);

    let mut cmd = Command::new(&yt_dlp_path);
    cmd.args([
        "--dump-single-json",
        "--flat-playlist",
        "--skip-download",
        "--no-warnings",
        "--compat-options",
        "no-youtube-unavailable-videos",
    ]);
    let auth_cookie_args = crate::auth::get_authenticated_cookie_args("https://www.youtube.com");
    if !auth_cookie_args.is_empty() {
        for arg in &auth_cookie_args {
            cmd.arg(arg);
        }
    } else {
        for arg in cookies_args(cookies_from_browser) {
            cmd.arg(arg);
        }
    }
    cmd.arg("--");
    cmd.arg(&search_term);

    #[cfg(target_os = "windows")]
    cmd.creation_flags(0x08000000);

    // F-20: 30s timeout
    let output = run_command_with_timeout(cmd, 30, "YouTube search")?;
    if !output.status.success() {
        return Err("YouTube search failed".to_string());
    }

    let json_val: serde_json::Value = serde_json::from_slice(&output.stdout)
        .map_err(|e| format!("Failed to parse search results: {}", e))?;

    let mut entries = Vec::new();
    if let Some(arr) = json_val["entries"].as_array() {
        for entry in arr {
            let entry_id = entry["id"].as_str().unwrap_or("").to_string();
            let entry_title = entry["title"]
                .as_str()
                .unwrap_or("Untitled Video")
                .to_string();
            let final_url = entry["url"]
                .as_str()
                .map(|u| {
                    if u.starts_with("http") {
                        u.to_string()
                    } else {
                        format!("https://www.youtube.com/watch?v={}", u)
                    }
                })
                .unwrap_or_else(|| format!("https://www.youtube.com/watch?v={}", entry_id));

            let thumbnail = entry["thumbnail"]
                .as_str()
                .map(|t| t.to_string())
                .unwrap_or_else(|| {
                    if !entry_id.is_empty() {
                        format!("https://i.ytimg.com/vi/{}/hqdefault.jpg", entry_id)
                    } else {
                        "".to_string()
                    }
                });

            let duration_secs = entry["duration"].as_u64();
            let duration_string = match duration_secs {
                Some(secs) => {
                    let m = secs / 60;
                    let s = secs % 60;
                    format!("{}:{:02}", m, s)
                }
                None => "--:--".to_string(),
            };

            if !entry_id.is_empty() {
                entries.push(PlaylistEntry {
                    id: entry_id,
                    title: entry_title,
                    url: final_url,
                    thumbnail,
                    duration_string,
                });
            }
        }
    }

    Ok(entries)
}
