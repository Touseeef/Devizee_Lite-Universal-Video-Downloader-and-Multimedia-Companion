# Graph Report - devizee-lite  (2026-11-01)

## Corpus Check
- cluster-only mode — file stats not available

## Summary
- 574 nodes · 1193 edges · 38 communities (32 shown, 6 thin omitted)
- Extraction: 98% EXTRACTED · 2% INFERRED · 0% AMBIGUOUS · INFERRED: 24 edges (avg confidence: 0.85)
- Token cost: 0 input · 0 output

## Graph Freshness
- Built from commit: `10d856ed`
- Run `git rev-parse HEAD` and compare to check if the graph is stale.
- Run `graphify update .` after code changes (no API cost).

## Community Hubs (Navigation)
- auth.rs
- SettingsTab.tsx
- with
- db.rs
- MultimediaTab.tsx
- VideoCard.tsx
- lib.rs
- tauri.conf.json
- App.tsx
- download.rs
- bridge.rs
- compilerOptions
- metadata.rs
- react
- engine.rs
- DownloadsTab.tsx
- AppState
- dependencies
- App
- devDependencies
- lucide-react
- ErrorBoundary
- announcements.ts
- package.json
- devizee_host.rs
- compilerOptions
- @tailwindcss/vite
- contact_links
- SupportedSitesModal.tsx
- scripts
- default.json
- DuplicateDialog.tsx
- constants/index.ts
- devizee-all-in-one-download-manager

## God Nodes (most connected - your core abstractions)
1. `react` - 41 edges
2. `App()` - 39 edges
3. `lucide-react` - 32 edges
4. `DownloadStatus` - 20 edges
5. `compilerOptions` - 16 edges
6. `start_download()` - 15 edges
7. `DownloadRecord` - 14 edges
8. `MultimediaTab()` - 14 edges
9. `get_yt_dlp_path()` - 13 edges
10. `SettingsTab()` - 12 edges

## Surprising Connections (you probably didn't know these)
- `start_download()` --calls--> `get_yt_dlp_path()`  [INFERRED]
  src-tauri/src/download.rs → src-tauri/src/engine.rs
- `run()` --calls--> `get_yt_dlp_path()`  [INFERRED]
  src-tauri/src/lib.rs → src-tauri/src/engine.rs
- `fetch_audio_bytes()` --calls--> `get_ffmpeg_path()`  [INFERRED]
  src-tauri/src/lib.rs → src-tauri/src/engine.rs
- `start_download()` --calls--> `cookies_args()`  [INFERRED]
  src-tauri/src/download.rs → src-tauri/src/metadata.rs
- `start_download()` --calls--> `get_ffmpeg_path()`  [INFERRED]
  src-tauri/src/download.rs → src-tauri/src/engine.rs

## Import Cycles
- 2-file cycle: `src-tauri/src/download.rs -> src-tauri/src/lib.rs -> src-tauri/src/download.rs`
- 2-file cycle: `src-tauri/src/lib.rs -> src-tauri/src/metadata.rs -> src-tauri/src/lib.rs`
- 3-file cycle: `src-tauri/src/download.rs -> src-tauri/src/metadata.rs -> src-tauri/src/lib.rs -> src-tauri/src/download.rs`

## Communities (38 total, 6 thin omitted)

### Community 0 - "auth.rs"
Cohesion: 0.12
Nodes (37): check_session_status(), clear_session(), CustomSiteConfig, decrypt_dpapi(), DPAPI_ENTROPY, encrypt_dpapi(), extract_site_key_from_url(), get_all_sessions() (+29 more)

### Community 1 - "SettingsTab.tsx"
Cohesion: 0.09
Nodes (30): EqualizerDropdown(), SettingRow(), SettingToggle(), SettingsSection(), THEME_OPTIONS, ThemeDropdown(), Props, VerticalEqSlider() (+22 more)

### Community 2 - "with"
Cohesion: 0.06
Nodes (34): permissions, runs-on, steps, strategy, GITHUB_TOKEN, TAURI_SIGNING_PRIVATE_KEY, TAURI_SIGNING_PRIVATE_KEY_PASSWORD, platform (+26 more)

### Community 3 - "db.rs"
Cohesion: 0.11
Nodes (27): checkpoint_db(), delete_download(), DownloadRecord, get_all_downloads(), get_all_settings(), hide_download(), init_db(), insert_download() (+19 more)

### Community 4 - "MultimediaTab.tsx"
Cohesion: 0.14
Nodes (22): WaveformVisualizer(), extractYtId(), HistoryItem, safeConvertFileSrc(), extractYtId(), MemoizedFullscreenQueue, MemoizedQueueList, MultimediaTab() (+14 more)

