# Architecture Specification: Authentication & Age-Restricted Content Handling

> **Document Status**: Normative Architecture Specification (Post-Review Revision)  
> **Target File**: `docs/AUTH_AND_AGE_RESTRICTION_SPEC.md`  
> **Platform**: Devizee Lite (Tauri v2 / Rust / React 19 / Windows 11)  
> **Scope**: Feasibility Spike, Independent Dual-Axis State Machines, In-App WebView2 Auth, Windows DPAPI Cookie Vault, Multi-Platform Policy, and UX Fallback Contracts  

---

## 1. Executive Summary & Root-Cause Forensic Analysis

This specification establishes the architectural blueprints and operational contracts for handling authenticated, age-restricted, login-gated, and region-locked media within Devizee Lite. It resolves the cascading failures observed in previous builds when attempting to inspect and download age-restricted media.

### 1.1 The Forensic Incident Analysis: Exact Failure Chain

When a user pastes an age-restricted video (such as an adult-gated YouTube URL or an age-restricted TikTok/X media link), the previous architecture experienced a three-stage failure cascade:

```
[User Pastes Age-Restricted URL]
             │
             ▼
   [Stage 1: Engine Freeze]
   yt-dlp queries YouTube web client ──► YouTube responds with Age Gate / BotGuard Challenge
   Node.js runtime stalls on JS nsig ──► Watchdog timeout = 30s per attempt
   Retries web_safari,tv_embedded   ──► 30s + 30s + 30s = 90s cumulative UI lockup
             │
             ▼
   [Stage 2: The WebView Glitch]
   UI prompts in-app login          ──► WebView2 opens with video / auth URL
   Video begins playing in WebView  ──► Background poller (1.5s interval) checks has_auth_session_cookies
   Partial / Guest Google cookie    ──► has_auth_session_cookies falsely returns true
   Poller waits only 600ms          ──► Forcefully invokes win.close() mid-playback
             │
             ▼
   [Stage 3: The Cookie Handshake Severance]
   Window destroyed event fires     ──► Async task sleeps 150ms then calls win.cookies()
   Underlying COM interface dead    ──► win.cookies() fails or returns empty/partial set
   OAuth redirects were unfinished  ──► .youtube.com session tokens never persisted
   yt-dlp re-runs without tokens    ──► Fails again with 403 / "AUTH_EXPIRED" in infinite loop
```

#### Detailed Stage Breakdown:

1. **Why `yt-dlp` Hung on Metadata Fetch**:
   - In `src-tauri/src/metadata.rs`, `fetch_video_info` executed `yt-dlp` with `--extractor-args "youtube:player_client=web,default;skip=translated_subs,comments"` and `--js-runtimes node`.
   - YouTube's age-gated endpoints do not return standard video formats to unauthenticated web clients. Instead, YouTube returns an age-verification challenge page or throttled player JavaScript.
   - When `yt-dlp` encountered this, it attempted internal signature/nsig deciphering and client switching. With `--socket-timeout 30` and `--retries 3`, the process hung awaiting network responses.
   - Although `run_command_with_timeout` enforced a 30-second cap, upon failure `metadata.rs` initiated a fallback loop across `["web_safari,tv_embedded", "tv_embedded"]`, where each retry had an independent 30-second watchdog.
   - **Result**: The UI remained trapped in `isFetching = true` for up to **90 cumulative seconds**, appearing completely unresponsive to the user.

2. **Why the WebView Login Window Popped Up, Played for a Second, and Closed**:
   - In `src-tauri/src/auth.rs`, `open_in_app_login` initialized a WebView2 window navigating directly to the user's video URL instead of a clean login landing page.
   - When the media page loaded, the browser engine began rendering the page and buffering media (playing for ~1 second).
   - Simultaneously, a background Tokio monitor polled `has_auth_session_cookies` every 1,500ms.
   - Because `has_auth_session_cookies` checked simply for the existence of hardcoded cookie names like `SID`, `SSID`, or `HSID` on `.google.com`, it returned `true` prematurely if the user had an existing non-age-verified Google profile, a partial account session, or consent tokens.
   - Upon matching, the background monitor waited a hardcoded 600ms and abruptly executed `win_for_monitor.close()`.
   - **Result**: The window was terminated mid-playback right in front of the user while they were trying to verify their age or watch the video, before Google could finalize its post-login OAuth redirects.

