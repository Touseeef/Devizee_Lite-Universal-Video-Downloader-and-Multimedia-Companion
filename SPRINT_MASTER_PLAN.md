# Devizee Lite: Hardened Sprint Master Plan (v4)

> **Scope**: Desktop app (Tauri v2, Rust, React 19, TypeScript). Windows 11.
> **Cardinal Rules**:
> 1. **ZERO UNINTENDED FEATURE REMOVALS**: Every existing capability (audio waveforms, trimming, shortcuts, formats, notifications, themes) must be preserved. Code refactoring must only enhance and fix; never silently drop functionality.
> 2. **EXTENSION FROZEN & PROTECTED**: `devizee-extension/` is 100% untouched. The loopback bridge server (`127.0.0.1:42421`), routes, tokens, and payloads in `src-tauri/src/bridge.rs` remain byte-for-byte compatible.
> 3. **ALL 4 THEMES VERIFIED**: Every UI addition must render correctly with active contrast across **Signature**, **OLED**, **Frost** (light), and **Daylight**.
> 4. **PURE ICONS, NO HARDCODED EMOJIS**: Use Lucide React icons (`<Folder />`, `<Info />`, `<Sparkles />`, etc.) instead of unicode emojis in strings.

---

## 1. IPC & State Interface Contract (Phase 1 ↔ Frontend)

To ensure separate sessions or chats never hallucinate mismatched parameter names, types, or error codes, the contract below is the **single source of truth**:

### 1.1 Tauri IPC Commands & Signatures

```rust
// In src-tauri/src/metadata.rs
#[tauri::command]
pub async fn fetch_video_info(
    url: String,
    cookies_from_browser: Option<String>,
    allow_insecure_ssl: bool,
    app: tauri::AppHandle,
) -> Result<VideoInfo, String>

// In src-tauri/src/download.rs
#[tauri::command]
pub async fn start_download(
    taskId: String,
    url: String,
    title: String,
    formatId: String,
    formatLabel: String,
    isAudioOnly: bool,
    ext: String,
    baseDir: String,
    videoDir: String,
    audioDir: String,
    docsDir: Option<String>,
    compDir: Option<String>,
    progDir: Option<String>,
    tempDir: Option<String>,
    speedLimit: Option<String>,
    proxy: Option<String>,
    customFlags: Option<String>,
    scanAntivirus: bool,
    downloadSections: Option<String>,
    estimatedSizeBytes: Option<u64>,
    downloadSubtitles: bool,
    subtitleLanguages: Option<String>,
    subtitlesInSubfolder: bool,
    subtitlesDir: Option<String>,
    allowInsecureSsl: bool,
    cookiesFromBrowser: Option<String>,
    app: tauri::AppHandle,
) -> Result<(), String>
```

### 1.2 Standardized Backend Error Prefix Contract
The frontend branches on these exact error prefixes:
- `AUTH_REQUIRED: <msg>`: Surfaced when authentication, account login, or age verification is needed. Triggers the in-app WebView login modal.
- `AUTH_EXPIRED: <msg>`: Surfaced when cookies have expired.
- `DRM_PROTECTED: <msg>`: Hardware Widevine/PlayReady stream (Netflix/Disney+).
- `PREVIEW_RESTRICTED: <msg>`: Platform allows offline download but aggressively blocks inline iframe/browser streaming. Triggers the reassuring offline download banner.

### 1.3 TypeScript Shared Structures (`src/types/index.ts`)

```typescript
export interface FormatOption {
  format_id: string;
  label: string;
  ext: string;
  is_audio_only: boolean;
  resolution?: string | null;
  filesize_approx?: number | null;
  is_highest_available?: boolean;
  is_available?: boolean;
}

export interface VideoInfo {
  id: string;
  title: string;
  url: string;
  thumbnail: string;
  duration?: number;
  duration_string?: string;
  uploader?: string;
  video_formats: FormatOption[];
  audio_formats: FormatOption[];
  formats: FormatOption[];
  has_subtitles?: boolean;
  subtitle_languages?: string[];
  chapters?: Chapter[];
  preview_restricted?: boolean;
}

export interface BatchItem {
  id: string;
  url: string;
  title: string;
  thumbnail?: string;
  duration_string?: string;
  site?: string;
  format: FormatOption;
  status: "ready" | "queued" | "downloading" | "completed" | "error";
  percent?: number;
  speed?: string;
  eta?: string;
  file_size?: number;
  metadataError?: boolean;
}
```

---

## 2. Phased Implementation Architecture

```mermaid
flowchart TD
    M1["Milestone 1: Rust Backend Engine (src-tauri)"] --> M2["Milestone 2: Hero Dashboard & Unified Destination (VideoCard, App)"]
    M2 --> M3["Milestone 3: Trimmer Dual-Slider, Sidebar Mini-Player & App Shell"]
    M3 --> M4["Milestone 4: Batch/Playlist Parity, Duplicates & Multimedia Hub"]
```

---

## Milestone 1: Rust Backend Engine & Native IPC

