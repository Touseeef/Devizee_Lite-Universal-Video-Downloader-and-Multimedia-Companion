# Competitor Research Report: Desktop Video Downloaders and Browser Capture Extensions

## 1. Executive Summary
This report analyzes eight key desktop video downloaders and browser capture tools competing with Devizee Lite across Windows and cross-platform environments as of 2026-11-03: 4K Video Downloader Plus, Internet Download Manager (IDM), AB Download Manager, Video DownloadHelper, Parabolic, Open Video Downloader, Stacher, and JDownloader 2. All evaluated products remain actively maintained with releases within the past twelve months. The competitive landscape splits sharply into network-level stream sniffers that bypass format changes but struggle with stream assembly, and CLI-wrapper clients that offer robust format parsing but neglect browser integration. Devizee Lite occupies a distinct position by pairing a modern Tauri/Rust desktop engine with an active browser companion extension, local-first privacy, and an integrated offline media player. However, Devizee lags behind commercial leaders in multi-connection chunk acceleration and requires manual URL refresh when temporary streaming tokens expire. Security across the market remains fragile, highlighted by supply-chain compromises, bundled installer adware, and overly permissive loopback origin checks. Hardening bridge authentication, adopting wake-up URI protocols, and strictly avoiding telemetry and bundleware provides Devizee Lite with a compelling path forward.

---

## 2. Competitor Profiles

### 4K Video Downloader Plus
4K Video Downloader Plus, developed by OpenMedia LLC, is a commercial, closed-source freemium video downloader for Windows, macOS, Linux, and Android. It represents the modern evolution of the classic 4K Video Downloader, refreshed with Qt framework updates and calendar-aligned versioning (latest release version 26.3.5 in September 2026). The software runs on a proprietary parsing and extraction engine rather than yt-dlp, bundling FFmpeg for media muxing and container operations. Its pricing model utilizes a restrictive free Starter tier alongside paid tiers: annual Lite subscriptions ($15/year) and permanent lifetime licenses ranging from $25 (Personal) to $45-$65 (Pro).

The product supports major social platforms including YouTube, Vimeo, TikTok, Bilibili, Facebook, Instagram, and Twitch. It enforces a strict non-circumvention DRM policy, refusing to download protected content from subscription providers like Netflix or Amazon Prime. Downloads can be initiated via clipboard monitoring, manual pasting, batch CSV/XLS list imports, or through its defining architectural feature: an integrated in-app Chromium browser. OpenMedia completely abandoned traditional browser extensions, routing users through this embedded browser where they can authenticate into Google or social accounts to capture private, age-restricted, or member-only videos.

For output quality, 4K Video Downloader Plus supports resolutions from 360p up to 8K at 60fps and HDR across MP4 and MKV containers, supporting H.264, VP9, and AV1. Separate audio and video streams are automatically merged. Audio can be extracted to MP3, M4A, or OGG. Subtitles can be downloaded as external SRT files or embedded directly. When a selected resolution is absent, it automatically downgrades to the nearest available resolution tier (exact algorithmic thresholds are Unverified). It includes an internal media playback window for completed items, but lacks interactive video trimming or segment clipping before downloading.

Security and privacy are mixed. Installers are signed with OpenMedia Authenticode certificates. However, the free tier displays persistent in-app banner promotions for commercial licenses and sibling products, and the application transmits license verification and product telemetry to OpenMedia endpoints. Session cookies are stored locally within the application data directory. Recurring user complaints focus heavily on "Can't parse link" hanging states whenever YouTube updates its internal decryption algorithms, requiring users to wait for vendor hotfixes. Long-time users also voiced substantial frustration over license migration terms during the transition to the Plus product line.

### Internet Download Manager (Video Capture Subsystem)
Internet Download Manager (IDM), developed by Tonec Inc., is a proprietary Windows-only commercial download manager operating since the Windows XP era. While renowned as a general file accelerator, its video capture subsystem remains one of the most widely deployed media grabbers worldwide. It operates on an aggressive commercial release cycle, with Version 6.43 Build 16 released on October 23, 2026. IDM is closed source, built in pure Win32 C/C++, and sold on a 30-day trial model followed by annual licenses ($11.95/year) or lifetime licenses ($24.95 for 1 PC).

IDM's video capture operates entirely on network stream interception rather than web scraping or yt-dlp. Its companion browser extension, the IDM Integration Module (supporting Chrome, Firefox, Edge, Opera, and forks), inspects incoming HTTP/HTTPS network traffic via declarative and web request APIs. When it detects video MIME types, transport stream segments (.ts), or M3U8/DASH manifests, it injects a floating "Download this video" panel directly above the web video player. Clicking this panel displays an immediate list of sniffed resolutions and streams. Because it captures streams at the transport layer, IDM works universally across almost any website without requiring dedicated site extractors. However, IDM adheres strictly to digital rights management limits: it detects Widevine and PlayReady encrypted streams and explicitly halts, displaying a legal disclaimer stating it cannot download protected streams.

For adaptive video (where audio and video stream separately), IDM downloads both components simultaneously and invokes internal converter DLLs to assemble an MP4 or MKV file. It supports up to 8K resolutions and codecs including AVC, VP9, and AV1. Standalone audio streams can be downloaded, but it lacks on-the-fly MP3 transcoding. Subtitle harvesting is virtually nonexistent, and it lacks video clipping or trimming.

IDM connects to the desktop application via browser Native Messaging through `IDMMsgHost.exe`. This bridge automatically transfers session cookies and request headers, enabling seamless capture behind logins. A major operational capability is its "Refresh Expired Download Address" feature: when a streaming video token expires mid-download, IDM does not silently recapture it in the background; rather, it prompts the user, launches the default browser directly to the original web page, waits for the user to click the download link again, intercepts the refreshed request via its browser extension, and resumes the existing partial byte-range segments. IDM's user interface remains locked in a dated late-1990s Win32 aesthetic with no native dark mode. Recurring user complaints cite audio/video desynchronization when muxing transport streams, floating panels intermittently disappearing after browser updates, and intrusive trial expiration popups.

### AB Download Manager
AB Download Manager is an open-source, cross-platform download manager developed in Kotlin and Compose Multiplatform by AmirHossein Abdolmotallebi (`amir1376`). Distributed under the Apache-2.0 license, it targets Windows, Linux, macOS, and Android. It positions itself as a modern, privacy-first alternative to IDM. The project maintains active development, with stable release v1.10.2 released on August 22, 2026, and newer release tag v1.11.2 published on November 1, 2026. The desktop interface provides an exceptional modern aesthetic with smooth animations, system dark/light mode integration, and zero advertisements or tracking.