3. **Why Cookies Failed to Pass Back to the Metadata Engine**:
   - **Premature Lifecycle Destruction**: Google authentication requires cross-domain redirect handshakes: `accounts.google.com` ➔ `accounts.youtube.com` ➔ `youtube.com/set_cookie`. By closing the window prematurely, essential `.youtube.com` session tokens were never finalized.
   - **Post-Mortem COM Interop Failure**: In `auth.rs`, the window event handler listened for `WindowEvent::CloseRequested` and `WindowEvent::Destroyed`. It spawned an async task that slept for 150ms before calling `win_clone.cookies()`. On Windows WebView2, once the window handle is destroyed, the COM `ICoreWebView2CookieManager` interface is immediately invalidated. Consequently, `win_clone.cookies()` failed or returned an empty vector.
   - **False Expiration Loop**: `metadata.rs` interpreted the resulting 403 error as `AUTH_EXPIRED`, emitting an event that prompted the frontend to restart the broken authentication cycle.

---

## 2. Phase 0: Feasibility Spike (Mandatory Gate)

> [!IMPORTANT]
> **Hard Dependency Gate**: **Nothing else in this specification starts until all results of Phase 0 are recorded and verified.** No code modifications or architecture transitions may proceed past planning until these manual validation steps have succeeded.

The engineering team must execute the following manual tests on a clean Windows 11 machine and record the findings in a new file `docs/SPIKE_RESULTS.md`:

### Step 0.1: Google Sign-In Inside WebView2
- **Objective**: Verify whether Google's anti-embedded-webview security blocks login inside our Tauri v2 WebView2 instance.
- **Action**: Launch the in-app login window navigating strictly to `https://accounts.google.com/ServiceLogin?service=youtube`. Attempt to sign in with a standard Google account.
- **Verification**: Confirm that Google does not reject the session with `"This browser or app may not be secure"` (`disallowed_useragent`). If rejected, determine the minimal custom User-Agent string or Chrome enterprise policy emulation flag required to allow clean authentication.

### Step 0.2: Command-Line Cookie Export & Extraction Probe
- **Objective**: Verify that cookies exported from WebView2 enable the bundled `yt-dlp` executable to extract an age-restricted video.
- **Action**:
  1. Complete authentication in WebView2.
  2. Export the captured Netscape cookie jar to a file `test_cookies.txt`.
  3. Execute the bundled sidecar binary directly from PowerShell:
     ```powershell
     .\src-tauri\bin\yt-dlp-x86_64-pc-windows-msvc.exe --cookies test_cookies.txt --dump-single-json --no-playlist <AGE_RESTRICTED_URL>
     ```
- **Verification**: Confirm that `yt-dlp` returns exit code 0 and outputs full JSON containing video formats (1080p, 720p, etc.) without prompting for age verification.

### Step 0.3: Bundled Client Arguments Benchmark
- **Objective**: Identify which `player_client` extractor arguments succeed with the currently bundled `yt-dlp` binary on age-restricted content.
- **Action**: Test the bundled binary against age-restricted test URLs using each candidate client argument:
  - `--extractor-args "youtube:player_client=web"`
  - `--extractor-args "youtube:player_client=web_safari"`
  - `--extractor-args "youtube:player_client=tv_embedded"`
  - `--extractor-args "youtube:player_client=ios"`
  - `--extractor-args "youtube:player_client=android"`
- **Verification**: Document which client arguments produce valid format lists and which trigger bot-detection, format downgrades, or 403 errors.

### Step 0.4: JavaScript Runtime Verification on a Clean Windows 11 Machine
- **Objective**: Determine how JavaScript execution (required for nsig deciphering) behaves on a clean Windows machine without Node.js installed on the system `PATH`.
- **Action**:
  1. On a clean Windows 11 sandbox or VM without Node.js, execute the bundled `yt-dlp` binary with `--dump-single-json` on a newly uploaded YouTube video.
  2. Observe whether `yt-dlp` warns about missing JS runtimes or falls back to an internal engine.
- **Verification**: Determine whether Devizee Lite must bundle a lightweight JS runtime (e.g., QuickJS or a portable Node.js executable) or whether `yt-dlp`'s internal fallbacks are sufficient.

---

## 3. Goals and Non-Goals

### 3.1 Goals
- **Strict 15-Second Watchdog Cap**: Enforce an aggregate 15-second hard cap on metadata inspection for any single URL. If a platform stalls, the status transitions to an explicit "unknown" state with plain-English guidance.
- **Probe-Verified In-App WebView2 Auth**: The sign-in window opens the site's sign-in page (never the video URL). Captures all cookies for the site's domains. A session is marked "signed in" **only when a background probe of the pending URL succeeds**. If the probe fails, the window remains open with an explanation.
- **Secure Cookie Storage via Windows DPAPI**: Encrypt all stored Netscape cookie jars at rest using the Windows Data Protection API (`CryptProtectData`), tied to the current Windows user login. Decrypt only into ephemeral per-task copies.
- **Multi-Platform Coverage**: Provide unified authentication and age-restriction resolution for YouTube, TikTok, Instagram, Twitter/X, Dailymotion, Reddit, Coursera, Udemy, Vimeo, and Twitch. (All per-site details are marked "to verify" pending Phase 0 confirmation).
- **Independent Dual-Axis State Architecture**: Decouple format extraction status from inline video preview playback (Test M2-05 belongs strictly to preview).
- **Zero Developer Jargon**: All user-facing error dialogs and notifications must use plain, reassuring, non-technical English. Terms like `HTTP 403`, `DPAPI`, `nsig`, `JSON parse error`, and `yt-dlp` are strictly banned from UI copy.

