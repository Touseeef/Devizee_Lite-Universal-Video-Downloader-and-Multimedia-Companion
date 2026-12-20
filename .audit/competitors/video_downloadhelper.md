# Competitor Notes: Video DownloadHelper (with Companion App)

## 1. Snapshot
- Product: Video DownloadHelper (VDH) and VDHCoApp (Companion Application)
- Developer: Michel Gutierrez (Mig) / aclap-dev
- Platforms: Browser extension for Mozilla Firefox, Google Chrome, Microsoft Edge; Companion App for Windows, macOS, Linux
  Source: https://www.downloadhelper.net/ (Accessed: 2026-11-03)
  Source: https://github.com/aclap-dev/vdhcoapp (Accessed: 2026-11-03)
- Price / License: Freemium commercial software.
  - Free tier: Unrestricted basic progressive downloads, but enforces a prominent QR-code watermark on converted or merged DASH/HLS streams and limits operations to 1 conversion every 2 hours.
  - Premium license: Around $39 lifetime (or annual subscription); tied to email address (v10+ removed license keys). Removes watermarks and lifts conversion rate limits.
  Source: https://www.downloadhelper.net/purchase (Accessed: 2026-11-03)
  Source: https://www.tooltivity.com/video-downloadhelper-review/ (Accessed: 2026-11-03)
- Open or Closed Source: Hybrid model.
  - Browser extension: Closed source proprietary / obfuscated JavaScript.
  - VDHCoApp companion app: Open source under GPL-2.0 on GitHub (`aclap-dev/vdhcoapp`).
  Source: https://github.com/aclap-dev/vdhcoapp/blob/master/LICENSE (Accessed: 2026-11-03)
- Download Engine: Browser-level network stream interceptor combined with FFmpeg bundled inside the companion application for stream segment aggregation and format conversion.
- Latest Release Date: Extension v10.6 / v10.5 released in mid-2026; VDHCoApp v2.0.19 was archived in December 2025 as the v10 extension transitioned toward a self-contained in-browser architecture.
  Source: https://www.downloadhelper.net/ (Accessed: 2026-11-03)
  Source: https://github.com/aclap-dev/vdhcoapp/releases (Accessed: 2026-11-03)

## 2. Video Capture
- Ways to Start a Download:
  - Browser toolbar icon badge: Animates and displays numerical counter of detected video streams on the active tab.
  - Injected overlay panel: Optional on-page floating menu near detected video players.
  - Context menu: Right-click media elements or links to send to VDH.
  - Gallery / Multi-link capture: Grabs all media found across an image/video gallery page.
  Source: https://www.downloadhelper.net/welcome (Accessed: 2026-11-03)
- Site Support Claims:
  - Supports thousands of video hosting sites including Vimeo, Dailymotion, Facebook, Twitter/X, TikTok, Twitch, and adult sites.
  - Major Platform Discrepancy (YouTube):
    - Mozilla Firefox: Fully supports YouTube downloads.
    - Google Chrome / Edge Web Store: Strictly blocks YouTube downloads due to Google Web Store Developer Program Policies banning YouTube media scraping.
  Source: https://www.downloadhelper.net/faq (Accessed: 2026-11-03)
- DRM Stance:
  - Strict compliance with DRM barriers. Cannot decrypt Widevine, PlayReady, or FairPlay protected streams (e.g. Netflix, Disney+, Amazon Prime, Udemy encrypted video). Streams protected with AES-128 fail or generate unplayable output files.

## 3. Quality and Formats
- Resolution & Codecs:
  - Captures resolutions exposed by media playlists: 360p, 480p, 720p, 1080p, 1440p, 4K.
  - Containers: MP4, MKV, WebM, TS.
  - Codecs: H.264, VP9, AV1, AAC, MP3, Opus.
- Merging & Muxing:
  - Automatically merges separate adaptive audio and video streams (DASH/HLS) using FFmpeg via the companion application. Free version stamps an indelible visual QR code watermark during this muxing phase.
- Audio Extraction:
  - Supports direct extraction and conversion to MP3, M4A, or OGG.
- Subtitles:
  - Minimal / partial. Can capture standalone subtitle tracks if detected as independent HTTP network requests, but does not auto-embed or harvest multitrack closed captions like yt-dlp.
- Trimming:
  - Not supported in free version. Some post-download trimming actions exist in paid conversion profiles.
- Fallback Behavior:
  - Displays a download error or broken stream icon if individual HLS/DASH chunk requests return 403 or 404 errors.

## 4. Browser Extension
- Browsers Supported:
  - Mozilla Firefox, Google Chrome, Microsoft Edge, Opera.
