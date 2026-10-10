# Devizee Lite: Consolidated Sprint Master Plan

> **Scope**: Desktop app (Tauri v2, Rust, React 19, TypeScript). Windows 11.
> **Strict Guardrails**:
> 1. **DO NOT TOUCH** `devizee-extension/` (Browser extension is working; zero changes).
> 2. Each phase is self-contained with strict file boundaries so it can be executed either in sequence or in separate chats without cross-session memory loss.
> 3. Verify on all 4 themes: **Signature**, **OLED**, **Frost**, and **Daylight**.

---

## Architecture Overview

```mermaid
flowchart TD
    subgraph Phase1["Phase 1: Rust Backend Engine (Isolated Chat / Pass)"]
        B1["src-tauri/src/auth.rs"]
        B2["src-tauri/src/metadata.rs"]
        B3["src-tauri/src/download.rs"]
        B4["src-tauri/src/lib.rs"]
    end

    subgraph Phase2["Phase 2: Hero Dashboard, Resolutions & Shell (Isolated Chat / Pass)"]
        F1["src/types/index.ts & src/lib/i18n.ts"]
        F2["src/components/downloads/VideoCard.tsx & TimeSegmentInput.tsx"]
        F3["src/components/common/Sidebar.tsx"]
        F4["src/App.tsx"]
    end

    subgraph Phase3["Phase 3: Batch/Playlist Parity, Duplicates & Multimedia Hub (Isolated Chat / Pass)"]
        F5["src/components/downloads/BatchQueuePanel.tsx"]
        F6["src/components/downloads/PlaylistPanel.tsx"]
        F7["src/components/downloads/DuplicateDownloadDialog.tsx"]
        F8["src/components/media/MultimediaTab.tsx"]
    end

    Phase1 --> Phase2 --> Phase3
```

---

## Phase 1: Rust Backend Engine & Native IPC

**Files Touched Exclusively**:
- `src-tauri/src/auth.rs`
- `src-tauri/src/metadata.rs`
- `src-tauri/src/download.rs`
- `src-tauri/src/lib.rs`

### Deliverables:
1. **Multi-Site Cookie Extraction & Verification (`auth.rs`)**:
   - Write complete Netscape cookie jars with subdomain support (`.google.com`, `.youtube.com`, `tiktok.com`, `instagram.com`, `x.com`, `dailymotion.com`, etc.).
   - Include required session keys (`SID`, `SSID`, `HSID`, `SAPISID`, `__Secure-1PSID`, `LOGIN_INFO`).
   - Prevent COM deadlocks during WebView cookie extraction on background threads.
2. **Age-Restricted Video Handling (`metadata.rs`, `download.rs`)**:
   - For age-gated media (e.g. `HFlmHY8QFiY`), pass `--extractor-args "youtube:player_client=ios,android,web_safari"` and cookies to bypass verification prompts.
   - If a platform strictly blocks direct browser streaming, capture a typed fallback so frontend can show the offline download banner.
3. **Muxed Audio Extraction for TikTok, Dailymotion & X.com (`download.rs`)**:
   - For platforms without standalone audio-only streams, use format selector `bestaudio/best[vcodec=none]/best` paired with `-x --audio-format {ext}`.
   - Eliminates format errors when downloading audio from platforms that only host muxed MP4 files.
4. **Subtitles Destination Guarantee (`download.rs`)**:
   - Enforce `-o "subtitle:{absolute_subs_dir}/%(title)s.%(ext)s"` with resolved absolute paths for all hero, playlist, and batch downloads.
5. **Auto-Retry & Temp Directory Cleanup (`download.rs`)**:
   - Staging temp directory `{download_dir}/.devizee_tmp/` marked hidden with `attrib +h` on Windows, deleted upon success.
   - Exponential backoff retry (up to 3 attempts) for batch queue transient network failures.

### Quality Gate & Verification:
```powershell
cd src-tauri
cargo check
cargo clippy -- -D warnings
```

---

## Phase 2: Hero Dashboard, Resolutions, Trimmer & Shell

**Files Touched Exclusively**:
- `src/types/index.ts`
- `src/lib/i18n.ts`
- `src/status.ts`
- `src/components/downloads/VideoCard.tsx`
- `src/components/downloads/TimeSegmentInput.tsx`
- `src/components/common/Sidebar.tsx`
- `src/App.tsx`

### Deliverables:
1. **Instant Rich Placeholder Resolutions (No False Slowness)**:
   - Immediately upon URL paste, render the full format cards:
     - Video: `1080p (Full HD)`, `720p (HD)`, `4K (Ultra HD)`, `Best Quality (Auto-Mux)`, `480p`, `360p`.
     - Audio: `MP3 (320 kbps)`, `M4A (256 kbps AAC)`, `FLAC (Lossless)`, `WAV (Uncompressed)`.
   - Calculate approximate sizes immediately from duration (e.g. `~89.7 MB`).
2. **Background Metadata Sync & MAX Badge**:
   - When behind-the-scenes (BTS) inspection finishes, seamlessly update byte sizes, gray out unavailable resolutions (`opacity-30 pointer-events-none`), and place a distinct **MAX** / **BEST** badge on the highest available tier.
3. **Instant Click with Smart Fallback**:
   - If user clicks **4K** before probing completes and the source video only supports up to 1080p, the download automatically picks the highest available tier and surfaces a toast:
     > *Selected 4K unavailable • Automatically downloading highest available: 1080p (Full HD)*
   - Same instant behavior applied to Audio extraction cards.