### 3.2 Non-Goals
- **DRM Bypass (Widevine / PlayReady)**: Devizee Lite strictly respects digital rights management. Subscription streaming services employing hardware-level DRM (Netflix, Disney+, Spotify, Hulu, Apple TV+, Amazon Prime Video) will be detected immediately and rejected with an educational explanation.
- **Credential Storage**: Devizee Lite will **never** store, inspect, or log user passwords, MFA codes, or security keys. Authentication occurs entirely within the sandboxed WebView2 engine; Devizee Lite only extracts HTTP session cookies.
- **Automated CAPTCHA Solving**: The application will not use headless automated solvers or third-party CAPTCHA-breaking services. Any challenge presented by a platform must be solved interactively by the user inside the secure WebView2 window.
- **Direct Database Tampering of Local Browsers**: Devizee Lite will not attempt to read locked SQLite databases of running browsers (e.g. Chrome/Edge) using risky memory injections or shadow copies. Users authenticate directly via Devizee's isolated in-app session.

---

## 4. Independent Dual-Axis State Machines & Timeouts

The application lifecycle for media inspection is partitioned into two orthogonal, independent state machines:
1. **Extraction State**: Manages URL inspection, metadata probing, cookie verification, and download readiness.
2. **Preview State**: Manages inline playback inside the dashboard (Test M2-05 belongs strictly here).

```
┌─────────────────────────────────────────────────────────┐
│                     USER PASTES URL                     │
└────────────┬───────────────────────────────┬────────────┘
             │                               │
             ▼                               ▼
┌─────────────────────────┐     ┌─────────────────────────┐
│     EXTRACTION AXIS     │     │      PREVIEW AXIS       │
│  (Formats & Downloads)  │     │   (Inline Dashboard)    │
│                         │     │                         │
│ • Idle                  │     │ • PreviewIdle           │
│ • FastProbing           │     │ • StreamLoading         │
│ • MetadataProbing (15s) │     │ • StreamActive          │
│ • MetadataSuccess       │     │ • PreviewRestricted     │
│ • AuthRequired          │     │   (M2-05 Reassurance)   │
│ • TimeoutUnknown        │     │ • PreviewUnsupported    │
└─────────────────────────┘     └─────────────────────────┘
```

### 4.1 Axis 1: Extraction State Machine

```mermaid
stateDiagram-v2
    [*] --> Idle

    Idle --> FastProbing: User Pastes URL / Submits
    
    state FastProbing {
        [*] --> FastUrlParse
        FastUrlParse --> RenderInstantPlaceholders: Display Estimated Format Pills
    }

    FastProbing --> MetadataProbing: Launch Engine Probe (Max 15s)

    state MetadataProbing {
        [*] --> PrimaryClientAttempt
        PrimaryClientAttempt --> MetadataSuccess: Valid JSON Received
        PrimaryClientAttempt --> FallbackClientAttempt: Age-Gate / Challenge Encountered
        FallbackClientAttempt --> MetadataSuccess: Client Fallback OK
        FallbackClientAttempt --> AuthRequired: "Sign in to confirm age" / 403
        FallbackClientAttempt --> TimeoutUnknown: 15.0s Watchdog Expires
    }

    MetadataProbing --> MetadataSuccess: Extraction Complete
    MetadataProbing --> AuthRequired: Login / Age Verification Required
    MetadataProbing --> TimeoutUnknown: Probe Timed Out (15s Cap)

    state AuthRequired {
        [*] --> PromptSignInDialog: Warn to Use Secondary Account
        PromptSignInDialog --> WebViewAuthActive: User Clicks "Sign In"
        PromptSignInDialog --> Idle: User Cancels
    }

    state WebViewAuthActive {
        [*] --> OpenSiteLoginPage: Strict Sign-In URL (Never Video URL)
        OpenSiteLoginPage --> CaptureAllCookies: User Authenticates in Window
        CaptureAllCookies --> VerificationProbe: User Clicks "I'm Done" / Auto-Settle
        VerificationProbe --> MetadataSuccess: Probe on Pending URL Succeeds
        VerificationProbe --> AuthFailedKeepOpen: Probe Fails (Underage / Unverified)
        AuthFailedKeepOpen --> CaptureAllCookies: Display In-Window Guidance
    }

    WebViewAuthActive --> MetadataSuccess: Probe Succeeds
    WebViewAuthActive --> Idle: Window Closed Without Auth

    MetadataSuccess --> ReadyForDownload: Formats Confirmed
    TimeoutUnknown --> ReadyForDownloadWithWarning: Unknown Format State

    ReadyForDownload --> Downloading: User Clicks Download
    ReadyForDownloadWithWarning --> Downloading: User Clicks Download

    Downloading --> [*]
```