- Detection Mechanism:
  - Intercepts browser HTTP/HTTPS network traffic via `webRequest` / `declarativeNetRequest` APIs, looking for media MIME types (`video/*`, `audio/*`), `.m3u8` playlists, and `.mpd` DASH manifests.
- Permissions Requested:
  - Extremely broad permissions: "Read and change all your data on all websites", "nativeMessaging", "downloads", "storage".
- Extension UI:
  - Dropdown toolbar menu listing all detected video streams on the tab, categorized by resolution, bitrate, container format, and estimated size.
- Link to Companion Application:
  - Communicates via Browser Native Messaging (`net.downloadhelper.coapp`). The extension sends command-line instructions, stream URLs, and target file paths to the local native binary.
- Behavior When Companion App Is Closed / Missing:
  - For standard progressive MP4 files, the extension downloads directly using the browser's download manager. For DASH/HLS streams requiring FFmpeg muxing, the extension prompts the user with an alert: "This operation requires the Companion Application."

## 5. Security and Privacy
- Code Signing:
  - VDHCoApp installers for Windows are digitally signed with developer certificates. Extension packages are vetted and signed by Mozilla AMO and Chrome Web Store.
- Telemetry:
  - Contacts developer endpoints (`*.downloadhelper.net`) for license validation, email activation, and update pings. Closed source extension code has drawn user scrutiny over obfuscation.
- Ads & Bundled Offers:
  - The free extension occasionally injects promotional notifications or banners encouraging users to buy a Premium license. No third-party malware or toolbars bundled in modern CoApp installers.
- Update Mechanism:
  - Extensions update automatically through browser extension stores. CoApp requires manual installer download when major protocol updates occur.
- Login & Cookie Handling:
  - Naturally inherits the active browser session and cookies when sniffing streams in the browser context, allowing it to capture content behind logins.

## 6. Error Handling
- Messages Shown:
  - "Companion App not installed", "Cannot download protected media", "Conversion failed", "Network connection lost while downloading chunk #45".
- Retry and Resume:
  - Fragmented streams (HLS/DASH) have basic segment retry mechanisms. If a stream times out completely or auth tokens expire, the entire download must usually be restarted from scratch.
- Diagnostics:
  - Settings page includes a "Diagnostics" tab that tests the Native Messaging bridge and displays FFmpeg version information.
- Bug Reporting:
  - Official Google Groups forum (`video-downloadhelper-5`) and GitHub repository issues for the CoApp.

## 7. Workflow and UX
- First Run:
  - After installing the browser extension, users attempting to download complex streams are redirected to a landing page instructing them to download and install the native CoApp installer.
- Queue Management:
  - Extension maintains an active transfers dropdown window displaying progress bars and download rates. No complex multi-queue scheduling or bandwith allocation.
- Notifications:
  - Native browser download notifications upon file completion.
- Post-Download Actions:
  - Directs files to standard browser download folder; optional conversion triggers post-mux.
- Settings:
  - Configurable sniffer file size threshold (e.g. ignore videos < 1 MB), blacklisted domains, default container formats, and audio extraction bitrates.

## 8. Strengths, Weaknesses, and Recurring User Complaints
- Strengths:
  - Pioneer browser extension with decades of track record.
  - Detects media streams from obscure, long-tail websites that dedicated scrapers do not support.
  - Seamless in-browser experience (no copy-pasting required; toolbar icon indicates media presence immediately).
- Weaknesses:
  - Severe free tier penalty: QR-code watermark burned into converted/muxed videos ruins downloads unless users pay $39.
  - Disjointed two-part architecture: requiring users to install an external native CoApp creates significant onboarding friction.
  - YouTube downloading completely disabled on Google Chrome and Edge web stores.
  - Obfuscated extension code and aggressive upselling.
- Recurring Complaints:
  - User outrage over the QR-code watermark on converted media.
    Source: https://www.reddit.com/r/firefox/comments/ (Accessed: 2026-11-03)
  - Confusion and failure regarding CoApp native messaging installation on Windows.
    Source: https://github.com/aclap-dev/vdhcoapp/issues (Accessed: 2026-11-03)
  - Broken downloads on streaming sites implementing dynamic token expiration.

## 9. Ideas Worth Borrowing and Things to Avoid
- Ideas Worth Borrowing:
  - In-browser toolbar badge counter indicating the number of sniffed media streams on the current web page.
  - Clean separation between basic progressive downloads and complex FFmpeg remuxing tasks.
- Things to Avoid:
  - Burning QR codes or watermarks into user media on the free tier.
  - Relying on the Chrome Web Store for full-featured video downloading without a decoupled desktop app (which leads to Chrome YouTube bans).
  - Obfuscating companion code or creating convoluted email-based activation barriers.