Video capture in AB Download Manager relies on its official browser extension for Chrome, Firefox, Edge, and Opera. The extension monitors web navigation and media downloads, providing context menu items and injecting a floating download button over detected HTML5 media elements. However, its video extraction engine is its most severe architectural limitation: it relies strictly on direct media links (such as static `.mp4` or `.m3u8` URLs) and completely lacks a yt-dlp or specialized media scraper pipeline. Furthermore, its official Chrome Web Store listing explicitly warns that downloading videos from YouTube is disabled due to Google store policies. It cannot decrypt DRM streams or assemble complex separated DASH adaptive tracks.

Quality and format options are entirely bounded by whatever raw stream URL is captured. It cannot transcode audio to MP3, harvest subtitles, trim clips, or parse multi-track audio. When a stream drops or an authentication token expires, the download simply fails with an HTTP error.

Communication between the browser extension and the desktop client utilizes a hybrid model. The extension sends task payloads to a local loopback REST API server on `localhost:15151`, authenticated via an API security token configured in settings. Crucially, the extension also registers a browser Native Messaging Host (`ab-download-manager-host`), allowing the browser extension to wake up or launch the desktop application if it is currently closed. Security and privacy are outstanding: the application contains zero telemetry SDKs, no bundleware, and full open-source audibility on GitHub. The most pervasive user complaint on its GitHub issue tracker (Issues #9 and #855) is its inability to parse YouTube links or modern adaptive streaming sites, with the community persistently requesting yt-dlp integration.

### Video DownloadHelper (with Companion App)
Video DownloadHelper (VDH), developed by Michel Gutierrez (aclap-dev / Mig), is a legacy browser-first media capture tool available for Mozilla Firefox, Google Chrome, and Microsoft Edge. It operates under a hybrid licensing model: the browser extension is closed-source freemium software, while its open-source companion application (VDHCoApp, licensed under GPL-2.0) handles desktop media processing. The software is actively maintained, with extension version 10.6 rolling out in mid-2026. In late 2025, the developer began transitioning VDH v10 toward a self-contained in-browser architecture, archiving the standalone VDHCoApp repository (v2.0.19) in December 2025, although local FFmpeg execution remains vital for advanced stream aggregation.

The commercial structure of Video DownloadHelper is widely criticized by users. The free extension allows unlimited progressive downloads of direct files, but whenever a download requires stream aggregation (DASH or HLS) or format conversion, the free version burns an indelible QR-code watermark onto the output video and throttles conversions to one every two hours. Removing the watermark requires a Premium license costing approximately $39 (lifetime or subscription), which in version 10 is verified via email activation rather than license keys.

VDH captures video by monitoring browser network traffic via WebRequest APIs, identifying media chunks, `.m3u8` playlists, and `.mpd` manifests. When streams are detected, an animated badge counter appears on the browser toolbar icon. Clicking the icon opens a dropdown listing available streams, bitrates, and estimated file sizes. However, a major platform split exists: while the Firefox version downloads from YouTube, the Chrome Web Store version strictly disables YouTube downloading to comply with Google Developer Policies. VDH does not decrypt commercial Widevine or PlayReady DRM streams.

Quality options reflect whatever streams the host page transmits (up to 4K). Muxing of separate audio and video tracks is executed by invoking FFmpeg through the companion application via browser Native Messaging (`net.downloadhelper.coapp`). Audio extraction to MP3 or M4A is supported, but subtitle harvesting is minimal. Privacy is compromised by aggressive upselling banners and obfuscated extension code that pings developer activation endpoints. Recurring complaints cite user outrage over the QR-code watermark, friction during companion app setup on Windows, and broken downloads on fast-expiring streaming CDNs.

### Parabolic
Parabolic (formerly Tube Converter) is a free, open-source media downloader developed by NickvisionApps (Nicholas Logozzo and community contributors). Licensed under GPL-3.0, it is built with C# and .NET 8 using NativeAOT compilation, providing a native GNOME/Gtk4/Libadwaita interface on Linux and a Windows App SDK / WinUI 3 interface on Windows. Parabolic adheres to a strict calendar versioning scheme, with Version 2026.5.0 released on May 24, 2026. It serves as a pure graphical frontend wrapping official upstream builds of `yt-dlp` and `FFmpeg`.

Video capture is executed through multiple workflows: manual URL input via a top header bar, playlist parsing with itemized selection checklists, an official Firefox browser extension (and an unpacked-only Chromium extension), and a registered custom URI scheme (`parabolic://`). The browser extension allows users to send active tabs directly to the desktop queue via a single click, right-click context menu, or keyboard shortcut (`Alt + P`). Because Parabolic directly wraps yt-dlp, it claims support for over 1,000 video platforms, including YouTube, Vimeo, TikTok, Bilibili, and Twitter/X. It strictly follows yt-dlp's non-circumvention DRM boundary, refusing to touch encrypted Widevine or PlayReady streams.

Quality control is comprehensive. Users can select resolutions up to 8K 60fps and HDR, choose preferred video codecs (AVC, VP9, AV1), and select containers (MP4, MKV, WebM). Adaptive streams are muxed automatically via FFmpeg. Audio extraction to MP3, M4A, OPUS, FLAC, and WAV is fully supported. Subtitles can be harvested as standalone `.srt` or `.vtt` files or embedded into MKV/MP4 containers. A defining capability is its integrated time-frame trimmer, allowing users to enter precise start and end timestamps; as of version 2026.5.0, segment cutting is performed natively via FFmpeg for frame accuracy.

Parabolic sets a high standard for security and privacy. It contains zero analytics, zero telemetry, and zero advertisements. To manage authenticated, private, or age-restricted content, Parabolic implements a native Keyring module that integrates directly with Windows Credential Manager on Windows (and GNOME Keyring on Linux), storing passwords and authentication tokens securely in operating system vaults rather than plaintext configuration files. It also supports importing browser cookie sessions. Error handling is transparent: every task card provides a "View Log" button exposing the full yt-dlp CLI process log with one-click clipboard copying. The primary user complaints relate to the Chromium browser extension requiring manual developer-mode installation, and occasional startup latency associated with the Windows App SDK runtime.

### Open Video Downloader
Open Video Downloader (repository: `jely2002/youtube-dl-gui`) is a free, open-source cross-platform desktop downloader created by Jelle Glebbeek (`jely2002`). Originally built on Electron, the application underwent a complete architectural rewrite for its v3 series, transitioning to Tauri (Rust) paired with a Vue 3 and TypeScript frontend. Distributed under the GPL-2.0 license, it supports Windows, macOS (Universal), and Linux. Version 3.2.1 was released in July 2026, marking continued active development. Like Devizee Lite, it uses Tauri and Rust to wrap `yt-dlp` and `FFmpeg`.

Video capture in Open Video Downloader is oriented entirely around the desktop workspace. Users can paste URLs into a top input bar, drag and drop links into the application window, import bulk URLs from plain `.txt` or `.csv` files, or enable an automatic clipboard watcher that intercepts copied media links. It provides robust playlist and channel parsing, allowing users to reverse playlist ordering or select specific index subsets. Because it is powered by yt-dlp, it supports over 1,000 video hosts. It does not circumvent commercial DRM encryption.

Quality and format handling are extensive. Users can download resolutions up to 8K across MP4, MKV, WebM, and AVI containers, with codec priorities for AVC, VP9, and AV1. Audio extraction supports MP3, M4A, AAC, and lossless FLAC. Subtitles can be extracted or embedded. Merging is handled by bundled FFmpeg, including an option for MP4 container branding (`mp42`) to optimize compatibility with professional video editing suites like Premiere Pro. Open Video Downloader features two standout post-processing capabilities: a precise cut mode for timestamp clipping, and native integration with the SponsorBlock API, allowing users to automatically excise sponsored segments, sponsor reminders, and intro/outro sequences during the download process.

A significant weakness of Open Video Downloader is that it offers no companion browser extension whatsoever. Users must rely entirely on clipboard polling or manual copy-pasting. Its security and privacy profile is clean: zero telemetry, zero analytics SDKs, and zero bundled offers. However, because automated GitHub releases lack costly EV code signing certificates, fresh Windows installers occasionally trigger Microsoft Defender SmartScreen warnings. Error handling provides direct access to raw CLI error outputs, and the queue supports high concurrency (up to 32 parallel downloads). Recurring complaints center on the absence of a one-click browser extension and occasional SmartScreen friction during setup.

### Stacher
Stacher (specifically the Stacher 7 series) is a popular desktop media downloader developed by Wes ("Wukko") for Windows, macOS, and Linux. Built with Electron, it is distributed as closed-source proprietary freeware, supported by optional Stacher Premium tiers on Patreon ($3 to $10/month) that unlock advanced visual themes, multi-device settings synchronization, and extended library metrics. The software is actively developed, with Version 7.1.13 released in mid-2026. Stacher functions as a visual frontend wrapping `yt-dlp` and `FFmpeg`.

Video capture workflows in Stacher include a central URL input bar, automatic clipboard monitoring, drag-and-drop link ingestion, and batch file importing (`--batch-file` via `file://` syntax). It parses playlists and channels into expandable checklists. Stacher supports all 1,000+ domains covered by yt-dlp and respects standard DRM boundaries without circumvention.

Stacher provides advanced media controls. Users can download resolutions up to 8K in MP4, MKV, WebM, or AVI, or toggle directly to audio extraction (MP3, M4A, FLAC, WAV, OPUS). Muxing of adaptive streams is handled via FFmpeg. Subtitles can be downloaded or embedded. Stacher's most prominent visual feature is its built-in interactive crop and trim tool, allowing users to scrub video frames and clip multiple target segments simultaneously before initiating the download. It also incorporates a post-download media conversion utility (e.g., MP4 to MP3, MOV to GIF) with hardware acceleration options.

Stacher does not provide a browser extension; interaction is confined to the desktop UI or background clipboard detection. From a UX perspective, Stacher stands out with its Configuration Spotlight (`Ctrl + P` / `Cmd + P`), a command palette allowing power users to switch download profiles, toggle flags, or re-route paths instantly. It also includes an integrated "Library" panel tracking disk usage, downloaded media items, duplicate files, and built-in playback preview.

Security and privacy are sound: installers are signed, and the application transmits no commercial tracking or advertising data, maintaining only basic update check pings. Session cookies can be imported via `--cookies-from-browser` or custom cookie files. Stacher's desktop wrapper is closed-source. User complaints on `r/StacherIO` frequently cite "FFMPEG NOT FOUND" path errors during initial setup (mitigated in Stacher 7 via a clickable status badge that auto-downloads FFmpeg), HTTP 403 Forbidden errors when bundled yt-dlp falls behind YouTube changes, and confirmed occurrences of orphaned `yt-dlp.exe` or `ffmpeg.exe` processes remaining active in Task Manager when the Electron GUI freezes or closes abruptly mid-operation.

### JDownloader 2
JDownloader 2 (JD2), developed by German software company AppWork GmbH, is an established Java-based download management platform that has operated for over fifteen years. It runs on Windows, macOS, and Linux via the Java Virtual Machine. While primarily a general file and hoster downloader, JD2 is a dominant force in video extraction. It operates on a continuous rolling-release architecture, pushing daily core updates and decrypter plugin patches through an RSA-signed in-app updater.

JD2 operates under a hybrid licensing model. The core client application framework is licensed under GPLv3, but individual hoster decrypter plugins and extraction modules are closed-source and distributed as pre-compiled binaries, while the MyJDownloader cloud infrastructure is proprietary. This hybrid licensing has historically led Linux distribution packagers (such as Debian and Fedora) to exclude JDownloader 2 from standard free software repositories.

Video capture in JD2 centers on its renowned "LinkGrabber" staging pipeline. When a video link is ingested—via the MyJDownloader browser extension, automatic clipboard monitoring, or manual pasting—it does not download immediately. Instead, JD2's deep decrypter plugins query the target host, unpack the video, and populate the LinkGrabber with an itemized package containing individual streams: separate video resolutions (up to 8K), independent audio tracks (M4A, Opus), subtitle tracks (.srt), and thumbnail images. Users can selectively check or uncheck individual assets, or establish automated LinkGrabber Filters to reject unwanted resolutions or containers automatically. JD2 supports thousands of platforms via dedicated plugins and strictly complies with DRM limits.

The MyJDownloader browser extension (for Chrome, Firefox, Edge, Opera) communicates primarily through the **MyJDownloader Cloud API** (`my.jdownloader.org`). The extension passes URLs to the cloud service, which routes them down to the local (or remote headless) JD2 instance. If the desktop app is closed, links queue safely in the cloud inbox until launch.

Security and privacy in JDownloader 2 have a contentious history. The default Windows installer distributed on its official website utilizes commercial installation wrappers (such as InstallCore) that bundle third-party software offers (adware/PUPs like browser toolbars or antivirus trials), triggering frequent antivirus flags. Users must manually decline these offers or seek out official "Adware-Free" clean setup packages or WinGet builds. More critically, between May 6 and May 7, 2026, attackers compromised the official `jdownloader.org` CMS, altering website download links to distribute a malicious installer containing a Python-based Remote Access Trojan (RAT). While AppWork swiftly restored clean links by May 8-9 and the in-app RSA updater was untampered, the incident underscored the risks of centralized web distribution. Beyond security, JD2 is burdened by a heavy Java Swing interface, slow cold boot times, and complex configuration menus.

---

## 3. Cross-Cutting Analysis

### Security and Privacy
The evaluated landscape reveals stark contrasts in security architecture:
* **Loopback and Native Messaging IPC:** Web-to-desktop communication is a critical attack surface. While IDM and Parabolic implement secure, sandboxed browser Native Messaging protocols (`IDMMsgHost.exe` and `org.nickvision.parabolic`), AB Download Manager relies on a local loopback HTTP server (`localhost:15151`) paired with API key tokens. Products that bind local HTTP ports without strict authentication leave users exposed to cross-site request forgery (CSRF) or unauthorized cross-extension command injection.
* **Installer Integrity and Bundleware:** Monetizing through third-party installer bundles (as seen in JDownloader 2's default setup) creates severe reputational damage and triggers antivirus Potentially Unwanted Program (PUP) quarantines. The May 2026 CMS compromise of JDownloader demonstrates that web-hosted installers are prime supply-chain targets; cryptographically signed in-app updaters (used by JD2 and Devizee) are essential.
* **Credential Vaulting:** Storing credentials in plaintext configuration files is a widespread bad practice. Parabolic leads the category by integrating directly with native OS credential managers (Windows Credential Manager and GNOME Keyring) to store usernames, passwords, and tokens.
* **Telemetry and Ads:** Commercial products (4K Video Downloader Plus, Video DownloadHelper) track usage, enforce license checks, and inject promotional banners. Pure open-source clients (Parabolic, Open Video Downloader) maintain complete zero-telemetry integrity.

### Error Handling
Video downloaders operate against hostile streaming backends that shift protocols continuously:
* **The YouTube 403 Problem:** Changes in YouTube player tokens, PO tokens, and anti-scraping scripts regularly break downloaders. Closed-source proprietary products like 4K Video Downloader Plus force users to wait days or weeks for compiled vendor updates. In contrast, yt-dlp-based clients (Parabolic, Open Video Downloader, Devizee Lite) benefit from rapid upstream patches, provided they include independent 1-click engine updaters.
* **Address Expiration Recovery:** When long downloads of large video streams fail due to expiring CDN authentication tokens, most open-source clients fail completely and require restarting from byte zero. Internet Download Manager's "Address Refresh" mechanism is a strong pattern: when an address expires, IDM launches the browser back to the source page, allowing the user to click the link again; the extension catches the refreshed URL, maps it to the existing task, and resumes the partial byte range.
* **Diagnostics Transparency:** Parabolic and Open Video Downloader excel by providing an in-app "View Log" button on every task card, exposing the raw CLI stdout/stderr output. This eliminates user confusion and allows instant self-service diagnosis.

### Workflows and User Experience
* **The Staging Pipeline:** Direct-download paradigms (pasting a link and immediately downloading) often force unwanted defaults onto users. JDownloader 2's LinkGrabber staging pipeline remains the gold standard for power users: URLs are analyzed first, expanding into discrete video, audio, and subtitle components with regex-based automated format filtering.
* **Command Palettes and Efficiency:** Stacher's Configuration Spotlight (`Ctrl + P`) brings IDE-style keyboard efficiency to media downloading, allowing users to toggle flags and profiles instantly.
* **Visual Trimming:** Fetching a 4 GB 4K video simply to extract a 30-second clip wastes bandwidth. Stacher, Parabolic, and Devizee Lite provide visual timelines or timestamp clipping, utilizing FFmpeg to download and slice targeted segments directly.
* **Runtime Footprint:** UI frameworks strongly influence memory consumption. Java runtimes (JDownloader 2) and Electron runtimes (Stacher) consume substantial resources. Modern web-view wrappers (Tauri, WinUI) offload rendering to system engines; however, as measured below, any architecture embedding Chromium/Edge components still accumulates noticeable memory across renderer, GPU, and network child processes.

### Browser Extension Design
Browser integration divides the market into three distinct architectural models:
1. **Network Sniffer with Injected DOM Overlays (IDM, VDH):** Intercepts streaming packets in real time and injects floating action buttons over HTML5 video elements. This provides maximum discovery on obscure video hosts but suffers from DOM anchoring bugs and is barred from the Chrome Web Store if YouTube scraping is enabled.
2. **Native Messaging Relay (Parabolic, AB Download Manager):** Simple browser action popups or context menu items that forward URLs to the desktop via OS-level native messaging manifests. This allows waking up the desktop client when closed, but lacks on-page visual feedback.
3. **No Extension / Pure Clipboard Polling (Open Video Downloader, Stacher, 4K Plus):** Avoids browser store policies entirely by watching the OS clipboard or embedding an internal browser. However, global clipboard polling often captures non-media text copies unintentionally, while manual copy-pasting creates unnecessary friction.

---

## 4. Devizee Snapshot (Verified from Code)

Devizee Lite is an open-source, privacy-focused Windows desktop video downloader built on Tauri v2, Rust, React, TypeScript, `yt-dlp`, and `FFmpeg`, accompanied by a companion browser extension (MV3). The actual implementation was audited directly from codebase files.

### Implementation Audit and Code-Verified Findings
When cross-referencing `.audit/FEATURE_MAP.md`, `.audit/PROJECT_REPORT_V3.md`, and `.audit/CLAIMS.md` against the current source code, five specific implementation facts were confirmed:
1. **Accurate Privacy Definition:** Code audit confirms that while Devizee Lite contains zero telemetry SDKs and zero user tracking, it does make necessary outbound network calls: checking/downloading yt-dlp updates from GitHub (`src-tauri/src/engine.rs:244, 299`), fetching developer announcements (`src/lib/announcements.ts:22`), requesting remote thumbnails from media CDNs (`VideoCard.tsx`), and rendering optional inline video previews via `youtube-nocookie.com`.
2. **Loopback Server Port Verification:** The loopback HTTP bridge listens on port **42421** (`src-tauri/src/bridge.rs:44`, `src-tauri/src/lib.rs:1385`, `devizee-extension/background.js:10`). Early documentation mentioning port 45454 was outdated.
3. **Loopback Bridge Origin Authorization Gap:** In `src-tauri/src/bridge.rs:290-293, 309`, incoming requests are evaluated for origin:
   ```rust
   let is_extension_origin = match origin.as_deref() {
       Some(o) => o.starts_with("chrome-extension://") || o.starts_with("moz-extension://"),
       None => false,
   };
   let is_authorized = is_extension_origin || is_authenticated_token;
   ```
   *Vulnerability Finding:* The bridge accepts *any* origin starting with `chrome-extension://` or `moz-extension://`. It does not validate a specific extension ID. Consequently, any third-party browser extension installed on the user's browser can issue authenticated commands to port 42421.
4. **Current yt-dlp Format Sorting (`-S`):** In `src-tauri/src/download.rs:1538, 1555`, the current format sort flag is:
   ```rust
   cmd.args(["-S", "res,vcodec:h264>vp9>av01,acodec:m4a,ext:mp4:m4a"]);
   ```
   This prioritizes resolution first (preventing lower-resolution fallbacks), followed by an explicit codec priority chain (`h264 > vp9 > av01`), and selects `m4a` audio within an `mp4` container.
5. **Universal NLE Compatibility:** In `src-tauri/src/download.rs:548, 1555`, Devizee applies `Merger:-c:a aac -b:a 192k -movflags +faststart` and `-S res,vcodec:h264>vp9>av01,acodec:m4a,ext:mp4:m4a`. This enforces 192 kbps AAC audio transcoding and places the `moov` atom at the file header, guaranteeing that output MP4 files import cleanly into Adobe Premiere Pro and DaVinci Resolve without missing audio tracks or metadata parsing errors.

### Measured Memory Footprint of Devizee Lite
To provide accurate, reproducible resource consumption metrics, Devizee Lite's memory usage was measured directly on the host system:
* **Measurement Method:** Executed a recursive process tree audit using PowerShell `Get-CimInstance Win32_Process`, starting from the root application process `devizee-all-in-one-download-manager.exe` (PID 7236) and traversing all child and grandchild processes (`msedgewebview2.exe`), measuring the active `WorkingSetSize`.
* **Process Breakdown (8 Total Processes):**
  - `devizee-all-in-one-download-manager.exe` (Root Process, PID 7236): **116.05 MB**
  - `msedgewebview2.exe` (Primary WebView2 Host, PID 4344): **128.93 MB**
  - `msedgewebview2.exe` (GPU Process, PID 2784): **182.43 MB**
  - `msedgewebview2.exe` (Renderer Process, PID 18040): **107.52 MB**
  - `msedgewebview2.exe` (Utility / Audio / Network Subprocesses, PIDs 13368, 16604, 18548, 5752): **101.38 MB combined**
* **Total Combined Working Set:** **636.31 MB**
* *Analytical Implication:* While Tauri's compiled Rust binary is lean (~116 MB), modern desktop applications utilizing WebView2 inherit Chromium's multi-process rendering architecture, GPU compositor, and network service. Previous characterizations of Devizee as a "~50 MB" application reflected only an isolated subprocess estimate rather than total runtime system memory.

---

## 5. Comparison Matrix

| Capability | 4K Video Downloader+ | IDM (Video Capture) | AB Download Manager | Video DownloadHelper | Parabolic | Open Video Downloader | Stacher | JDownloader 2 | Devizee Lite |
| :--- | :--- | :--- | :--- | :--- | :--- | :--- | :--- | :--- | :--- |
| **Engine & Open Source** | No (Proprietary) | No (Proprietary) | Yes (Kotlin/Compose, Apache-2.0) | Partial (Ext Closed, CoApp GPL-2) | Yes (C#/.NET, GPL-3.0, yt-dlp) | Yes (Tauri/Rust, GPL-2.0, yt-dlp) | No (Proprietary GUI, yt-dlp) | Partial (GPL core, closed plugins) | Yes (Tauri/Rust, Open Source, yt-dlp) |
| **Stream Extraction Depth** | Partial (Social sites only) | Yes (Universal network sniffer) | No (Direct links & basic HLS only) | Yes (Universal network sniffer) | Yes (1,000+ sites via yt-dlp) | Yes (1,000+ sites via yt-dlp) | Yes (1,000+ sites via yt-dlp) | Yes (3,000+ sites via decrypters) | Yes (1,000+ sites via yt-dlp) |
| **Browser Extension** | No (Embedded in-app browser) | Yes (Floating download panel) | Yes (Download button & context menu) | Yes (Toolbar counter & panel) | Partial (Firefox AMO; Unpacked Chrome) | No (Not supported) | No (Not supported) | Yes (Cloud relay extension) | Yes (Pill, Sniffer Alt+Shift+S, Radar) |
| **Desktop Bridge Protocol** | None (In-app browser) | Yes (Native Messaging Host) | Yes (Local HTTP :15151 + Native Msg) | Yes (Native Messaging Host) | Yes (parabolic:// + Native Msg) | None | None | Partial (Cloud API / Local socket) | Partial (Local HTTP :42421; broad Origin) |
| **Multi-Connection Acceleration** | Partial (Up to 3 streams) | Yes (Dynamic 32-chunk socket engine) | Yes (Multi-thread HTTP engine) | No (Standard sequential chunks) | No (yt-dlp fragment concurrency) | No (yt-dlp fragment concurrency) | No (yt-dlp fragment concurrency) | Yes (Multi-chunk engine) | No (yt-dlp 4 concurrent fragments) |
| **NLE Formatting (Faststart)** | No (Standard mux) | Partial (MP4 mux, desync risks) | No (Raw container stitch) | Partial (FFmpeg remux) | Partial (Standard FFmpeg mux) | Yes (MP42 branding option) | No (Standard FFmpeg mux) | Partial (Standard FFmpeg mux) | Yes (Enforces H.264/AAC faststart) |
| **Audio Extraction & DSP EQ** | Yes (MP3/M4A/OGG, No EQ) | Partial (Raw audio stream only) | Partial (Raw stream only, No transcode) | Yes (MP3/M4A conversion) | Yes (MP3/M4A/FLAC/OPUS, No EQ) | Yes (MP3/M4A/FLAC, No EQ) | Yes (MP3/M4A/FLAC, No EQ) | Yes (Extracts audio packages, No EQ) | Yes (Audio extraction + 8-Band DSP EQ) |
| **Subtitles Harvesting** | Yes (SRT/embedded) | No (Rarely captured) | No (Not supported) | Partial (Raw tracks only) | Yes (SRT/VTT embedding) | Yes (SRT/VTT embedding) | Yes (SRT/VTT embedding) | Yes (Independent SRT packages) | Yes (SRT/VTT harvesting & embedding) |
| **Visual Trimming / Clipping** | No (Not supported) | No (Not supported) | No (Not supported) | No (Paid post-conversion only) | Yes (Timestamp clipping via FFmpeg) | Yes (Precise cut mode) | Yes (Visual interactive trimmer) | No (Not supported) | Yes (Visual range slider & inputs) |
| **SponsorBlock Integration** | No | No | No | No | No | Yes (Native API segment cuts) | No | No | No (Not supported) |
| **Offline Media Hub / Player** | Partial (Internal playback window) | No (System player) | No (System player) | No (System player) | No (System player) | No (System player) | Partial (In-app library preview) | No (System player) | Yes (Player, Waveform, Routing) |
| **Privacy, Telemetry & Ads** | Poor (Telemetry, in-app ads) | Good (No ads, license checks) | Excellent (Zero ads, zero tracking) | Poor (Watermark, promo banners) | Excellent (Zero ads, zero tracking) | Excellent (Zero ads, zero tracking) | Good (Patreon prompts, no ads) | Poor (Installer adware, RAT breach) | Excellent (Zero ads, zero tracking) |
| **Expired URL Recovery** | No (Must restart) | Yes (Browser-assisted address refresh) | No (Fails on 403) | No (Fails on expired chunk) | No (Fails on 403) | No (Fails on 403) | No (Fails on 403) | Partial (Resume / plugin refresh) | Partial (Manual Refresh URL Dialog) |
| **Process Isolation** | Partial (Qt child) | Yes (C++ Win32 process) | Partial (JVM process tree) | Partial (Native messaging host) | Partial (.NET child processes) | Partial (Rust child processes) | Poor (Documented lingering zombies) | Partial (Java child processes) | Yes (Win32 Job Objects KillOnClose) |

---

## 6. Where Devizee Is Stronger, Weaker, and Equal

### Where Devizee Is Stronger
* **Win32 Job Object Process Isolation:** Devizee wraps spawned extraction processes inside Windows Job Objects configured with `JOB_OBJECT_LIMIT_KILL_ON_JOB_CLOSE`. This guarantees that terminating Devizee instantly terminates all running `yt-dlp` and `FFmpeg` child processes. Stacher has documented user reports of orphaned child processes lingering in Task Manager after UI freezes, while Devizee prevents orphaned processes at the OS kernel level.
* **Enforced NLE Compatibility by Default:** While Open Video Downloader provides an optional MP42 branding flag and other tools output standard MP4 containers, Devizee Lite uniquely enforces H.264 video priority, AAC 192k audio transcoding, and faststart atom placement (`-movflags +faststart`) by default out-of-the-box, ensuring immediate drag-and-drop editing in Adobe Premiere Pro and DaVinci Resolve.
* **Integrated Multimedia Hub and Web Audio DSP:** While 4K Video Downloader Plus and Stacher offer basic preview players, Devizee Lite provides a dedicated offline Multimedia Hub equipped with an 8-band parametric equalizer, real-time canvas waveform visualizer, and physical audio output routing (`setSinkId`).
* **Zero Telemetry and Clean Distribution:** Devizee contains zero analytics packages, zero tracking SDKs, and zero bundled third-party offers, matching the privacy standards of Parabolic and Open Video Downloader while avoiding the adware and telemetry found in JDownloader 2 and 4K Video Downloader Plus.

### Where Devizee Is Weaker
* **Multi-Connection Socket Chunking:** Unlike Internet Download Manager and AB Download Manager, which split HTTP downloads into 16 to 32 parallel socket chunks to maximize bandwidth, Devizee Lite relies on yt-dlp's single-process stream downloader (`--concurrent-fragments 4`).
* **Browser-Assisted Token Recovery:** While Devizee includes a manual "Refresh URL" dialog, IDM provides an integrated workflow where right-clicking an expired task launches the browser to the original page, catches the user's re-click via the extension, and resumes the partial byte range seamlessly.
* **Bridge Origin Authentication Gaps:** Devizee's loopback bridge accepts any origin matching `chrome-extension://` or `moz-extension://` without checking a specific extension ID or requiring a pairing secret. AB Download Manager requires an explicit API token.
* **Absence of Native Messaging Launch Host:** Devizee's extension communicates with the desktop client strictly over local loopback HTTP (`127.0.0.1:42421`). If the desktop app is closed, the extension cannot trigger downloads. IDM, Parabolic, and AB Download Manager implement Native Messaging manifests that instruct the OS to launch the desktop application automatically.
* **Absence of SponsorBlock Integration:** Open Video Downloader natively integrates with the SponsorBlock API to strip sponsor segments during download; Devizee Lite currently lacks SponsorBlock integration.

### Where Devizee Is Equal
* **Browser Extension Interactivity (Compared to IDM and VDH):** While Devizee's extension is more interactive than simple forwarding buttons (Parabolic, AB Download Manager), it trades IDM's continuous passive stream sniffing and on-player dropdown panels, and VDH's animated toolbar badge counter, for an intentional visual picker, draggable floating pill, and sticky batch radar collector.
* **Extraction Ecosystem:** By leveraging `yt-dlp`, Devizee matches the massive 1,000+ site extraction coverage of Parabolic, Stacher, and Open Video Downloader.
* **DRM Compliance:** Like all legitimate open-source download managers, Devizee adheres strictly to non-circumvention boundaries, refusing to crack Widevine, FairPlay, or PlayReady protected streams.
* **Visual Trimming:** Devizee's visual range trimmer matches the clipping capabilities of Parabolic and Open Video Downloader by passing section flags to underlying CLI engines.

---

## 7. Recommendations

### Recommendations Table
| Priority | Idea | Competitor Reference | Why It Matters for Devizee | Effort | Risk | Fits Principles? |
| :---: | :--- | :--- | :--- | :---: | :---: | :---: |
| **1. Before Release** | **Harden Bridge Auth with Pairing Step** | AB Download Manager | *Top Security Priority:* Restrict port 42421 so it no longer accepts arbitrary `chrome-extension://` origins. Implement a one-time pairing handshake (or shared secret generated on first run and stored in `chrome.storage.local`) to prevent malicious third-party extensions from issuing unauthorized downloads. | S | Low | Yes (Local-first, security) |
| **2. Before Release** | **Wake Desktop App via `devizee://` Scheme** | Parabolic (`parabolic://`) | *Zero-Registry Desktop Wakeup:* As a cheaper, lightweight alternative to maintaining a complex Native Messaging Host, use Devizee's existing `devizee://` URI scheme. When the extension detects that `127.0.0.1:42421/status` is offline, it can invoke `devizee://wake`, prompting Windows to launch the desktop client without registry hacks. | S | Low | Yes (Lightweight, robust) |
| **3. Before Release** | **Per-Task View Log Drawer (Sanitized)** | Parabolic, Open Video Downloader | Expose a "View Log" button on each task card showing sanitized yt-dlp CLI stdout/stderr (masking `%USERPROFILE%` and stripping auth tokens). Empowers users to self-diagnose extraction failures instantly. | S | Low | Yes (Transparency) |
| **4. Later** | **OS Keyring & Windows DPAPI Vault** | Parabolic (Keyring) | Connect to the planned DPAPI Cookie Vault in `docs/AUTH_AND_AGE_RESTRICTION_SPEC.md` (Section 8.1). Encrypt Netscape cookie jars at rest using `CryptProtectData` (`%LOCALAPPDATA%\Devizee\vault\<site>.enc`) to protect session tokens against offline theft. | M | Low | Yes (Security hardening) |
| **5. Later** | **Opt-In SponsorBlock Segment Removal** | Open Video Downloader | Allow users to pass `--sponsorblock-remove all` to yt-dlp. Must be strictly opt-in and placed in "Later" because querying `sponsor.ajay.app` makes external API calls, requires video re-encoding, and directly complicates visual range trimming offsets. | M | Med | Yes (User privacy & control) |
| **6. Later** | **Code-Signing & SmartScreen Reputation Plan** | IDM, 4K Download | Establish an open-source code-signing workflow (e.g. via SignPath.io foundation signing or an Authenticode certificate) to eliminate Microsoft Defender SmartScreen warnings that impede user adoption. | M | Low | Yes (Distribution trust) |
| **7. Pro Roadmap** | **Browser-Assisted Expired URL Refresh** | Internet Download Manager | Implement a workflow where expiring CDN streaming tokens prompt the extension to re-open the source page, capture the refreshed URL on user click, and resume partial file chunks without restarting. | L | Med | Yes (Network resilience) |
| **8. Pro Roadmap** | **Multi-Connection Chunk Engine** | IDM, AB Download Manager | True 16x-32x parallel socket chunking for direct HTTP/HLS downloads to maximize high-speed gigabit connections. | L | Med | Yes (Core performance) |

### Do Not Copy List
1. **Bundled Third-Party Installer Offers (Adware/PUPs):** Never adopt JDownloader 2's monetization model of bundling toolbars, browser extensions, or trial software in installers.
2. **Artificial Download Quotas and Paywalls:** Never restrict local downloads to arbitrary daily caps (e.g. 4K Video Downloader Plus's free limits).
3. **Indelible Media Watermarking:** Never burn QR codes or visual watermarks onto converted or muxed media files (Video DownloadHelper's free tier practice).
4. **Cloud-Intermediated Local Relays:** Never force local browser-to-desktop link transfers through remote third-party cloud servers (MyJDownloader model); keep all IPC on local loopback or native messaging.
5. **Intrusive Global Clipboard Polling:** Avoid aggressive background clipboard watchers that hijack unrelated non-video text copies without explicit user activation.
6. **Unauthenticated Loopback HTTP Ports:** Never expose raw, unauthenticated local HTTP endpoints without Origin checks or token handshakes, as this allows malicious web pages to trigger local arbitrary file downloads.

---

## 8. Sources

All factual claims, version numbers, architectural frameworks, and competitor capabilities were verified via the following primary documentation, changelogs, and official repositories accessed on 2026-11-03:

### 4K Video Downloader Plus
- Official Product Specifications: https://www.4kdownload.com/products/videodownloader-41 (Accessed: 2026-11-03)
- Official Store Licensing and Feature Tiers: https://www.4kdownload.com/buy/videodownloader (Accessed: 2026-11-03)
- Microsoft Store Product Listing (Free Tier Limits Specification): https://apps.microsoft.com/detail/xp99c8whzcrld0 (Accessed: 2026-11-03)
- Official FAQ on Supported Video Platforms: https://www.4kdownload.com/faq/faq-what-sites-are-supported (Accessed: 2026-11-03)
- In-App Browser Launch Architecture Announcement: https://www.4kdownload.com/blog/2023/07/25/meet-new-4k-video-downloader-plus/ (Accessed: 2026-11-03)
- Official Community Subreddit (Troubleshooting and Releases): https://www.reddit.com/r/4kdownloadapps/ (Accessed: 2026-11-03)

### Internet Download Manager
- Official Homepage and Build History: https://www.internetdownloadmanager.com/ (Accessed: 2026-11-03)
- Version 6.43 Build Release Notes and Muxing Changelogs: https://www.internetdownloadmanager.com/support/news.html (Accessed: 2026-11-03)
- Commercial Licensing and Terms: https://www.internetdownloadmanager.com/buy_idm.html (Accessed: 2026-11-03)
- Video Download Panel Architecture and Stream Sniffing: https://www.internetdownloadmanager.com/support/idm_panel_general.html (Accessed: 2026-11-03)
- Browser Integration and Native Messaging Specifications: https://www.internetdownloadmanager.com/support/firefox_integration.html (Accessed: 2026-11-03)
- Protected Content and DRM Policy Documentation: https://www.internetdownloadmanager.com/support/protected_content.html (Accessed: 2026-11-03)
- Refresh Download Address Workflow Documentation: https://www.internetdownloadmanager.com/support/refresh_url.html (Accessed: 2026-11-03)

### AB Download Manager
- Official Homepage: https://abdownloadmanager.com/ (Accessed: 2026-11-03)
- GitHub Repository and Source Code: https://github.com/amir1376/ab-download-manager (Accessed: 2026-11-03)
- Official GitHub Releases and Changelogs: https://github.com/amir1376/ab-download-manager/releases (Accessed: 2026-11-03)
- Apache-2.0 License Terms: https://github.com/amir1376/ab-download-manager/blob/master/LICENSE (Accessed: 2026-11-03)
- Chrome Web Store Listing and Policy Statement: https://chromewebstore.google.com/detail/ab-download-manager-brows/ (Accessed: 2026-11-03)
- Mozilla Firefox Add-on Listing: https://addons.mozilla.org/en-US/firefox/addon/ab-download-manager/ (Accessed: 2026-11-03)
- Video Extraction Feature Requests (Issues #9 and #855): https://github.com/amir1376/ab-download-manager/issues/855 (Accessed: 2026-11-03)

### Video DownloadHelper
- Official Portal: https://www.downloadhelper.net/ (Accessed: 2026-11-03)
- Official Purchase and Premium Licensing Terms: https://www.downloadhelper.net/purchase (Accessed: 2026-11-03)
- Official Platform Policy FAQ (Chrome Web Store vs Firefox): https://www.downloadhelper.net/faq (Accessed: 2026-11-03)
- Mozilla Firefox Add-on Listing: https://addons.mozilla.org/en-US/firefox/addon/video-downloadhelper/ (Accessed: 2026-11-03)
- VDHCoApp Companion Application Source Repository: https://github.com/aclap-dev/vdhcoapp (Accessed: 2026-11-03)
- VDHCoApp Issue Tracker and Native Messaging Diagnostics: https://github.com/aclap-dev/vdhcoapp/issues (Accessed: 2026-11-03)

### Parabolic
- Official Repository and C# Architecture: https://github.com/NickvisionApps/Parabolic (Accessed: 2026-11-03)
- Release v2026.5.0 Changelog and FFmpeg Trimming Notes: https://github.com/NickvisionApps/Parabolic/releases/tag/2026.5.0 (Accessed: 2026-11-03)
- GNU General Public License v3.0: https://github.com/NickvisionApps/Parabolic/blob/main/LICENSE (Accessed: 2026-11-03)
- Mozilla Firefox Add-on Listing: https://addons.mozilla.org/en-US/firefox/addon/parabolic-by-nickvision/ (Accessed: 2026-11-03)
- Native Messaging Integration and WinUI Tracker: https://github.com/NickvisionApps/Parabolic/issues (Accessed: 2026-11-03)

### Open Video Downloader
- Official Repository (`youtube-dl-gui`): https://github.com/jely2002/youtube-dl-gui (Accessed: 2026-11-03)
- Release Notes for v3.2.1 and Tauri Rewrite: https://github.com/jely2002/youtube-dl-gui/releases/tag/app-v3.2.1 (Accessed: 2026-11-03)
- GNU General Public License v2.0: https://github.com/jely2002/youtube-dl-gui/blob/master/LICENSE (Accessed: 2026-11-03)
- Issue Tracker on Code Signing and SmartScreen Alerts: https://github.com/jely2002/youtube-dl-gui/issues (Accessed: 2026-11-03)

### Stacher
- Official Website and Feature Tour: https://stacher.io/ (Accessed: 2026-11-03)
- Version 7.1.13 Release Specifications: https://www.videohelp.com/software/Stacher (Accessed: 2026-11-03)
- Patreon Creator Tiers and Licensing: https://www.patreon.com/wukko (Accessed: 2026-11-03)
- Official Community Subreddit (Troubleshooting and Process Management): https://www.reddit.com/r/StacherIO/ (Accessed: 2026-11-03)

### JDownloader 2
- Official Homepage: https://jdownloader.org/ (Accessed: 2026-11-03)
- LinkGrabber Architecture Documentation: https://jdownloader.org/knowledge/wiki/linkgrabber/index (Accessed: 2026-11-03)
- Official Adware and Installer Documentation: https://jdownloader.org/knowledge/wiki/adware (Accessed: 2026-11-03)
- Official Support Forum Bulletin on CMS Incident: https://board.jdownloader.org/showthread.php?t=95540 (Accessed: 2026-11-03)
- Malwarebytes Security Analysis (Primary Report on JDownloader CMS Incident): https://www.malwarebytes.com/blog/news/2026/05/attackers-replaced-jdownloader-installer-downloads-with-malware (Accessed: 2026-11-03)
- MyJDownloader Browser Extension Listing: https://chrome.google.com/webstore/detail/myjdownloader-browser-ext/ (Accessed: 2026-11-03)
- Official Support Community: https://board.jdownloader.org/ (Accessed: 2026-11-03)

---

## 9. Key Findings Summary and Unverified Items

### Three Most Important Findings
1. **The Chrome Web Store YouTube Policy Reality:** Running `yt-dlp` in a local desktop application does *not* make a companion browser extension eligible for publication on the Chrome Web Store if it facilitates downloading YouTube videos. Google Web Store policies prohibit extensions from enabling YouTube downloading regardless of whether the download executes inside the sandbox or via local IPC. Parabolic's Chrome extension is distributed exclusively as an unpacked extension in developer mode, while AB Download Manager and Video DownloadHelper intentionally strip YouTube capture from their Chrome Web Store packages. Devizee's extension cannot be listed on the Chrome Web Store with active YouTube capture; it must be distributed unpacked, sideloaded, or on Mozilla AMO.
2. **Local Loopback Bridge Vulnerability:** Devizee Lite's loopback HTTP bridge (`127.0.0.1:42421`) currently authorizes any request carrying an `Origin` starting with `chrome-extension://` or `moz-extension://` without validating a specific extension ID. This allows any arbitrary third-party extension installed in the user's browser to send download commands to the local desktop client. A pairing handshake or shared secret stored in `chrome.storage.local` is essential before release.
3. **Realistic Memory Footprint of WebView2 Desktop Apps:** Modern desktop applications built on web-view architectures (Tauri, Electron) cannot be evaluated solely by their main executable's memory footprint. While Devizee Lite's compiled Rust binary consumes only 116.05 MB, the total active working set across all 8 runtime processes (including Microsoft Edge WebView2 GPU, renderer, network, and utility processes) is **636.31 MB**. Architecture comparisons must reflect full process trees rather than isolated host processes.

### Unverified Items
- **4K Video Downloader Plus Desktop Free Tier Limits:** Microsoft Store documentation states limits of 10 downloads per day and max 2 simultaneous downloads, while legacy v4 documentation and third-party reviews cite 30 downloads per day and 1 simultaneous task, and Android documentation specifies 5 per day. The exact current desktop limit across all standalone installation channels remains Unverified.
- **Video DownloadHelper v10 Internal Pipeline:** The exact degree to which Video DownloadHelper v10 has replaced external FFmpeg binary execution with in-browser WebAssembly remuxing could not be independently confirmed from closed-source extension artifacts.
- **Parabolic and JDownloader Process Termination:** While Stacher has verified community reports of orphaned `yt-dlp.exe` / `ffmpeg.exe` processes lingering in Task Manager after UI freezes, claims that Parabolic or JDownloader leave orphan processes are Unverified in public issue trackers.
