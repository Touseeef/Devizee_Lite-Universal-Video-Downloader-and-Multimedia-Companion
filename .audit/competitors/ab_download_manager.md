# Competitor Notes: AB Download Manager

## 1. Snapshot
- Product: AB Download Manager
- Developer: AmirHossein Abdolmotallebi (`amir1376`)
- Platforms: Windows (10/11), Linux, macOS, Android
  Source: https://abdownloadmanager.com/ (Accessed: 2026-11-03)
  Source: https://github.com/amir1376/ab-download-manager (Accessed: 2026-11-03)
- Price / License: 100% Free and Open Source under Apache-2.0 License.
  Source: https://github.com/amir1376/ab-download-manager/blob/master/LICENSE (Accessed: 2026-11-03)
- Open or Closed Source: Open Source (Kotlin Multiplatform + Compose Multiplatform).
- Download Engine: Custom multithreaded HTTP/HTTPS and basic HLS stream downloader written in Kotlin. Does not embed or wrap yt-dlp.
  Source: https://github.com/amir1376/ab-download-manager (Accessed: 2026-11-03)
- Latest Release Date: Version 1.11.2 released November 1, 2026.
  Source: https://github.com/amir1376/ab-download-manager/releases (Accessed: 2026-11-03)

## 2. Video Capture
- Ways to Start a Download:
  - Official browser extension intercepting media downloads and providing context menu actions ("Download with AB Download Manager").
  - Clipboard monitoring: Can detect copied URLs and prompt for immediate download.
  - Manual URL paste: "+" button in the desktop interface.
  - Batch download dialog: Paste multiple URLs for queued downloads.
  Source: https://github.com/amir1376/ab-download-manager (Accessed: 2026-11-03)
- Site Support Claims:
  - Supports direct media links (MP4, WebM, MKV, MP3, etc.) and unencrypted HLS (.m3u8) streams across the web.
  - Explicit Non-Support for YouTube: Official Chrome Web Store listing explicitly states: "Note: Due to Google Chrome Web Store policies, downloading videos from YouTube is not supported."
  Source: https://chromewebstore.google.com/detail/ab-download-manager-brows/ (Accessed: 2026-11-03)
- DRM Stance:
  - Strictly no DRM decryption. Encrypted DASH/HLS and Widevine/PlayReady protected media streams are not supported.

## 3. Quality and Formats
- Resolution & Codecs:
  - Captures whatever direct video file stream is intercepted or specified by the .m3u8 playlist.
  - Containers: MP4, WebM, MKV, AVI, TS.
  - Codecs: Dependent on underlying direct stream (H.264, VP9, AV1, AAC).
- Merging & Muxing:
  - Basic HLS segment stitching. Because it lacks a built-in yt-dlp/ffmpeg pipeline, it cannot dynamically split, grab, and remux separate YouTube DASH adaptive video and audio tracks.
- Audio Extraction:
  - Can download raw audio streams if directly linked (.mp3, .m4a, .aac), but lacks integrated audio transcoding/extraction from video containers.
- Subtitles:
  - Not supported (no subtitle harvesting or embedding pipeline).
- Trimming:
  - Not supported (no visual range trimming or time-segment clipping).
- Fallback Behavior:
  - Fails or displays download error if a stream URL expires or returns a 403 HTTP error.

## 4. Browser Extension
- Browsers Supported:
  - Google Chrome, Mozilla Firefox, Microsoft Edge, Opera, Brave, and other Chromium/Gecko browsers.
  Source: https://addons.mozilla.org/en-US/firefox/addon/ab-download-manager/ (Accessed: 2026-11-03)
- Detection Mechanism:
  - Listens to webRequest / webNavigation events, detects matching media extensions, and identifies active HTML5 media elements.
- Permissions Requested:
  - `downloads`, `nativeMessaging`, `storage`, `contextMenus`, and host permissions (`<all_urls>`).
- Extension UI:
  - Popup window displaying connection status to desktop app, quick toggle for link interception, and recent downloads. Injects floating download button on detected media players.
- Link to Desktop App:
  - Dual communication model:
    1. Local loopback REST API server on `localhost:15151` with security API tokens.
    2. Native Messaging Host (`ab-download-manager-host`) allowing the extension to wake up or launch the desktop application if it is not currently running.
  Source: https://github.com/amir1376/ab-download-manager (Accessed: 2026-11-03)