#### Extraction State Definitions:
- **`Idle`**: Awaiting user input.
- **`FastProbing`**: Instant URL parser runs in $\le 150\text{ms}$, rendering estimated format pills (`1080p`, `720p`, `4K`, `MP3`) immediately to eliminate false UI slowness.
- **`MetadataProbing`**: Process watchdog spawns `yt-dlp` with an exact **15.0-second hard cap**.
- **`MetadataSuccess`**: Probe succeeded. Exact formats, titles, and resolutions are unlocked.
- **`AuthRequired`**: The platform demands user authentication or age confirmation.
- **`TimeoutUnknown`**: The 15-second cap expired. **This state is explicitly "unknown", not "offline-ready".** The UI copy reflects that the platform took too long to respond, format tiers could not be verified, and downloading may be attempted with generic best-quality settings.
- **`WebViewAuthActive`**: In-app sign-in window is open at the site's sign-in URL. Captures all domain cookies and executes the verification probe.

### 4.2 Axis 2: Preview State Machine (Test M2-05)

The preview axis operates concurrently with and independently of the extraction axis. A preview restriction never stalls, blocks, or invalidates format extraction.

```mermaid
stateDiagram-v2
    [*] --> PreviewIdle

    PreviewIdle --> StreamLoading: Media Selected / Autoplay Triggered

    state StreamLoading {
        [*] --> CheckPreviewPolicy
        CheckPreviewPolicy --> StreamActive: Direct Stream URL Obtained
        CheckPreviewPolicy --> PreviewRestricted: Platform Gated (YouTube Err 150 / 403)
        CheckPreviewPolicy --> PreviewUnsupported: Audio-Only / Unsupported Embed
    }

    StreamActive --> PreviewIdle: User Pauses / Closes Card
    
    state PreviewRestricted {
        [*] --> RenderM205Banner: Display Reassuring Offline Notice
    }

    PreviewRestricted --> PreviewIdle: User Changes Link
```

#### Preview State Definitions & Test M2-05 Contract:
- **`PreviewIdle`**: No inline preview currently requested.
- **`StreamLoading`**: Requesting fast inline stream URL via `get_video_stream_url`.
- **`StreamActive`**: Video renders and plays in the dashboard preview card.
- **`PreviewRestricted` (Test M2-05)**: Triggered when the platform blocks inline iframe/browser embedding (e.g. YouTube error 150/403 on age-gated videos).
  - **Contract**: The UI **must not** display an error dialog or mark extraction as failed.
  - **UI Presentation**: Displays a clean, reassuring notice banner:
    > *"Direct preview is restricted by the platform, but offline download will work. Download below to watch in Multimedia Hub."*
  - **Resolution Pills**: Format selection pills remain 100% active and clickable.
- **`PreviewUnsupported`**: Stream cannot be previewed (e.g., pure muxed audio or private media).

---

## 5. In-App WebView2 Authentication Rules

### 5.1 Strict Sign-In Navigation Rule
- **The sign-in window opens the site's sign-in page, NEVER the video URL.**
- Navigating to the video URL was the direct cause of the bug where the video played for 1 second before closing.
- By loading dedicated login landing pages (e.g., `https://accounts.google.com/ServiceLogin?service=youtube`), media playback cannot occur during authentication.

### 5.2 Cookie Capture & Verification Rule
- **Capture All Cookies**: The system does **not** rely on checking specific hardcoded cookie names (`SID`, `SSID`, etc.). Devizee Lite captures **all** cookies set across the platform's root domain and subdomains.
- **Verification Definition**: A session is defined as "signed in" **if and only if an engine probe of the user's pending URL succeeds** using the freshly captured cookies.
- **Failure Handling**: If the verification probe fails (e.g., account is under 18, account is not age-verified, or login was incomplete), **the sign-in window remains open**, and a clear plain-English explanation is displayed inside the window header informing the user what is missing.

### 5.3 Warning Recommending a Secondary Account
Before the sign-in window opens, the user is presented with this clear advisory:

> **Recommended: Use a Secondary Account**  
> We recommend signing in with an alternative or secondary account rather than your primary personal account. Platforms may occasionally flag or rate-limit accounts associated with third-party tools or high-frequency downloaders.

---

## 6. Edge Cases & Queue Behavior

### 6.1 Restricted Items in Batch Queue & Playlists
- When parsing a playlist or batch import containing age-restricted or login-gated items:
  - The restricted item is marked with an amber badge: `Login Required`.
  - The batch/playlist **does not stall or fail**. Processing continues unimpeded for all public items.
  - Clicking the item's badge opens the sign-in flow for that platform. Once authenticated, the item automatically re-probes and transitions to `Ready`.

### 6.2 Queued Downloads When Session Expires Mid-Job
- If a session expires while downloads are active or queued in the background (platform returns 401/403):
  - The active download and any subsequent tasks for that platform are **automatically paused**.
  - Download temporary files (`.part` files) are preserved intact.
  - The tray icon displays an amber indicator, and the UI surfaces a notification: *"Your session expired. Click to re-authenticate and resume your downloads."*
  - Once the user re-authenticates and the probe succeeds, the queue **automatically resumes from where it paused**.

### 6.3 Adult Account That Is Not Age-Verified
- In several jurisdictions (e.g., EU, UK, Australia), platforms require explicit age proof (credit card or government ID verification) even if the Google/platform account profile indicates an age over 18.
- If an unverified adult account attempts to access gated media:
  - The verification probe fails with an age-verification challenge.
  - The sign-in window remains open and displays:
    > *"This video requires one-time age verification on the platform (credit card or ID). Please complete verification in the window to continue."*
  - Once the user completes the platform's verification prompt in WebView2, clicking "I'm Done" re-runs the probe and succeeds.

---

## 7. Platform Coverage Architecture

> [!NOTE]
> Every per-site detail below is classified as **(to verify)** until verified and confirmed in **Phase 0**.

```
┌─────────────────────────────────────────────────────────────────────────────┐
│                       Devizee Lite Multi-Platform Core                      │
└───────┬──────────────┬──────────────┬──────────────┬──────────────┬─────────┘
        │              │              │              │              │
        ▼              ▼              ▼              ▼              ▼
   ┌─────────┐    ┌─────────┐    ┌─────────┐    ┌─────────┐    ┌─────────┐
   │ YouTube │    │ TikTok  │    │Instagram│    │Twitter/X│    │ Dailym. │
   └────┬────┘    └────┬────┘    └────┬────┘    └────┬────┘    └────┬────┘
        │              │              │              │              │
        ▼              ▼              ▼              ▼              ▼
   (To Verify)    (To Verify)    (To Verify)    (To Verify)    (To Verify)
```

### 7.1 YouTube (`youtube.com`, `youtu.be`) — *(To Verify)*
- **Sign-In URL**: `https://accounts.google.com/ServiceLogin?service=youtube&continue=https://www.youtube.com/` *(to verify)*
- **Domain Coverage**: Capture all cookies for `.google.com`, `.youtube.com`, and subdomains.
- **Client Fallback Chain**: Benchmark in Phase 0 across `web`, `web_safari`, and `tv_embedded`.
- **Verification Rule**: Probe pending URL. Must return exit code 0 with populated format array.

### 7.2 TikTok (`tiktok.com`) — *(To Verify)*
- **Sign-In URL**: `https://www.tiktok.com/login` *(to verify)*
- **Domain Coverage**: Capture all cookies for `.tiktok.com`.
- **Muxed Audio Guarantee**: When audio-only is requested, pass `-x --audio-format {ext}` ensuring audio extraction from muxed MP4 streams *(to verify)*.

### 7.3 Instagram (`instagram.com`) — *(To Verify)*
- **Sign-In URL**: `https://www.instagram.com/accounts/login/` *(to verify)*
- **Domain Coverage**: Capture all cookies for `.instagram.com`.
- **Login Wall Handling**: Intercept Instagram login redirects on Reels and prompt in-app session *(to verify)*.

### 7.4 Twitter / X (`x.com`, `twitter.com`) — *(To Verify)*
- **Sign-In URL**: `https://x.com/i/flow/login` *(to verify)*
- **Domain Coverage**: Capture all cookies for `.x.com` and `.twitter.com`.
- **Sensitive Media**: Verify that authenticated cookies unlock sensitive/age-gated media *(to verify)*.

### 7.5 Dailymotion (`dailymotion.com`) — *(To Verify)*
- **Sign-In URL**: `https://www.dailymotion.com/signin` *(to verify)*
- **Domain Coverage**: Capture all cookies for `.dailymotion.com`.
- **Family Filter**: Inject `ff=off` into the jar upon user age confirmation *(to verify)*.