**Files Touched Exclusively**:
- `src-tauri/src/auth.rs`
- `src-tauri/src/metadata.rs`
- `src-tauri/src/download.rs`
- `src-tauri/src/lib.rs`

### Deliverables:
1. **Multi-Site Cookie Extraction & Verification (`auth.rs`)**:
   - Write complete Netscape cookie jars with subdomain support (`.google.com`, `.youtube.com`, `tiktok.com`, `instagram.com`, `x.com`, `dailymotion.com`, etc.).
   - Include required session keys (`SID`, `SSID`, `HSID`, `SAPISID`, `__Secure-1PSID`, `LOGIN_INFO`).
   - Call WebView cookie extraction asynchronously on background threads to prevent Windows COM deadlocks.
   - Guard credentials: cookiejars remain in restricted app data, never logged in diagnostics, never exposed via telemetry.
2. **Age-Restricted Video Fallback Chain (`metadata.rs`, `download.rs`)**:
   - For age-gated media, implement an automated client fallback chain (`web_safari` → `tv_embedded` → `web`) using bundled yt-dlp arguments.
   - Never hardcode video IDs in application logic; keep test fixtures in tests only.
   - If a platform allows downloading but blocks browser embedding, return `PREVIEW_RESTRICTED: ...` so frontend displays the reassuring offline banner.
3. **Muxed Audio Extraction for TikTok, Dailymotion & X.com (`download.rs`)**:
   - When `isAudioOnly` is true, pass `bestaudio/best` paired with `-x --audio-format {ext}`.
   - Automatically extracts audio from platforms that only host muxed MP4 files without failing on missing audio streams.
4. **Subtitles Destination Guarantee & `%` Escaping (`download.rs`)**:
   - Escape `%` characters in directory paths to prevent yt-dlp template variable expansion failures.
   - Pass `-P "subtitle:{clean_subs_dir}"` ensuring subtitles reliably land in the custom folder for hero, playlist, and batch downloads.
5. **Per-Job Temp Isolation & Transient Auto-Retry (`download.rs`)**:
   - Stage temp files in job-isolated directory: `{download_dir}/.devizee_tmp/{task_id}/`.
   - On Windows, mark `.devizee_tmp` hidden with `attrib +h`.
   - On completion, clean up only `{task_id}` subfolder so concurrent downloads do not collide.
   - Implement exponential backoff retry for transient network errors only (not 403s, private videos, or disk-full).

### Quality Gate & Verification:
```powershell
cd src-tauri
cargo check
cargo clippy -- -D warnings
```

---

## Milestone 2: Hero Dashboard, Format Pills & Unified Destination

**Files Touched Exclusively**:
- `src/components/downloads/VideoCard.tsx`
- `src/App.tsx`

### Deliverables:
1. **Instant Rich Placeholder Resolutions (No False Slowness)**:
   - Render format pills immediately on URL paste:
     - Video: `1080p (Full HD)`, `720p (HD)`, `4K (Ultra HD)`, `Best Quality (Auto-Mux)`, `480p`, `360p`.
     - Audio: `MP3 (320 kbps)`, `M4A (256 kbps AAC)`, `FLAC (Lossless)`, `WAV (Uncompressed)`.
   - Calculate approximate sizes immediately from duration (e.g. `~89.7 MB`).
2. **Background Metadata Sync & MAX Badge**:
   - When BTS inspection finishes: update byte sizes, attach a prominent **MAX** / **BEST** badge on the highest available tier, and gray out unavailable tiers.
   - **Accessible Disabled State**: Use `disabled` + `aria-disabled="true"` with `opacity-35 cursor-not-allowed` *without* `pointer-events-none` so hover tooltips explaining `"Resolution unavailable for this media"` remain functional.
3. **Instant Click with Smart Fallback**:
   - If user clicks **4K** before probing completes and the source video only supports 1080p, automatically download in highest available and surface a toast:
     > *Selected 4K unavailable • Automatically downloading highest available: 1080p (Full HD)*
4. **Unified Destination Dropdown (Remove Separate Image 2 Button)**:
   - Remove the standalone `Location ▾` button from Image 2.
   - Consolidate into a single destination pill: clicking it (or its chevron) opens an integrated dropdown showing:
     - Default Destination (`settings.saveFolder`)
     - Recent 5 Destinations (persisted in history)
     - Music Folder (when audio mode is active) or Videos Folder
     - Browse New Folder... (native system picker)
   - Persist selection via `updateSetting("saveFolder", path)`.
5. **Stream Offline Warning Banner**:
   - When inline video preview is blocked by platform age restrictions (Image 3), show a clean reassuring banner using Lucide `<Info />`:
     > *Direct preview is restricted by the platform, but offline download will work. Download below to watch in Multimedia Hub.*

### Quality Gate & Verification:
```powershell
npm run build
```

---

## Milestone 3: Trimmer Dual-Slider, Sidebar Mini-Player & App Shell

