# Competitor Notes: Open Video Downloader

## 1. Snapshot
- Product: Open Video Downloader (OVD, repository: `youtube-dl-gui`)
- Developer: Jelle Glebbeek (`jely2002`) and community contributors
- Platforms: Windows (10/11), macOS (Universal: Intel & Apple Silicon), Linux
  Source: https://github.com/jely2002/youtube-dl-gui (Accessed: 2026-11-03)
- Price / License: 100% Free and Open Source under GPL-2.0 License.
  Source: https://github.com/jely2002/youtube-dl-gui/blob/master/LICENSE (Accessed: 2026-11-03)
- Open or Closed Source: Open Source. Rewritten from legacy Electron (v2) to Tauri (Rust) + Vue 3 + TypeScript (v3 series).
  Source: https://github.com/jely2002/youtube-dl-gui (Accessed: 2026-11-03)
- Download Engine: yt-dlp and FFmpeg (bundled and automatically updated).
- Latest Release Date: Version 3.2.1 released July 2026 (v3.1.0 in late 2024 / 2025).
  Source: https://github.com/jely2002/youtube-dl-gui/releases (Accessed: 2026-11-03)

## 2. Video Capture
- Ways to Start a Download:
  - Top search/URL bar: Paste video URL and press Enter or click "+".
  - Clipboard Auto-Detection: Automatically monitors system clipboard for supported video URLs and queues them.
  - Drag and drop: Drag links or files directly into the window.
  - Batch Importer: Ingests bulk URLs from plain `.txt` or `.csv` files.
  - Playlists and Channels: Ingests entire playlists, reverses playlist item order, or selects index ranges.
  Source: https://github.com/jely2002/youtube-dl-gui (Accessed: 2026-11-03)
- Site Support Claims:
  - Supports all 1,000+ sites maintained in yt-dlp's extractor database.
- DRM Stance:
  - Strictly non-circumventing. Respects yt-dlp boundaries; encrypted DRM streams are not supported.

## 3. Quality and Formats
- Resolution & Codecs:
  - Resolutions: Best available (from 144p to 4K and 8K 60fps).
  - Containers: MP4, MKV, WebM, AVI (video); MP3, M4A, FLAC, WAV, OPUS (audio).
  - Codecs: Configurable priority for AVC (H.264), VP9, or AV1.
- Merging & Muxing:
  - Automatically merges video and audio tracks via bundled FFmpeg. Includes an option for MP4 container branding (`mp42`) to maximize compatibility with video editing software.
- Audio Extraction:
  - One-click audio mode extracting to MP3, M4A, AAC, or lossless FLAC.
- Subtitles:
  - Downloads embedded or external subtitle tracks (.srt, .vtt), with language filtering and options for auto-generated captions.
- Trimming & Advanced Cuts:
  - Features a precise cut mode allowing start and end timestamp clipping.
  - SponsorBlock Cuts Integration: Supports native integration with the SponsorBlock API, allowing users to automatically excise sponsored segments, intros, and end cards directly during the download process.
  Source: https://github.com/jely2002/youtube-dl-gui/releases (Accessed: 2026-11-03)
- Fallback Behavior:
  - Falls back to nearest lower resolution if the exact selected quality is missing.

## 4. Browser Extension
- Browser Extension Status:
  - None. Open Video Downloader has no companion browser extension.
  Source: https://github.com/jely2002/youtube-dl-gui (Accessed: 2026-11-03)
- Desktop App Relationship:
  - Relies entirely on system clipboard polling or manual copy-pasting to capture video URLs from web browsers.
- Behavior When Desktop App Is Closed:
  - Not applicable (no browser extension exists to intercept requests).

## 5. Security and Privacy
- Code Signing:
  - Windows installers (`.msi` / `.exe`) are built via GitHub Actions CI/CD; lack expensive EV code signing certificates, which occasionally causes Microsoft Defender SmartScreen prompts on fresh version rollouts.
- Telemetry:
  - Zero analytics, zero ad SDKs, zero telemetry pings. Entire codebase is auditable on GitHub.
- Ads & Bundled Offers:
  - 100% clean. No bundled toolbars, installers, or promotional popups.
- Update Mechanism:
  - In-app notification when a new GitHub release is detected; checks and updates the internal yt-dlp executable automatically on launch.
- Login & Cookie Handling:
  - Supports importing Netscape-formatted `cookies.txt` files or passing `--cookies-from-browser` commands to access private and age-restricted media.
- Security Policy:
  - Standard open-source vulnerability reporting via GitHub Security Advisories.

## 6. Error Handling
- Messages Shown:
  - Cards show status tags: "Analyzing", "Downloading", "Completed", or "Error".
- Retry and Resume:
  - Automatic retry for transient connection drops; resumes partial `.part` chunks.
- Diagnostics & Log Export:
  - Users can click on an item to inspect raw yt-dlp terminal output logs, making troubleshooting failed extractions straightforward.
- Bug Reporting:
  - Community-driven triage via GitHub Issues (`jely2002/youtube-dl-gui/issues`).
- Resilience to Site Changes:
  - Updates yt-dlp in the background to mitigate upstream breaking changes on YouTube, TikTok, and other platforms.

## 7. Workflow and UX
- First Run:
  - High-performance, lightweight UI built with Tauri and Vue 3. Quick initial startup (<1 second), minimal memory footprint (around 60 MB RAM).
- Queue Management:
  - High concurrency support: allows up to 32 parallel downloads. Queue controls include pause, cancel, clear finished, and re-order.
- Notifications:
  - Native desktop notifications on download completion.
- Post-Download Actions:
  - Double-click item to play in system media player; right-click to open containing folder.
- Settings:
  - Highly detailed settings: custom yt-dlp arguments, SponsorBlock categories, filename formatting templates, proxy support, and default download directory.

## 8. Strengths, Weaknesses, and Recurring User Complaints
- Strengths:
  - Tauri + Rust architecture delivers outstanding desktop performance, tiny disk footprint (~30 MB installer), and minimal RAM consumption compared to Electron alternatives.
  - SponsorBlock cuts integration automatically purges sponsor segments from downloaded videos.
  - Support for custom yt-dlp CLI flags provides extreme flexibility for power users.
  - Up to 32 concurrent downloads with smooth queue throttling.
- Weaknesses:
  - Completely lacks a companion browser extension: users must manually copy URLs or leave clipboard monitoring active.
  - Clipboard monitoring can be overly aggressive, capturing unrelated copied text or URLs.
  - Lack of code signing causes Windows SmartScreen friction during installations.
  - No integrated visual trimmer timeline (requires manual timestamp typing).
- Recurring Complaints:
  - Unsigned Windows binary flags SmartScreen warnings on new releases.
    Source: https://github.com/jely2002/youtube-dl-gui/issues (Accessed: 2026-11-03)
  - Absence of a 1-click browser extension for media sniffing.
    Source: https://github.com/jely2002/youtube-dl-gui/issues (Accessed: 2026-11-03)

## 9. Ideas Worth Borrowing and Things to Avoid
- Ideas Worth Borrowing:
  - SponsorBlock integration: passing `--sponsorblock-remove` to yt-dlp gives users clean, sponsor-free videos automatically.
  - Custom yt-dlp arguments field in settings: allows power users to pass niche extractor options without modifying code.
  - Tauri + Rust architectural efficiency: proves that modern web UI + Rust backend is the ideal lightweight stack for video managers.
- Things to Avoid:
  - Failing to provide a companion browser extension, forcing users into tedious manual URL copying.
  - Overly aggressive global clipboard watching that grabs non-video links unintentionally.