### 7.6 Educational & Creator Platforms (Coursera, Udemy, Patreon) — *(To Verify)*
- **Coursera**: `https://www.coursera.org/?authMode=login` *(to verify)*
- **Udemy**: `https://www.udemy.com/join/login-popup/` *(to verify)*
- **Patreon**: `https://www.patreon.com/login` *(to verify)*
- Handled via universal domain cookie capture + probe verification.

---

## 8. Cookie Storage Security & Privacy Architecture

### 8.1 Cryptographic Storage via Windows DPAPI

To protect stored credentials against offline extraction, cookie jars are encrypted at rest using the Windows Data Protection API (DPAPI).

```
[In-App WebView2 Memory]
           │
           ▼
[All Domain Cookies Captured]
           │
           ▼
[Netscape HTTP Cookie Formatter]
           │
           ▼
[Windows DPAPI: CryptProtectData] ◄── User Account Context
           │
           ▼
[%LOCALAPPDATA%\Devizee\vault\<site>.enc] (Encrypted on Disk)
```

#### Security Boundary Limitations & Guarantees:
1. **Scope of DPAPI**: DPAPI encrypts data using keys derived from the user's Windows login credentials. It protects data against offline disk theft or other Windows user accounts on the same machine.
2. **Threat Model Clarification**: **DPAPI is not hardware-backed and does not protect against malware running under the same user account.** Any process running under the user's active session token has the ability to invoke `CryptUnprotectData`.
3. **Per-Download Ephemeral Temp Copies**:
   - Each download task gets its **own independent ephemeral copy** of the decrypted cookie jar staged in its job-isolated folder (`%LOCALAPPDATA%\Devizee\temp\<task_id>\cookies.txt`).
   - Concurrent downloads never share a single cookie file, preventing Windows file-lock collisions.
4. **Write-Back on Download Completion**:
   - `yt-dlp` updates session cookies and visitor tokens during execution.
   - Upon process completion, the updated cookie file is **read back and re-encrypted into the vault** before the temporary copy is deleted.
5. **Deletion**:
   - Once re-encrypted or upon job termination, the temporary cookie file is **deleted** immediately.

### 8.2 Strict Allowlist Logging Architecture

Under no circumstances may session tokens, cookies, auth headers, or cookie file paths appear in application logs or diagnostics exports.

- **Cookie Path Masking**: The path to any cookie file is never logged. Process invocations are logged with `--cookies "[MANAGED_VAULT]"`.
- **Diagnostic Allowlist**: The diagnostics export module enforces a strict **allowlist** of permitted fields:
  - `app_version` (string)
  - `os_version` (string)
  - `platform` (string)
  - `error_category` (enum: `AUTH_REQUIRED`, `NETWORK_TIMEOUT`, etc.)
  - `target_domain` (sanitized domain name only, e.g. `youtube.com`)
  - All query parameters, file paths, headers, and stdout/stderr raw dumps are omitted from diagnostics.

### 8.3 Account Removal Contract
When a user clicks **Remove Account** or **Sign Out** in Settings:
1. The encrypted vault file `%LOCALAPPDATA%\Devizee\vault\<site>.enc` is **deleted**.
2. The specific site's WebView2 profile directory (`%LOCALAPPDATA%\Devizee\webview_profiles\<site>\`) is **completely deleted** from disk.
3. In-memory session references are dropped.
4. An `auth-session-updated` event is broadcast to immediately update all UI views.

---

## 9. Plain-English User Error Messages & UX Copy

Devizee Lite enforces a strict **Zero Developer Jargon** policy. Technical error messages are intercepted and translated into clear, reassuring, non-technical English.