### Community 5 - "VideoCard.tsx"
Cohesion: 0.16
Nodes (23): ALL_BATCH_PRESETS, BatchItem, BatchQueuePanel(), MORE_BATCH_AUDIO_PRESETS, MORE_BATCH_VIDEO_PRESETS, PRIMARY_BATCH_PRESETS, DualRangeSlider(), DualRangeSliderProps (+15 more)

### Community 6 - "lib.rs"
Cohesion: 0.09
Nodes (7): exit_app(), get_video_thumbnail(), LocalMediaFile, open_file(), resolve_folder_path(), scan_local_folder(), update_tray_status()

### Community 7 - "tauri.conf.json"
Cohesion: 0.08
Nodes (25): app, security, windows, enable, scope, build, beforeBuildCommand, beforeDevCommand (+17 more)

### Community 8 - "App.tsx"
Cohesion: 0.18
Nodes (17): extractVideoId(), RefreshUrlDialog(), RefreshUrlDialogState, BatchProgress(), SearchResults(), useDownloadQueue(), UseDownloadQueueOptions, Chapter (+9 more)

### Community 9 - "download.rs"
Cohesion: 0.16
Nodes (15): categorize_error(), cleanup_orphan_part_files(), cleanup_orphan_parts(), free_space_bytes_for_path(), friendly_user_error(), is_intermediate_staging_file(), log_download_error(), MAX_LOG_SIZE (+7 more)

### Community 10 - "bridge.rs"
Cohesion: 0.14
Nodes (14): BatchDownloadPayload, BRIDGE_TOKEN_FILE, constant_time_eq(), DEFAULT_BRIDGE_PORT, DownloadPayload, FileActionPayload, generate_secure_token(), get_or_create_bridge_token() (+6 more)

### Community 11 - "compilerOptions"
Cohesion: 0.11
Nodes (18): compilerOptions, allowImportingTsExtensions, isolatedModules, jsx, lib, module, moduleResolution, noEmit (+10 more)

### Community 12 - "metadata.rs"
Cohesion: 0.29
Nodes (15): get_yt_dlp_path(), fetch_audio_bytes(), run_command_with_timeout(), Chapter, cookies_args(), fetch_playlist_info(), fetch_video_info(), FormatOption (+7 more)

### Community 13 - "react"
Cohesion: 0.19
Nodes (9): react, @tauri-apps/api, AudioOutputDropdown(), ClipboardHud(), HudPayload, AppShell(), Sidebar(), SidebarNavItem (+1 more)

### Community 14 - "engine.rs"
Cohesion: 0.23
Nodes (10): check_engine_update(), compute_file_sha256(), EngineInfo, EngineUpdateCheck, EngineUpdateResult, get_engine_info(), get_ffmpeg_path(), get_ffprobe_path() (+2 more)

### Community 15 - "DownloadsTab.tsx"
Cohesion: 0.18
Nodes (12): ActivityList, QueueFilter, SortBy, DownloadsTab(), QueueFilter, SortBy, CARD_CONFIG, StatCard() (+4 more)

### Community 16 - "AppState"
Cohesion: 0.19
Nodes (9): cancel_download(), pause_download(), AppState, delete_history_file(), get_db_settings(), get_history(), hide_history_item(), is_safe_to_kill() (+1 more)

### Community 17 - "dependencies"
Cohesion: 0.13
Nodes (15): dependencies, lucide-react@^1.47.0, react@^19.1.0, tailwind-merge@^3.7.0, @tauri-apps/api@^2.12.0, @tauri-apps/plugin-clipboard-manager@^2.3.3, @tauri-apps/plugin-dialog@^2.7.3, @tauri-apps/plugin-notification@^2.4.0 (+7 more)

### Community 18 - "App"
Cohesion: 0.14
Nodes (8): App(), CloseAppConfirmDialog(), useNetworkStatus(), UseNetworkStatusOptions, useThemeManager(), useVolumeControl(), UseVolumeControlProps, fetchAnnouncements()

### Community 19 - "devDependencies"
Cohesion: 0.15
Nodes (13): devDependencies, autoprefixer@^10.6.1, postcss@^8.5.28, tailwindcss@^4.3.3, @tauri-apps/cli@^2, @types/react@^19.1.8, @types/react-dom@^19.1.6, autoprefixer (+5 more)

### Community 20 - "lucide-react"
Cohesion: 0.21
Nodes (7): lucide-react, @tauri-apps/plugin-clipboard-manager, ConfirmDialog(), WelcomeModal(), BatchUrlModal(), UrlInput(), ActiveStatusWidget

