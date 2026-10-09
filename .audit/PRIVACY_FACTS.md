# Devizee Privacy Facts & Data Truth Table

This document provides a comprehensive audit of all network communication, data persistence, and privacy guarantees across Devizee Lite (Tauri v2 + Rust) and the Devizee Browser Companion Extension (MV3).

---

## 1. Outbound Network Connections Truth Table

| ID | Origin / Subsystem | Destination Host / URL | Protocol | Payload / Data Sent | User-Initiated? | Purpose & Justification |
| :--- | :--- | :--- | :--- | :--- | :---: | :--- |
| **N01** | Desktop Engine Updater | `https://api.github.com/repos/yt-dlp/yt-dlp/releases/latest` | HTTPS (Reqwest) | User-Agent string only (`Devizee-Download-Manager`), zero personal data | **Yes** | Checks whether a newer `yt-dlp` release is published on GitHub. Triggered via Settings -> Update Engine. |
| **N02** | Desktop Engine Updater | `https://github.com/yt-dlp/yt-dlp/releases/latest/download/yt-dlp.exe` and `SHA2-256SUMS` | HTTPS (Reqwest) | User-Agent string only | **Yes** | Downloads verified binary and published checksum for atomic replacement. |
| **N03** | Desktop Announcements Drawer | `https://raw.githubusercontent.com/Touseeef/Devizee_Lite-Universal-Video-Downloader-and-Multimedia-Companion/main/announcements.json` | HTTPS (Fetch) | Standard anonymous GET, no query parameters or cookies | **Automatic (4h cache) or Manual** | Retrieves release notes and community announcements. Cached in `localStorage` for 4 hours; refreshed manually via Refresh button. |
| **N04** | Desktop Video Engine | Target streaming domain (e.g. `youtube.com`, `tiktok.com`, `instagram.com`, `vimeo.com`) | HTTPS (`yt-dlp` child process) | Target media URL, optional cookies (if configured by user), query parameters | **Yes** | Extracts video metadata and streams multimedia chunks directly to local disk. |
| **N05** | Desktop UI Previews & Playlists | `https://i.ytimg.com/vi/{id}/hqdefault.jpg`, `mqdefault.jpg` (or host CDN) | HTTPS (Browser `<img>`) | Standard browser image request, reveals user IP to media CDN | **Yes** | Renders video thumbnail art inside dashboard cards, playlist trees, and search results. |
| **N06** | Desktop Inline Preview Player | `https://www.youtube-nocookie.com/embed/{id}` | HTTPS (`<iframe>`) | Target video ID; requests YouTube embed player | **Yes** | Allows inline video preview inside the dashboard prior to downloading. Uses privacy-enhanced domain (`youtube-nocookie.com`). |
| **N07** | Desktop Documentation Links | `https://github.com/yt-dlp/yt-dlp/blob/master/supportedsites.md` | HTTPS (OS Default Browser) | Standard browser navigation | **Yes** | User clicks "View Supported Sites" in `SupportedSitesModal`. |
| **N08** | Extension -> Desktop Bridge | `http://127.0.0.1:42421/status` | HTTP (Local Loopback Fetch) | None | **Automatic / User-Initiated** | Pre-flight check verifying whether Devizee Desktop is running before relaying downloads. Never leaves the local host. |
| **N09** | Extension -> Desktop Bridge | `http://127.0.0.1:42421/download`, `/batch-download` | HTTP (Local Loopback Fetch) | JSON payload with target URL(s) to download | **Yes** | Sends clicked or collected video links from browser to desktop download queue over local loopback. |

---

## 2. Third-Party Content & Embedded Media

### A. YouTube Embed Player (`youtube-nocookie.com`)
- **Location**: `src/components/downloads/VideoCard.tsx`
- **Behavior**: Renders an inline `<iframe>` pointing to `https://www.youtube-nocookie.com/embed/{id}`.
- **Privacy Impact**:
  - Contacts Google/YouTube servers when the user clicks the preview thumbnail.
  - While `youtube-nocookie.com` restricts standard marketing cookies until playback starts, Google still receives the user's IP address, User-Agent, and the requested video ID.
  - Preview is strictly user-initiated.