| Internal Engine Error / Code | Banned Technical Output | Standardized Plain-English User Copy | Visual Context / Icon |
| :--- | :--- | :--- | :--- |
| `AUTH_REQUIRED` (Age Restriction) | `ERROR: Sign in to confirm your age. This video may be inappropriate.` | **"This video is age-restricted by the platform. Sign in to unlock and download."** | Reassuring Amber Banner • Key Icon |
| `AUTH_EXPIRED` (Stale Cookies) | `HTTP Error 401: Unauthorized / Expired SAPISID cookie` | **"Your saved session has expired. Please sign in again to keep downloading private or age-restricted content."** | Info Toast • Refresh Icon |
| `PREVIEW_RESTRICTED` (Test M2-05) | `Video unavailable: Playback on other websites has been disabled by the owner.` | **"Direct preview is restricted by the platform, but offline download will work. Download below to watch in Multimedia Hub."** | Clean Blue Notice Banner • Download Icon |
| `TIMEOUT_UNKNOWN` (15s Watchdog) | `socket.timeout: The read operation timed out after 15 seconds` | **"The platform took too long to respond. The media details could not be verified. You can still attempt to download, but format and quality options cannot be guaranteed."** | Yellow Status Pill • Clock Icon |
| `UNDERAGE_ACCOUNT` | `User is under 18 years old. Cannot bypass age gate.` | **"The account you signed into is registered as under 18. Please sign in with an adult account."** | Informative Dialog • User Icon |
| `UNVERIFIED_ADULT` | `Age verification required: Credit card or ID challenge presented.` | **"This video requires one-time age verification on the platform (credit card or ID). Please complete verification in the sign-in window to continue."** | Actionable Modal • Shield Icon |
| `DRM_PROTECTED` (Streaming Services) | `This video is protected by DRM (Widevine / PlayReady encryption).` | **"This media is protected by copyright encryption from subscription streaming services and cannot be saved."** | Educational Modal • Shield Icon |
| `GEO_BLOCKED` | `HTTP Error 403: Geo-restricted content / Video not available in your country` | **"This video is not available in your region due to restrictions set by the creator."** | Neutral Alert • Globe Icon |
| `PRIVATE_MEDIA` | `ERROR: Private video. Sign in if you've been granted access to this video.` | **"This video is marked private or has been removed by the creator."** | Subtle Red Card • Lock Icon |
| `ENGINE_UPDATE_NEEDED`| `nsig extraction failed: You may need to update yt-dlp` | **"The video platform recently updated its format. A one-click engine update is ready in Settings."** | Settings Action Card • Sparkles Icon |

---

## 10. Comprehensive Test Matrix (Including Test M2-05)

| Test ID | Category | Objective & Conditions | Execution Steps | Expected Outcome | Pass / Fail Criteria |
| :--- | :--- | :--- | :--- | :--- | :--- |
| **M2-05** | **Preview / UX** | **Verify Stream Offline Warning Banner & Age-Restricted Offline Download Fallback** | 1. Paste age-restricted URL in Dashboard search bar.<br>2. Observe metadata probing.<br>3. Verify inline video preview area.<br>4. Inspect format selector pills.<br>5. Click **1080p (Full HD)** download button. | • UI never hangs or freezes (max 15s cap).<br>• Instead of an error dialog, preview displays clean banner: *"Direct preview is restricted by the platform, but offline download will work. Download below to watch in Multimedia Hub."*<br>• Resolution pills remain clickable.<br>• Download starts and queues properly. | **PASS**: Zero technical error dialogs; offline notice visible; download initiates cleanly. |
| **AUTH-01** | **Cold Start Guest** | Age-restricted video pasted with zero existing sessions | 1. Clear all saved sessions.<br>2. Paste adult-gated YouTube URL.<br>3. Await inspection response. | Engine detects age restriction within 8s; surfaces Amber Sign In prompt; format pills show estimated sizes immediately. | **PASS**: No unhandled crash; prompt appears cleanly within 8 seconds. |
| **AUTH-02** | **WebView Handshake** | User logs into Google in WebView | 1. Click "Sign In" (observe secondary account warning).<br>2. Window opens to Google sign-in page (never video).<br>3. Complete auth & click "I'm Done". | System captures all domain cookies; runs verification probe on pending URL; probe succeeds; writes DPAPI vault. | **PASS**: Encrypted `.enc` created; probe passes; window closes; format pills unlocked. |
| **AUTH-03** | **Under-18 Account** | User logs in with underage profile | 1. Sign in with an account registered under 18.<br>2. System executes verification probe. | Probe fails; window remains open; header explains account is under 18; prompts user to switch account. | **PASS**: Window stays open; clear guidance displayed; zero crash. |
| **AUTH-04** | **Unverified Adult** | Adult account requiring ID/credit card check | 1. Sign in with account lacking regional age proof.<br>2. Probe encounters verification challenge. | Window remains open; displays guidance to complete ID verification in WebView. | **PASS**: Window stays open; user can complete ID check. |
| **AUTH-05** | **15s Watchdog Cap** | Slow / hung network connection during probing | 1. Simulate dropped packets on yt-dlp child process.<br>2. Measure time until UI recovers. | Watchdog terminates process at exactly 15.0s; transitions to `TimeoutUnknown`; displays plain-English timeout notice. | **PASS**: UI responds in $\le 15.1\text{s}$; status shows unknown timeout. |
| **AUTH-06** | **Batch Partial Auth** | 50-item playlist containing 2 age-restricted items | 1. Import playlist containing gated items.<br>2. Observe queue initialization. | 48 items show Ready; 2 items show Amber Login Required badge; batch is not stalled; public items download cleanly. | **PASS**: Batch proceeds; restricted items flagged individually. |
| **AUTH-07** | **Queue Expiry Pause** | Session expires mid-download | 1. Invalidate cookies during active 5-item download queue.<br>2. Observe task behavior. | Active task pauses; `.part` file preserved; UI notifies user to re-sign in; upon auth, task resumes seamlessly. | **PASS**: No file corruption; smooth pause/resume cycle. |
| **AUTH-08** | **DPAPI Isolation** | Verify encrypted storage & per-download temp copies | 1. Start two concurrent downloads for same site.<br>2. Inspect filesystem. | Each task runs with its own ephemeral temp cookie file; vault file is encrypted; temp files deleted on completion. | **PASS**: No file collisions; write-back updates vault. |
| **AUTH-09** | **Account Removal** | User clicks "Remove Account" in Settings | 1. Go to Settings > Accounts.<br>2. Click Remove on YouTube.<br>3. Inspect `%LOCALAPPDATA%\Devizee`. | Vault `.enc` deleted; WebView2 profile directory deleted; session cleared. | **PASS**: All session remnants and profile folders deleted. |
| **AUTH-10** | **Log Allowlist** | Diagnostic export while downloading private media | 1. Initiate authenticated download.<br>2. Generate diagnostic report.<br>3. Search for sensitive tokens and cookie paths. | Report contains only allowlisted fields; zero cookie paths, tokens, or raw stderr output. | **PASS**: Zero leakage of sensitive data. |

