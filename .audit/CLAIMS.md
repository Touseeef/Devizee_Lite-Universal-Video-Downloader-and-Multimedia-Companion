# Devizee Claims Verification Matrix

This matrix verifies every technical claim in `PROJECT_REPORT_V3.md` against actual code implementations.

| Claim | Status | Evidence (File:Line, Output, Details) |
| :--- | :---: | :--- |
| **"Zero external network calls"** | **WRONG** | `engine.rs:244` queries `api.github.com`, `engine.rs:299` downloads yt-dlp binary, `announcements.ts:22` fetches `raw.githubusercontent.com`. Remote video thumbnails query `i.ytimg.com`, and iframe previews stream from `youtube-nocookie.com`. True privacy statement should be *"Zero telemetry, zero user tracking, zero data exfiltration"* rather than zero external calls. |
| **"Zero telemetry SDKs, zero tracking"** | **VERIFIED** | Codebase contains 0 analytics packages (no Google Analytics, Sentry, Mixpanel, Segment, PostHog, or telemetry beacons). Confirmed across `package.json`, `Cargo.toml`, and extension. |
| **"Massive Platform Coverage (1,000+ streaming sites)"** | **VERIFIED** | Handled natively by yt-dlp engine extraction layer (`SupportedSitesModal.tsx:84` links to yt-dlp's 1000+ supported sites database). |
| **"Local loopback HTTP on 127.0.0.1:45454"** | **WRONG** | The code binds port **42421** (`src-tauri/src/bridge.rs:40`, `lib.rs:1385`, extension `background.js:10`). Port 45454 was an outdated conceptual port in the report text. |
| **"Universal NLE Compatibility (H.264 + AAC MP4)"** | **VERIFIED** | `download.rs:548`: `Merger:-c:a aac -b:a 192k -movflags +faststart` ensures MP4 output encodes audio to 192 kbps AAC and places the `moov` atom at the beginning. |
| **"Exact yt-dlp format string & -S flags"** | **VERIFIED** | `metadata.rs:188`: `bestvideo[height<=1080][ext=mp4]+bestaudio[ext=m4a]/...` and `download.rs:710`: `-S vcodec:h264,acodec:m4a,ext:mp4:m4a`. |
| **"Faststart atom optimization (-movflags +faststart)"** | **VERIFIED** | Included in both MP4 and generic merge postprocessor arguments in `download.rs:548, 550`. |
| **"Interactive Crosshair Sniffer (Alt+Shift+S)"** | **VERIFIED** | `devizee-extension/background.js:161-169`, `manifest.json:28-36`, `content.js:180-320`. |
| **"Batch Link Collector with Radar Mode & Drawer"** | **VERIFIED** | `devizee-extension/content.js:330-650`, `content.css:120-250`. Includes drawer, title extraction, and bulk relay. |
| **"Zero-lag draggable UI with Pointer Capture & Opera protection"** | **VERIFIED** | `devizee-extension/content.js:82-140` applies `setPointerCapture`, `-webkit-app-region: no-drag`, and `top: 36px` boundary protection. |
| **"State persistence in localStorage (devizee_pill_pos, devizee_batch_pos)"** | **VERIFIED** | `devizee-extension/content.js:98` and `410` persist coordinates to `chrome.storage.local`. |
| **"Browser Fullscreen Auto-Hide"** | **VERIFIED** | `devizee-extension/content.js:150-170` listens to `fullscreenchange` and sets `display: none !important`. |
| **"Smart Desktop Pre-Flight (10 MB rule & browser fallback)"** | **VERIFIED** | `devizee-extension/background.js:38, 290-340`: checks `minFileSizeMB: 10`, queries `/status`, allows native browser download if offline. |
| **"Developer Announcements Drawer with 4-hour cache"** | **VERIFIED** | `src/lib/announcements.ts:24, 75`: `CACHE_TTL_MS = 4 * 60 * 60 * 1000`. Unread badges, read tracking in `localStorage`. |
| **"Equalizer Crash Prevention & orphan node cleanup"** | **VERIFIED** | `src/lib/audioContext.ts:16-40`: iterates `allActiveFilterChains`, catches disconnected nodes, and safely purges them. |
| **"Downloads Tab Contextual Toolbar (All vs Selected)"** | **VERIFIED** | `src/components/downloads/DownloadsTab.tsx:174-270`: shows Pause/Resume/Cancel All when 0 selected; Pause/Resume/Cancel/Remove/Delete Selected when >0 selected. |
| **"Win32 Job Object Process Isolation"** | **VERIFIED** | `src-tauri/src/download.rs:820-850`, `src-tauri/src/metadata.rs:50-80`: `JOB_OBJECT_LIMIT_KILL_ON_JOB_CLOSE` configured via `windows-sys`. |
| **"Token Handshake on Loopback Bridge"** | **PARTIAL** | Backend `bridge.rs:52-65` creates and stores `bridge_token` in `%LOCALAPPDATA%\Devizee\bridge_token`. However, the extension validates via Origin headers (`chrome-extension://`) because pure web extensions cannot access Windows local app data files without native host messaging. |
| **"16x - 32x Multi-Segment Chunk Acceleration (Lite vs Pro Table)"** | **NOT IMPLEMENTED** | Listed in Pro Roadmap section of report. Lite currently uses yt-dlp single-process / multi-fragment relay (`--concurrent-fragments 4`). |
| **"4 Handcrafted Themes (Signature, OLED, Frost, Daylight)"** | **VERIFIED** | `src/hooks/useThemeManager.ts`, `src/index.css`: defined via CSS tokens with default `signature`. |
| **"Range Trimmer (--download-sections)"** | **VERIFIED** | `src/components/downloads/VideoCard.tsx`, passed to `download.rs:757`: `--download-sections`. |
| **"Offline Media Player with Waveform & Device Routing"** | **VERIFIED** | `src/components/media/MultimediaTab.tsx`, `WaveformVisualizer.tsx`, `AudioOutputDropdown.tsx`. |