4. **Unified Destination Dropdown (Remove Separate Image 2 Button)**:
   - Remove the standalone `Location ▾` button.
   - Consolidate into a single destination pill: clicking it (or its chevron) opens an integrated dropdown showing:
     - **Default Destination** (`settings.saveFolder`)
     - **Recent 5 Destinations** (persisted in history)
     - **Music Folder** (when audio mode is active) or **Videos Folder**
     - **📂 Browse New Folder...** (native system picker)
   - Seamlessly persists via `updateSetting("saveFolder", path)`.
5. **Stream Offline Warning Banner**:
   - When inline video preview is blocked by platform age restrictions, show a clean reassuring banner:
     > ℹ️ *Direct preview is restricted by the platform, but offline download will work. Download below to watch in Multimedia Hub.*
6. **Video/Audio Trimmer UI Overhaul**:
   - Dual-handle visual timeline range slider with distinct Start and End drag handles and highlighted active range.
   - Floating timestamp readouts above/below handles.
   - Click-to-edit stepper inputs with strict `[MM]:[SS]` masking and inline up/down steppers (plus mouse wheel & arrow key nudging).
7. **Sidebar Mini-Player & Cleanup**:
   - Remove the redundant *"Active Status - No active downloads"* card near AUDIO OUTPUT in the sidebar.
   - Replace static waveform with sleek animated Mini-Player: track title, thumbnail, wave animation, Prev / Play-Pause / Next, slim progress bar.
   - Navigates to active player on click, hides when already on the active player tab, collapses cleanly when sidebar is minimized.
8. **App Shell Polish & i18n**:
   - Theater mode defaults to `false` (standard view).
   - Guided tooltip walkthrough for first-time users (single-click skip, persisted in `localStorage`).
   - Revoke existing audio preview blob when switching URLs to prevent ghost audio.
   - Complete missing translation keys for Arabic (`ar`) and Urdu (`ur`) in `src/lib/i18n.ts`.

### Quality Gate & Verification:
```powershell
npm run build
```

---

## Phase 3: Batch/Playlist Parity, Duplicates & Multimedia Hub

**Files Touched Exclusively**:
- `src/components/downloads/BatchQueuePanel.tsx`
- `src/components/downloads/PlaylistPanel.tsx`
- `src/components/downloads/DuplicateDownloadDialog.tsx`
- `src/components/media/MultimediaTab.tsx`

### Deliverables:
1. **Batch Queue UI 100% Matched with Playlist UI**:
   - Adopt the exact row structure from `PlaylistPanel`: index number, thumbnail with duration badge, cleaned title.
   - Inline quick audio/video preview player.
   - Status indicator per item: *Ready*, *Queued*, *Downloading (45%)*, *Completed*, *Failed*.
   - Bulk select/deselect checkbox and `"Selected: X / Y"` counter.
   - Batch actions: *Download Selected*, *Pause All*, *Remove Selected*.
   - Pagination (*Load More*) for large batches to maintain 60 FPS performance.
   - Total estimated size pill (e.g. `~1.84 GB`).
2. **Universal Format Preset System (Both Playlist & Batch)**:
   - Global preset dropdowns for Video (`4K`, `1440p`, `1080p`, `720p`, `480p`, `360p`) and Audio (`MP3`, `M4A`, `FLAC`, `WAV`, `OPUS`).
   - Per-item inline dropdown on each row allowing individual overrides (e.g. Item 1 as 1080p, Item 2 as MP3).
3. **Pasted URL Song Pinning at TOP of Playlist**:
   - Specifically, the hero song from the pasted URL (e.g. `&list=RD...&index=25`) is pinned at **index 0** with a highlighted **"Now Playing" / "Pasted Link"** badge.
   - Clicking other playlist items does **not** reorder the playlist; it simply highlights that row in place and streams it.
4. **Multi-File Duplicate Dialog & Collective Actions**:
   - List *all* existing matching duplicate files on disk with paths and file sizes.
   - Collective batch action buttons: **Replace All**, **Keep All**, **Skip All**.
5. **Copy Diagnostics Button**:
   - Add "Copy Diagnostics" button in error dialogs with sanitized debug info (app version, OS version, redacted error code) + Reddit reporting link.
6. **Multimedia Hub Subtitle Engine & Dropdown Fixes**:
   - **Fix Menu Clipping (Image 5)**: Reposition the subtitle track and options menu to open inward/above (`bottom-full mb-2 right-0`) with fixed/portal positioning, ensuring it is never truncated by the video container boundary.
   - **Subtitle Auto-Pickup**: When loading a media item, automatically check for an accompanying `.vtt` / `.srt` file in the same folder or Subtitles folder with matching stem. If found, automatically attach and enable it; if none exists, disable the subtitle toggle button and prompt the user to "Select subtitle file...".
   - **Fix Caption Freezing & Overlap**: On track changes, completely remove existing `<track>` elements, clear all active cues, and revoke previous blob URLs before mounting new subtitles.
   - **All 4 Themes Support**: Verified in Signature, OLED, Frost, and Daylight.

### Quality Gate & Verification:
```powershell
cargo check
cargo clippy -- -D warnings
npm run build
```

---

## Instructions for Independent / Separate Chat Execution

If running across separate chats or passes:
1. **Chat 1**: Execute **Phase 1 (Rust Backend Engine)**. Verify using `cargo check` and `cargo clippy -- -D warnings`. Commit as `feat(backend): auth cookies, muxed audio, subtitle paths, and batch retry`.
2. **Chat 2**: Execute **Phase 2 (Hero Dashboard, Resolutions, Trimmer & Shell)**. Verify using `npm run build`. Commit as `feat(hero): instant resolution placeholders, unified destination, dual trimmer, and mini-player`.
3. **Chat 3**: Execute **Phase 3 (Batch/Playlist Parity, Duplicates & Multimedia Hub)**. Verify using `cargo clippy` and `npm run build`. Commit as `feat(ui): batch-playlist parity, format presets, duplicates dialog, and subtitle auto-pickup`.