### B. Remote Video Thumbnails (`i.ytimg.com` and CDN domains)
- **Location**: `VideoCard.tsx`, `PlaylistExplorerModal.tsx`, `SearchModal.tsx`
- **Behavior**: Renders thumbnail URLs returned by `yt-dlp` via standard `<img>` tags.
- **Privacy Impact**:
  - The user's IP address is revealed to the host CDN when thumbnails are rendered.
  - Thumbnails are only requested for URLs explicitly entered, searched, or imported by the user.

---

## 3. Local Storage Inventory & Data Retention

| Storage Subsystem | Location / Mechanism | Stored Content | User Clearance Mechanism |
| :--- | :--- | :--- | :--- |
| **Desktop SQLite Database** | `%LOCALAPPDATA%\Devizee\downloads.db` | Download task history: IDs, source URLs, media titles, chosen formats, downloaded file paths, file sizes, completion statuses, timestamps, error codes. | **Full User Control**: Items can be removed individually ("Delete from History"), batch purged ("Clear Completed"), or deleted with files ("Delete File & History"). |
| **Desktop App Preferences** | Browser `localStorage` | Active UI theme, volume levels, equalizer filter settings, active navigation tab, announcement read IDs and last fetch timestamp, preferred audio output device. | Automatically updated as user changes settings; wiped if `%LOCALAPPDATA%\Devizee\EBWebView` is cleared. |
| **Bridge Security Token** | `%LOCALAPPDATA%\Devizee\bridge_token` | Cryptographically random 256-bit token generated via Windows `SystemFunction036` (RtlGenRandom) per installation. | Used exclusively for local bridge authentication; regenerated if deleted. |
| **Desktop Error Logs** | `%LOCALAPPDATA%\Devizee\logs\downloads.log` | Sanitized download error logs. URLs have all query parameters stripped; local file paths have `%USERPROFILE%` masked. | Rotated automatically at 5 MB with 3 historical backups. Can be cleared directly by deleting folder. |
| **Bundled / Updated Binaries** | `%LOCALAPPDATA%\Devizee\bin` | Downloaded `yt-dlp.exe` and sidecar binaries. | Managed by Desktop Engine updater. |
| **Browser Extension Local Storage** | `chrome.storage.local` | `devizee_settings` (domain blacklist, widget theme, pill visibility, download threshold), `batchCollectedLinks` (temporary array of URLs/titles captured during radar mode), `downloadHistory` (last 50 relayed downloads). | **Full User Control**: "Clear" button in Batch Collector, "Clear History" button in Popup, options reset. |

---

## 4. Telemetry, Tracking, and Data Exfiltration Audit

- **Zero Analytics SDKs**: Verified 0 analytics packages in `package.json`, `Cargo.toml`, and `manifest.json`. No Google Analytics, Mixpanel, Sentry, Segment, PostHog, or telemetry beacons.
- **Zero Remote Proxies**: Media data flows strictly between the user's machine and the target media host. Devizee operates no proxy servers, intermediate download relays, or cloud conversion APIs.
- **Zero Browsing History / Form Harvesting**: The extension requests no `history`, `webRequest`, or form inspection permissions. No URLs are stored or transmitted unless explicitly sent by the user or collected in Batch Radar mode.
- **Sanitized Logging**: Application logs contain no authorization tokens, session cookies, URL query strings, or unmasked user directory paths.

---

## 5. Accurate Public Privacy Statement

The original project documentation claimed *"Zero external network calls"*, which is technically inaccurate due to engine updates, GitHub announcements, and remote thumbnail previews.

### Recommended Public Statement:
> **"Devizee is an offline-first, telemetry-free media manager. Devizee does not track you, collect personal data, or communicate with any telemetry, analytics, or surveillance servers. All media downloads occur directly and privately between your device and the public media host. Outbound connections occur strictly when updating the download engine from GitHub, loading video previews and thumbnails you request, or retrieving project announcements."**

---

## 6. Small Privacy Setting Proposal (For ASK-USER)

To provide total network control for air-gapped or strictly private environments, the following optional user settings are proposed:
1. **Disable Automatic Announcement Checks**: Allow users to toggle off the 4-hour background fetch to `raw.githubusercontent.com`.
2. **Offline-Only Thumbnails / Previews**: Allow users to disable remote thumbnail loading (`i.ytimg.com`) and embed previews (`youtube-nocookie.com`), replacing them with local generic media placeholders.
