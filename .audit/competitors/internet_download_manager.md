# Competitor Notes: Internet Download Manager (Video Capture Side Only)

## 1. Snapshot
- Product: Internet Download Manager (IDM) - Video Download Panel and Stream Capture Subsystem
- Developer: Tonec Inc.
- Platforms: Windows only (Windows 7, 8, 10, 11, 32-bit and 64-bit)
  Source: https://www.internetdownloadmanager.com/ (Accessed: 2026-11-03)
- Price / License: Commercial proprietary. 30-day free trial; 1-year license ($11.95 for 1 PC); Lifetime license ($24.95 for 1 PC with 3 years of free updates).
  Source: https://www.internetdownloadmanager.com/buy_idm.html (Accessed: 2026-11-03)
- Open or Closed Source: Closed source proprietary (C/C++ Win32).
- Download Engine: Proprietary multi-segmented dynamic chunking HTTP/HTTPS/FTP engine with custom Transport Stream (TS) and DASH/HLS stream muxer. Does not use yt-dlp. Bundles proprietary conversion and muxing DLLs.
  Source: https://www.internetdownloadmanager.com/support/news.html (Accessed: 2026-11-03)
- Latest Release Date: Version 6.43 Build 16 released October 23, 2026 (actively maintained with frequent rapid builds).
  Source: https://www.internetdownloadmanager.com/support/news.html (Accessed: 2026-11-03)

## 2. Video Capture
- Ways to Start a Download:
  - Video Download Panel: Floating overlay button injected directly into the browser DOM above active HTML5 video players.
  - Clipboard monitoring: Automatically prompts to download video files when a direct media URL is copied.
  - Browser right-click context menu: "Download with IDM" or "Download all links with IDM".
  - Manual URL paste: "Add URL" button in main interface.
  - Batch / Site Grabber: Downloads lists of URLs, whole web pages, or recursively explores domains for media extensions.
  Source: https://www.internetdownloadmanager.com/support/idm_panel_general.html (Accessed: 2026-11-03)
- Site Support Claims:
  - Protocol-agnostic stream sniffing rather than site-specific extractors. Detects video streams across any site serving HTTP/HTTPS progressive media, TS segments, or M3U8/DASH manifests (including YouTube, Vimeo, Facebook, TikTok, Twitter/X, Dailymotion, and news portals).
  Source: https://www.internetdownloadmanager.com/faq/ (Accessed: 2026-11-03)
- DRM Stance:
  - Strict compliance with legal and technical DRM boundaries. IDM intentionally does not decrypt Widevine, PlayReady, or FairPlay protected streams. When encountering protected subscription media (e.g. Netflix, Disney+, Prime Video, Spotify), it displays an error or warning stating: "IDM cannot download this protected stream for legal reasons."
  Source: https://www.internetdownloadmanager.com/support/protected_content.html (Accessed: 2026-11-03)

## 3. Quality and Formats
- Resolution & Codecs:
  - Sniffs all active video stream qualities transmitted over the wire (360p, 480p, 720p, 1080p, 1440p, 4K, 8K).
  - Containers supported: MP4, WebM, MKV, FLV, TS, M4V, AVI.
  - Codecs: H.264, VP9, AV1, HEVC.
- Merging & Muxing:
  - For adaptive streaming (where video and audio are transmitted as separate streams, e.g. high-resolution YouTube), IDM downloads both the video stream and the matching audio stream, then invokes its internal converter/muxer to assemble a synchronized MP4 or MKV file.
  Source: https://www.internetdownloadmanager.com/support/news.html (Accessed: 2026-11-03)
- Audio Extraction:
  - Can download standalone audio streams detected in the panel (e.g. M4A, WebM audio, MP3). Does not offer integrated transcode-to-MP3 options natively during download without secondary conversion.
- Subtitles:
  - Weak / limited. Does not automatically fetch closed-caption tracks (.vtt, .srt) or auto-embed them during video panel downloads unless the subtitle track is explicitly transmitted as a separate downloadable asset.
- Trimming:
  - None. Downloads full streams only; lacks visual clipping or time-range offset selection.
- Fallback Behavior:
  - If a specific stream quality breaks during download, IDM halts and reports a 403 Forbidden or connection timeout, requiring URL refresh.

## 4. Browser Extension
- Browsers Supported:
  - Chrome, Microsoft Edge, Mozilla Firefox, Opera, Brave, Vivaldi, and other Chromium or Gecko forks via the "IDM Integration Module".
  Source: https://www.internetdownloadmanager.com/support/faq.html (Accessed: 2026-11-03)
- Detection Mechanism:
  - Uses browser WebRequest / declarativeNetRequest APIs combined with DOM inspection to sniff incoming network mime-types (e.g., `video/mp4`, `video/webm`, `application/vnd.apple.mpegurl`, `.ts` fragments).
- Permissions Requested:
  - Broad permissions: "Read and change all your data on the websites you visit", "Access your tabs and browsing activity", "Native messaging".
  Source: https://www.internetdownloadmanager.com/support/firefox_integration.html (Accessed: 2026-11-03)
- Extension UI:
  - Injected floating panel ("Download this video") anchored near the top-right corner of the web video player. Clicking the panel drops down a menu showing available resolutions, file sizes, and audio tracks.