- Behavior When Desktop App Is Closed:
  - The extension leverages native messaging to launch the desktop application. If native messaging fails or is unconfigured, the extension alerts the user that AB Download Manager is offline.

## 5. Security and Privacy
- Code Signing:
  - GitHub releases are built via automated GitHub Actions CI/CD workflows. Official releases are signed with community certificates or unsigned, occasionally triggering Windows SmartScreen warnings on new builds.
- Telemetry:
  - Zero analytics SDKs, zero commercial tracking, and zero advertising. 100% open-source codebase auditable on GitHub.
- Ads & Bundled Offers:
  - None. Clean distribution, completely free from bundleware.
- Update Mechanism:
  - Built-in update checker in desktop settings checking GitHub Releases API; links to installer downloads.
- Login & Cookie Handling:
  - Extension captures current session cookies and User-Agent headers and passes them to the desktop engine via the local HTTP API payload for authorized downloads.
- Security Policy:
  - Incorporates API key authentication between the browser extension and `localhost:15151` to prevent malicious third-party websites from executing cross-origin requests to trigger local downloads.
  Source: https://github.com/amir1376/ab-download-manager/issues/ (Accessed: 2026-11-03)

## 6. Error Handling
- Messages Shown:
  - Clear error states in the download card: "Connection refused", "HTTP 403 Forbidden", "Checksum mismatch", "Storage full".
- Retry and Resume:
  - Robust resumption for standard HTTP/HTTPS file downloads supporting byte-range requests. HLS stream recovery is less mature.
- Diagnostics & Log Export:
  - In-app log viewer and exportable diagnostics bundle in Settings -> Logs.
- Bug Reporting:
  - Active GitHub Issues tracker (`amir1376/ab-download-manager/issues`). Responsive maintainer and community triage.
- Resilience to Site Changes:
  - Because it does not maintain site-specific scrapers (like yt-dlp), changes in YouTube's internal API do not break its core file-download engine; conversely, it simply cannot extract complex streaming sites without external tools.

## 7. Workflow and UX
- First Run:
  - Exceptionally sleek, modern desktop UI built with Compose Multiplatform. Beautiful dark and light themes, smooth animations, and clear onboarding instructions for installing the browser extension.
- Queue Management:
  - Full queue scheduling, concurrent download limiters, priority ordering (move up/down), pause/resume all.
- Notifications:
  - Native OS notifications on completion with sound effects.
- Post-Download Actions:
  - "Open File", "Open Folder", and customizable file categorization by extension (Videos, Audio, Documents, Compressed).
- Settings:
  - Download path, connection threads (default 8, up to 32), speed limiters, proxy configuration, browser extension token.

## 8. Strengths, Weaknesses, and Recurring User Complaints
- Strengths:
  - Outstanding modern UI design: easily the most aesthetically pleasing open-source download manager available today.
  - Native Messaging wake-up: extension can launch the desktop app automatically when a download occurs.
  - Token-authenticated local loopback API (`localhost:15151`) provides secure browser integration.
  - Open source, Apache-2.0, cross-platform (Windows, Linux, macOS, Android), zero ads or telemetry.
- Weaknesses:
  - Inadequate video extractor engine: lacks yt-dlp integration, meaning it cannot reliably parse YouTube, TikTok, Instagram, or protected DASH streams.
  - No subtitle harvesting, audio extraction transcoding, or video trimming.
  - No Smart Address Refresh if a temporary CDN video URL expires mid-download.
- Recurring Complaints:
  - Inability to download YouTube videos or complex video streams (GitHub Issue #9, #855). Users frequently request yt-dlp integration.
    Source: https://github.com/amir1376/ab-download-manager/issues/855 (Accessed: 2026-11-03)
  - Occasional native messaging bridge connection drops between browser extension and desktop process.
    Source: https://github.com/amir1376/ab-download-manager/issues/ (Accessed: 2026-11-03)

## 9. Ideas Worth Borrowing and Things to Avoid
- Ideas Worth Borrowing:
  - Native Messaging host launcher: allows the browser extension to spawn the desktop client if it is closed, avoiding "desktop app is offline" dead ends.
  - High-tier modern Compose/Declarative UI aesthetics with responsive animations and polished theme tokens.
  - Structured API token authentication for loopback IPC between extension and desktop.
- Things to Avoid:
  - Leaving video extraction to basic direct-link sniffing; modern video downloaders require yt-dlp or dedicated stream parsing to handle adaptive DASH/HLS audio-video separation.
  - Leaving Windows SmartScreen signing gaps in automated release binaries.