### Community 21 - "ErrorBoundary"
Cohesion: 0.20
Nodes (5): react-dom@^19.1.0, react-dom, ErrorBoundary, Props, State

### Community 22 - "announcements.ts"
Cohesion: 0.31
Nodes (9): AnnouncementsDrawer(), AnnouncementsDrawerProps, AnnouncementItem, AnnouncementType, DEFAULT_ANNOUNCEMENTS, getReadAnnouncementIds(), getUnreadAnnouncementsCount(), markAllAnnouncementsAsRead() (+1 more)

### Community 23 - "package.json"
Cohesion: 0.20
Nodes (9): clsx@^2.1.1, description, typescript@~6.0.3, name, private, type, version, clsx (+1 more)

### Community 25 - "compilerOptions"
Cohesion: 0.25
Nodes (7): compilerOptions, allowSyntheticDefaultImports, composite, module, moduleResolution, skipLibCheck, include

### Community 26 - "@tailwindcss/vite"
Cohesion: 0.29
Nodes (6): @tailwindcss/vite@^4.3.3, vite@^8.0.16, @vitejs/plugin-react@^6.0.2, @tailwindcss/vite, vite, @vitejs/plugin-react

### Community 27 - "contact_links"
Cohesion: 0.33
Nodes (5): blank_issues_enabled, contact_links, about, name, url

### Community 28 - "SupportedSitesModal.tsx"
Cohesion: 0.33
Nodes (5): @tauri-apps/plugin-opener@^2, @tauri-apps/plugin-opener, SupportedSitesModal(), TOP_SITES, UNSUPPORTED_DRM

### Community 29 - "scripts"
Cohesion: 0.33
Nodes (6): scripts, build, dev, lint, preview, tauri

### Community 30 - "default.json"
Cohesion: 0.33
Nodes (5): description, identifier, permissions, $schema, windows

### Community 31 - "DuplicateDialog.tsx"
Cohesion: 0.60
Nodes (4): DuplicateDialog(), DuplicateDialogState, formatBytes(), getParentFolder()

### Community 32 - "constants/index.ts"
Cohesion: 0.50
Nodes (3): DEVIZEE_BRIDGE_PORT, IPC_EVENTS, STORAGE_KEYS

## Knowledge Gaps
- **13 isolated node(s):** `Cancelled`, `Completed`, `Downloading`, `Error`, `FetchingMetadata` (+8 more)
  These have ≤1 connection - possible missing edges. (Counts symbols only; 201 node(s) total have ≤1 connection when file, concept and rationale nodes are included.)
- **6 thin communities (<3 nodes) omitted from report** — run `graphify query` to explore isolated nodes.

## Suggested Questions
_Questions this graph is uniquely positioned to answer:_

- **Why does `react` connect `react` to `SettingsTab.tsx`, `MultimediaTab.tsx`, `VideoCard.tsx`, `App.tsx`, `DownloadsTab.tsx`, `dependencies`, `App`, `lucide-react`, `ErrorBoundary`, `announcements.ts`, `package.json`, `SupportedSitesModal.tsx`, `DuplicateDialog.tsx`?**
  _High betweenness centrality (0.042) - this node is a cross-community bridge._
- **What connects `Cancelled`, `Completed`, `Downloading` to the rest of the system?**
  _13 weakly-connected nodes found - possible missing edges._
- **Should `auth.rs` be split into smaller, more focused modules?**
  _Cohesion score 0.12195121951219512 - nodes in this community are weakly interconnected._
- **Why does `lucide-react` connect `lucide-react` to `SettingsTab.tsx`, `MultimediaTab.tsx`, `VideoCard.tsx`, `App.tsx`, `react`, `DownloadsTab.tsx`, `dependencies`, `App`, `ErrorBoundary`, `announcements.ts`, `package.json`, `SupportedSitesModal.tsx`, `DuplicateDialog.tsx`?**
  _High betweenness centrality (0.028) - this node is a cross-community bridge._
- **Should `SettingsTab.tsx` be split into smaller, more focused modules?**
  _Cohesion score 0.09176788124156546 - nodes in this community are weakly interconnected._
- **Why does `DownloadStatus` connect `db.rs` to `download.rs`, `lib.rs`, `engine.rs`?**
  _High betweenness centrality (0.017) - this node is a cross-community bridge._
- **Should `with` be split into smaller, more focused modules?**
  _Cohesion score 0.05714285714285714 - nodes in this community are weakly interconnected._