- Link to Desktop App:
  - Native Messaging Protocol. The browser extension sends JSON payloads via `IDMMsgHost.exe` to the local Win32 `IDMan.exe` process.
- Behavior When Desktop App Is Closed:
  - The extension fails to trigger downloads or attempts to launch `IDMan.exe` via Windows Native Messaging. If the desktop binary cannot start, the download panel fails to appear or displays an error indicating that IDM is not running.
  Source: https://www.internetdownloadmanager.com/support/idm_panel_troubleshooting.html (Accessed: 2026-11-03)

## 5. Security and Privacy
- Code Signing:
  - Executables (`IDMan.exe`, `idmmgr.exe`, `IDMMsgHost.exe`) and installer packages are signed with Tonec Inc. Authenticode digital certificates.
- Telemetry:
  - License validation and periodic update check requests contact Tonec activation servers (`*.internetdownloadmanager.com`). Does not run commercial ad analytics SDKs (no Google Analytics or third-party trackers).
- Ads & Bundled Offers:
  - Clean installer. No third-party bundled software, adware, toolbars, or PUPs.
- Update Mechanism:
  - In-app update notifications with silent delta downloads or full binary updater prompt. Updates require closing browsers and restarting IDM to replace in-use DLLs.
- Login & Cookie Handling:
  - Passes current browser cookies and session headers directly through Native Messaging to IDMan.exe, enabling download of private or authenticated videos without requiring credentials in the desktop app.
- Known Vulnerabilities:
  - High popularity makes IDM a primary target for malicious cracks, keygens, and fake installer sites. Official distribution channels have remained secure.

## 6. Error Handling
- Messages Shown:
  - "Cannot download this video: The video stream is protected", "HTTP 403 Forbidden", "An error occurred while assembling the video and audio tracks".
  Source: https://www.internetdownloadmanager.com/support/news.html (Accessed: 2026-11-03)
- Retry and Resume:
  - Exceptional resume capability for standard segmented HTTP streams. If a dynamic CDN URL expires mid-download (common on YouTube), IDM displays an "Address Refresh" dialog: it opens the original web page in a small browser window, sniffs the new URL token, and resumes the download from the exact byte offset without restarting.
  Source: https://www.internetdownloadmanager.com/support/refresh_url.html (Accessed: 2026-11-03)
- Diagnostics & Log Export:
  - Detailed connection logs in download properties (HTTP status codes, socket handshakes, range requests).
- Bug Reporting:
  - Web form on tonec.com / internetdownloadmanager.com. No public GitHub issue tracker.
- Resilience to Site Changes:
  - Because it relies on network stream interception rather than DOM scraping, minor frontend site redesigns do not break it. However, YouTube obfuscated signature changes and throttling algorithms require frequent updates from Tonec (often several builds per month).

## 7. Workflow and UX
- First Run:
  - Traditional Win32 design (virtually unchanged since Windows XP/7). Automatically prompts user to enable browser integration extensions.
- Queue Management:
  - Industry-leading queue scheduling: synchronized queues, rate limiting per queue, scheduled start/stop times, auto-shutdown.
- Notifications:
  - Win32 popup dialogs and sound alerts upon download completion.
- Post-Download Actions:
  - "Open", "Open With", "Open Folder", automatic virus scan execution via configured local antivirus.
- Settings:
  - Deep customization: file type sniffer extensions, proxy/VPN support, connection speed profile, custom HTTP headers, download panel blacklist by domain.

## 8. Strengths, Weaknesses, and Recurring User Complaints
- Strengths:
  - Unmatched raw download throughput via dynamic multi-segment HTTP chunking (up to 32 connections per file).
  - Universal stream sniffer captures video from virtually any obscure website without dedicated extractors.
  - "Refresh Expired Download Address" saves partial downloads when streaming CDN tokens expire.
  - Seamless browser integration: automatically passes cookies and session headers via Native Messaging.
- Weaknesses:
  - Highly dated, utilitarian Win32 user interface with no dark mode or modern responsive design tokens.
  - Windows only (zero macOS or Linux support).
  - Closed source, commercial paid license with 30-day trial limitation.
  - No subtitle harvesting, no visual trimming, no SponsorBlock or metadata tagging.
  - Audio/video muxing errors occasionally result in separated audio and video tracks or out-of-sync audio on TS streams.
- Recurring Complaints:
  - Video download panel intermittently disappearing or failing to inject on specific video players.
    Source: https://www.reddit.com/r/software/comments/ (Accessed: 2026-11-03)
  - Desynchronization and muxing crashes on complex adaptive transport streams (.ts to .mp4).
    Source: https://www.internetdownloadmanager.com/support/news.html (Accessed: 2026-11-03)
  - Intrusive popups reminding users that their trial has expired or license is invalid.

## 9. Ideas Worth Borrowing and Things to Avoid
- Ideas Worth Borrowing:
  - Automatic session cookie and header transfer from browser extension to desktop engine to bypass login gates seamlessly.
  - Streamlined "Refresh Expired URL" recovery mechanism when temporary video CDN tokens expire mid-stream.
  - Floating download panel injected on active HTML5 video elements for instant 1-click capture.
- Things to Avoid:
  - Rigid, dated 1990s Win32 dialog user experience.
  - Intrusive modal popups on trial expiration.
  - Requesting broad extension permissions without explicit contextual justification.