**Files Touched Exclusively**:
- `src/components/downloads/TimeSegmentInput.tsx`
- `src/components/common/Sidebar.tsx`
- `src/App.tsx`
- `src/lib/i18n.ts`
- `src/status.ts`

### Deliverables:
1. **Video/Audio Trimmer UI Overhaul**:
   - Dual-handle visual timeline range slider with distinct Start and End drag handles and highlighted active range.
   - Floating timestamp readouts (`[MM:SS]`) above/below handles.
   - Click-to-edit stepper inputs with strict `[MM]:[SS]` masking and inline up/down steppers (plus mouse wheel & arrow key nudging).
2. **Sidebar Mini-Player & Cleanup**:
   - Remove redundant *"Active Status - No active downloads"* card near AUDIO OUTPUT in the sidebar.
   - Replace static waveform with sleek animated Mini-Player: track title, thumbnail, wave animation, Prev / Play-Pause / Next, slim progress bar.
   - Flow active playing track state from `MultimediaTab` through `App.tsx`'s `onNowPlayingChange`.
   - Navigates to active player on click; hides when already on the active player tab; collapses cleanly in mini-sidebar.
3. **App Shell Polish & i18n**:
   - Theater mode defaults to `false` (standard view).
   - Guided tooltip walkthrough for first-time users (single-click skip, persisted in `localStorage`).
   - Revoke existing audio preview blob when switching URLs to prevent ghost audio.
   - Complete missing translation keys for Arabic (`ar`) and Urdu (`ur`) in `src/lib/i18n.ts`.

### Quality Gate & Verification:
```powershell
npm run build
```

---

## Milestone 4: Batch/Playlist Parity, Duplicates & Multimedia Hub

**Files Touched Exclusively**:
- `src/components/downloads/BatchQueuePanel.tsx`
- `src/components/downloads/PlaylistPanel.tsx`
- `src/components/downloads/DuplicateDownloadDialog.tsx`
- `src/components/media/MultimediaTab.tsx`

### Deliverables:
1. **Batch Queue UI 100% Matched with Playlist UI**:
   - Adopt the exact row structure from `PlaylistPanel`: index number, thumbnail with duration badge, cleaned title.
   - Inline quick audio/video preview player (one active at a time to prevent audio overlap).
   - Status indicator per item: *Ready*, *Queued*, *Downloading (45%)*, *Completed*, *Failed*.
   - Bulk select/deselect checkbox and `"Selected: X / Y"` counter.
   - Batch actions: *Download Selected*, *Pause All*, *Remove Selected*.
   - Pagination (*Load More*) for large batches. Total estimated size pill (e.g. `~1.84 GB`).
2. **Universal Format Preset System (Both Playlist & Batch)**:
   - Global preset dropdowns for Video (`4K`, `1440p`, `1080p`, `720p`, `480p`, `360p`) and Audio (`MP3`, `M4A`, `FLAC`, `WAV`, `OPUS`).
   - Per-item inline dropdown on each row allowing individual overrides.
3. **Pasted URL Song Pinning (Move, Don't Duplicate)**:
   - For mix URLs (`&list=RD...&index=25`), reorder the hero song to index 0 with a highlighted **"Now Playing" / "Pasted Link"** badge without duplicating it in the download queue.
   - Clicking other playlist items does not reorder the list; highlights in place and plays.
4. **Multi-File Duplicate Dialog & Collective Actions**:
   - List *all* existing matching duplicate files on disk with paths and file sizes.
   - Collective batch action buttons: **Replace All** (prompts confirmation, replaces file), **Keep All** (keeps both with auto-renaming `(1)`), **Skip All**.
5. **Copy Diagnostics Button**:
   - Add "Copy Diagnostics" button in error dialogs with sanitized payload (app version, OS version, redacted error code, NO URLs/tokens/paths) + Reddit reporting link.
6. **Multimedia Hub Subtitle Engine & Dropdown Fixes**:
   - **Fix Menu Clipping (Image 5)**: Anchor the subtitle menu inside the player overlay container using `bottom-full mb-2 right-0` with `z-50` (not portaled to `document.body`) so it stays visible in fullscreen and standard modes without clipping.
   - **Subtitle Auto-Pickup**: Check for matching `.vtt` / `.srt` file in the folder. Auto-attach if found; disable button and prompt user if none exists.
   - **Fix Caption Freezing & Overlap**: Cleanly clear all cues, revoke previous blobs, and unmount previous tracks on track switch.
   - **Verify All 4 Themes**: Signature, OLED, Frost, Daylight.

### Quality Gate & Verification:
```powershell
cargo check
cargo clippy -- -D warnings
npm run build
```

---

## Commit Guidelines for Each Milestone

1. **Milestone 1**: `feat(backend): auth cookies, muxed audio, per-job temp, and retry`
2. **Milestone 2**: `feat(hero): instant resolution placeholders, unified destination, and stream warning`
3. **Milestone 3**: `feat(shell): dual trimmer slider, sidebar mini-player, and onboarding`
4. **Milestone 4**: `feat(ui): batch-playlist parity, duplicates dialog, and subtitle auto-pickup`
