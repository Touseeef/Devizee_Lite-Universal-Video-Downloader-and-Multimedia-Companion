# Competitor Notes: Parabolic

## 1. Snapshot
- Product: Parabolic (formerly Tube Converter)
- Developer: NickvisionApps (Nicholas Logozzo and community contributors)
- Platforms: Linux (GNOME / Flatpak), Windows (WinUI 3 / Windows App SDK), macOS (as of 2026.4.0)
  Source: https://github.com/NickvisionApps/Parabolic (Accessed: 2026-11-03)
- Price / License: 100% Free and Open Source under GPL-3.0 License.
  Source: https://github.com/NickvisionApps/Parabolic/blob/main/LICENSE (Accessed: 2026-11-03)
- Open or Closed Source: Open Source (C# / .NET 8 / NativeAOT).
- Download Engine: yt-dlp and FFmpeg (bundles or references official upstream builds).
  Source: https://github.com/NickvisionApps/Parabolic (Accessed: 2026-11-03)
- Latest Release Date: Version 2026.5.0 released May 24, 2026 (calendar versioning scheme).
  Source: https://github.com/NickvisionApps/Parabolic/releases (Accessed: 2026-11-03)

## 2. Video Capture
- Ways to Start a Download:
  - Direct URL paste: Main header bar "+ Add Download" button opens format configuration dialog.
  - Companion Browser Extension: Available for Firefox and Chromium browsers; supports keyboard shortcut (`Alt + P`) or right-click context menu ("Open link in Parabolic").
  - Custom URI scheme: `parabolic://` handles relayed URLs from browser extensions or terminal scripts.
  - Playlist and Channel Explorer: Ingests playlist links, parses individual items into a checklist, and allows selective item queuing.
  Source: https://github.com/NickvisionApps/Parabolic (Accessed: 2026-11-03)
- Site Support Claims:
  - Leverages yt-dlp's full extractor ecosystem (over 1,000 supported sites including YouTube, Vimeo, TikTok, Bilibili, Instagram, Twitter/X, SoundCloud, Twitch).
- DRM Stance:
  - Strict adherence to yt-dlp principles. Encrypted DRM streams (Widevine, PlayReady) are not decrypted. Does not attempt circumvention of commercial streaming paywalls.

## 3. Quality and Formats
- Resolution & Codecs:
  - Resolutions: Best available up to 4K, 8K, 60fps, HDR.
  - Container formats: MP4, MKV, WebM (video); MP3, M4A, OPUS, FLAC, WAV (audio).
  - Codec preference: Configurable options for H.264/AVC, VP9, or AV1.
- Merging & Muxing:
  - Handles adaptive audio and video streams automatically via FFmpeg post-processing.
- Audio Extraction:
  - Full support for stripping audio and converting to chosen container formats.
- Subtitles:
  - Harvester allows downloading standalone subtitle files (.srt, .vtt) or embedding them directly into MKV/MP4 files.
- Trimming:
  - Native Time-Frame Clipping: Users can specify exact start and end timestamps (hh:mm:ss) to download specific video segments. As of version 2026.5.0, segment cutting is performed directly via FFmpeg for enhanced precision.
  Source: https://github.com/NickvisionApps/Parabolic/releases/tag/2026.5.0 (Accessed: 2026-11-03)
- Fallback Behavior:
  - If a specific stream quality is absent, it falls back to the best available resolution below the threshold.

## 4. Browser Extension
- Browsers Supported:
  - Mozilla Firefox (listed on Mozilla Add-ons) and Chromium-based browsers (Chrome, Edge, Brave via developer mode unpacked extension).
  Source: https://addons.mozilla.org/en-US/firefox/addon/parabolic-by-nickvision/ (Accessed: 2026-11-03)
- Detection Mechanism:
  - Extension does not run continuous packet sniffing. Instead, it reads the active tab URL or link context menu target and relays it on demand.
- Permissions Requested:
  - Minimal permissions: `activeTab`, `contextMenus`, `nativeMessaging`.
- Extension UI:
  - Simple browser action popup that shows the current tab title/URL with a "Send to Parabolic" button and status feedback.
- Link to Desktop App:
  - Native Messaging host manifest (`org.nickvision.parabolic`) and `parabolic://` custom protocol handler.
- Behavior When Desktop App Is Closed:
  - Invoking the extension launches Parabolic automatically via the operating system's registered protocol / native messaging handler.

## 5. Security and Privacy
- Code Signing:
  - Windows releases are signed with community / open-source developer certificates; Linux Flatpaks are built and verified via Flathub infrastructure.
- Telemetry:
  - Zero analytics, zero tracking, zero advertising. All network communication is restricted to yt-dlp media extraction and GitHub release checks.
- Ads & Bundled Offers:
  - None. Clean open-source distribution.
- Keyring / Password Management:
  - Implements a dedicated Keyring subsystem that integrates with native OS credential managers: Windows Credential Manager on Windows, and GNOME Keyring / KWallet on Linux. Stores authentication passwords and cookies securely on the local device.
  Source: https://github.com/NickvisionApps/Parabolic (Accessed: 2026-11-03)
- Cookie Handling:
  - Supports importing cookies directly from installed browsers (Chrome, Firefox, Edge, Brave) to authenticate private or age-restricted media.

## 6. Error Handling
- Messages Shown:
  - Granular error dialogs displaying raw yt-dlp error outputs (e.g. "HTTP Error 403: Forbidden", "Sign in to confirm you're not a bot", "Video unavailable").
- Retry and Resume:
  - Failed tasks display a dedicated retry button. Re-runs yt-dlp resuming partially downloaded temporary `.part` files.
- Diagnostics & Log Export:
  - Every download card includes a "View Log" button displaying the complete CLI stdout/stderr log stream with a 1-click "Copy to Clipboard" button.
- Bug Reporting:
  - Direct link to GitHub Issues (`NickvisionApps/Parabolic/issues`). Issue templates require pasting the diagnostics log.
- Resilience to Site Changes:
  - Inherits yt-dlp's update cycle. The desktop app includes an integrated updater to pull fresh yt-dlp binaries independently of main application updates.

## 7. Workflow and UX
- First Run:
  - Adheres strictly to GNOME Human Interface Guidelines (HIG) and Windows 11 Fluent design principles. Exceptionally clean, modern layout with system dark/light mode following.
- Queue Management:
  - Clear separation between Active, Queued, and Completed downloads. Users can limit max concurrent downloads, pause/resume tasks, or clear history.
- Notifications:
  - Native Windows Action Center / GNOME desktop notifications with action buttons to open the downloaded file or enclosing folder.
- Post-Download Actions:
  - Open file in default media player, reveal in file manager, or remove from history.
- Settings:
  - Default download folder, subtitle languages, speed limits, proxy configuration, yt-dlp update channel, and credential manager.

## 8. Strengths, Weaknesses, and Recurring User Complaints
- Strengths:
  - Native OS Keyring integration: securely stores video site credentials in Windows Credential Manager rather than plaintext files.
  - Precise time-frame clipping using FFmpeg.
  - Transparent error diagnostics: 1-click access to complete yt-dlp process logs.
  - Pure open source (GPL-3.0), modern Fluent / Libadwaita interface, zero telemetry.
  - Native messaging extension launches desktop app automatically.
- Weaknesses:
  - Extension is barebones: lacks in-page floating pill overlays, media sniffing, or batch radar collectors.
  - Requires manual Chromium extension installation (unpacked developer mode) due to Chrome Web Store listing hurdles.
  - Windows App SDK / WinUI 3 build can have occasional startup latency compared to lightweight C/Rust binaries.
- Recurring Complaints:
  - Chromium browser extension setup requires manual developer mode unpacking on Windows.
    Source: https://github.com/NickvisionApps/Parabolic/issues (Accessed: 2026-11-03)
  - Occasional FFmpeg trimming inaccuracies on videos without frequent keyframes.
    Source: https://github.com/NickvisionApps/Parabolic/issues (Accessed: 2026-11-03)

## 9. Ideas Worth Borrowing and Things to Avoid
- Ideas Worth Borrowing:
  - Integrated Keyring: using Windows Credential Manager to protect user passwords and cookie sessions.
  - Per-item "View Log" drawer: exposing sanitized yt-dlp CLI logs directly inside the card UI for instant self-service troubleshooting.
  - Precise time-segment clipping leveraging FFmpeg.
- Things to Avoid:
  - Requiring users to install unpacked browser extensions manually in developer mode.
  - Limiting browser integration to basic URL forwarding without live DOM stream detection.