---

## 11. Open Questions & Technical Trade-offs

1. **WebView2 User Data Folder Isolation**:
   - *Architecture*: Each site uses a dedicated WebView2 `UserDataFolder` (`%LOCALAPPDATA%\Devizee\webview_profiles\<site>`). This ensures clean domain isolation, eliminates cross-site cookie contamination, and enables complete deletion on account removal.
2. **Session Freshness Verification**:
   - *Architecture*: Devizee avoids continuous background polling. Cookie validity is verified lazily (when the user requests media from that platform) via the URL probe mechanism.

---

## 12. Phased Implementation Roadmap

The implementation is structured strictly in sequential phases. No phase begins until the preceding phase is fully verified.

### Phase 0: Feasibility Spike
- Execute manual steps 0.1 through 0.4 on clean Windows 11 machine.
- Verify Google login in WebView2, command-line cookie extraction with bundled `yt-dlp`, client arguments benchmark, and JS runtime availability.
- Record findings in `docs/SPIKE_RESULTS.md`.
- **Gate**: Phase 1 begins only after Phase 0 results are verified.

### Phase 1: The Encrypted Cookie Vault
- Implement Windows DPAPI encryption/decryption in Rust (`windows-sys`).
- Implement per-download ephemeral cookie copying in task directories.
- Implement post-download write-back of updated cookies into the vault before temp deletion.
- Implement strict allowlist logging and account removal profile deletion.

### Phase 2: In-App Sign-In Flow & Verification Probe
- Update `open_in_app_login` to navigate strictly to preconfigured site sign-in URLs (never video URLs).
- Enable persistent WebView2 sessions (remove incognito) so user account sessions stay logged in across restarts.
- Implement background login session detector that automatically captures cookies and cleanly auto-closes the login window upon detecting valid platform session tokens.
- Implement cross-domain cookie merging in `write_netscape_cookies` to retain both `.google.com` and `.youtube.com` tokens.
- Add the secondary account recommendation warning dialog.
- Implement capture and merging of all domain cookies.
- Implement probe verification on the user's pending URL with Node.js runtime and extractor argument compatibility.
- Implement `open_in_browser` backend command and `opener:allow-open-url` permission to guarantee reliable external browser launches.
- Implement keep-window-open logic when the probe fails (underage, unverified, or incomplete login).

### Phase 3: Engine Timeout & Process Watchdog
- Implement the strict 15.0-second hard cap in `run_command_with_timeout` for metadata probing.
- Transition 15s timeouts to the `TimeoutUnknown` state with plain-English UI messaging.
- Implement client fallback arguments determined by Phase 0 benchmark.
- Implement queue pause-and-resume logic for session expiration and batch queue item isolation.

### Phase 4: User Experience, Reassuring Fallbacks & Test M2-05
- Implement the independent preview state machine.
- Implement the Test M2-05 reassuring offline download banner when inline streaming is restricted.
- Verify format pill stability and instant placeholder generation.
- Execute full test matrix (Tests M2-05 and AUTH-01 through AUTH-10).

---
*End of Specification — `docs/AUTH_AND_AGE_RESTRICTION_SPEC.md`*
