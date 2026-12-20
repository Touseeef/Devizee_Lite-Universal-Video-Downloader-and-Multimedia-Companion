# Competitor Notes: Stacher

## 1. Snapshot
- Product: Stacher (Stacher 7)
- Developer: Wes ("Wukko")
- Platforms: Windows (10/11), macOS (Intel and Apple Silicon), Linux
  Source: https://stacher.io/ (Accessed: 2026-11-03)
- Price / License: Closed-source proprietary freeware. Free core application; optional Stacher Premium subscription via Patreon ($3/mo to $10/mo) unlocking custom UI themes, multi-device settings sync, and advanced library management tools.
  Source: https://stacher.io/ (Accessed: 2026-11-03)
  Source: https://www.patreon.com/wukko (Accessed: 2026-11-03)
- Open or Closed Source: Closed Source GUI (wraps open-source binaries `yt-dlp` and `ffmpeg`).
- Download Engine: yt-dlp and FFmpeg.
- Latest Release Date: Version 7.1.13 released in mid-2026 (Stacher 7 ground-up rewrite).
  Source: https://stacher.io/ (Accessed: 2026-11-03)
  Source: https://www.videohelp.com/software/Stacher (Accessed: 2026-11-03)

## 2. Video Capture
- Ways to Start a Download:
  - Central URL input bar on the main dashboard.
  - Automatic clipboard monitoring: Captures copied media URLs and prompts or auto-queues.
  - Batch file support: Ingests text files with URL lists using `--batch-file` syntax or `file://` prefix.
  - Drag and drop: Drag links directly into the dashboard.
  - Playlist parsing: Scans YouTube/Vimeo playlists, expanding individual tracks for selective downloading.
  Source: https://stacher.io/ (Accessed: 2026-11-03)
- Site Support Claims:
  - Full compatibility with all 1,000+ streaming sites supported by yt-dlp.
- DRM Stance:
  - Strict non-circumvention. Complies with yt-dlp architecture; does not decrypt Widevine/PlayReady protected streams.

## 3. Quality and Formats
- Resolution & Codecs:
  - Supports all available streams (720p, 1080p, 1440p, 4K, 8K, HDR).
  - Containers: MP4, MKV, WebM, AVI.
  - Codecs: H.264, VP9, AV1.
- Merging & Muxing:
  - Uses bundled or system FFmpeg to remux separate video and audio DASH streams.
- Audio Extraction:
  - Instant toggle between "Best Video" and "Best Audio" (MP3, M4A, FLAC, OPUS, WAV).
- Subtitles:
  - Can download closed captions (.srt, .vtt) and embed subtitles into output containers.
- Trimming & Cropping:
  - Advanced Visual Crop and Trim Tool: Allows users to scrub video frames or enter precise timestamps to download specific clips without fetching the entire file. Supports multiple clip selections simultaneously.
  Source: https://stacher.io/ (Accessed: 2026-11-03)
- Media Conversions:
  - Built-in post-processing format converter (e.g. MP4 to MP3, MOV to GIF) with hardware acceleration options.

## 4. Browser Extension
- Browser Extension Status:
  - None. Stacher does not offer an official companion browser extension.
  Source: https://stacher.io/ (Accessed: 2026-11-03)
- Desktop App Relationship:
  - Workflow is strictly manual paste or background clipboard detection.
- Behavior When Desktop App Is Closed:
  - Not applicable (no browser extension exists).

## 5. Security and Privacy
- Code Signing:
  - Windows installers (`.exe`) are code-signed with independent developer certificates. macOS builds are notarized.
- Telemetry:
  - Basic anonymous update check pings to Stacher servers (`*.stacher.io`) and GitHub. No commercial ad-tracking SDKs.
- Ads & Bundled Offers:
  - Clean installer. No third-party bundleware or PUPs. Includes subtle in-app prompts to support development on Patreon.
- Update Mechanism:
  - Automatic in-app update checks for both the Stacher application and the underlying `yt-dlp` executable. Includes a toggle to switch between yt-dlp `stable` and `nightly` branches.
- Login & Cookie Handling:
  - Allows passing `--cookies-from-browser` (Chrome, Firefox, Edge, Brave, Vivaldi) or specifying a custom `cookies.txt` file to download member-only or age-restricted videos.

## 6. Error Handling
- Messages Shown:
  - Cards transition to red on error with high-level descriptions ("HTTP Error 403: Forbidden", "FFmpeg not found", "Extractor error").
- Retry and Resume:
  - Automated download failure handlers and retry buttons. Resumes partial `.part` files.
- Diagnostics & Log Export:
  - Dedicated "Console" / "View Log" drawer per item showing raw yt-dlp CLI output.
- Bug Reporting:
  - Active Reddit community (`r/StacherIO`) and Discord server where the developer triages user bugs.
- Resilience to Site Changes:
  - Mitigates platform breaks by offering 1-click in-app yt-dlp updates and a quick switch to the `nightly` build branch.

## 7. Workflow and UX
- First Run:
  - Visually striking, retro-modern interface built with Electron. Checks for FFmpeg on first launch; displays a top-right status badge ("FFMPEG NOT FOUND") that auto-downloads the necessary binaries when clicked.
- Configuration Spotlight:
  - Pressing `Ctrl + P` (or `Cmd + P`) opens a command-palette style Spotlight modal where power users can quickly switch configurations, toggle arguments, or change download targets.
- Library & Disk Metrics:
  - Includes a built-in media management "Library" tab that tracks downloaded files, displays total disk usage, and identifies duplicate downloads.
- Notifications:
  - System desktop notifications upon download completion.
- Post-Download Actions:
  - "Open in Folder", "Play Video", or execute pre/post-download shell scripts.

## 8. Strengths, Weaknesses, and Recurring User Complaints
- Strengths:
  - Outstanding visual design and workflow polish: Configuration Spotlight (`Ctrl+P`) and retro themes create an engaging user experience.
  - Built-in Visual Trimmer allows downloading exact video segments without pulling whole multi-gigabyte files.
  - Automatic FFmpeg downloader badge solves the classic "FFmpeg missing" friction point.
  - Built-in Library panel with disk space metrics and duplicate tracking.
- Weaknesses:
  - Closed source proprietary GUI (source code is not available on GitHub).
  - Heavy resource consumption due to the Electron runtime (150-250 MB RAM baseline compared to Tauri's ~40-60 MB).
  - No companion browser extension for in-page stream detection.
  - Advanced cosmetic themes and multi-device sync locked behind paid Patreon subscriptions.
- Recurring Complaints:
  - FFmpeg path confusion and post-processing merge errors on initial setup.
    Source: https://www.reddit.com/r/StacherIO/ (Accessed: 2026-11-03)
  - YouTube 403 Forbidden errors when bundled yt-dlp falls behind YouTube changes, requiring manual branch switching.
    Source: https://www.reddit.com/r/StacherIO/comments/ (Accessed: 2026-11-03)

## 9. Ideas Worth Borrowing and Things to Avoid
- Ideas Worth Borrowing:
  - Configuration Spotlight (`Ctrl + P`): keyboard-driven command palette for power users to toggle download profiles rapidly.
  - One-click missing dependency resolution: clicking an "FFmpeg Missing" badge automatically pulls and configures the binary into the local app folder.
  - Pre-download visual trimming with interactive timeline scrubbing.
- Things to Avoid:
  - Closed-source proprietary licensing for a frontend wrapped around open-source tools.
  - Bloated Electron memory consumption for a desktop utility.
  - Locking core features like custom themes behind subscription paywalls.
