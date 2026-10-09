// src/constants/index.ts
// Single Source of Truth (SSOT) for shared constants across the frontend.

export const DEVIZEE_BRIDGE_PORT = 42421;

export const STORAGE_KEYS = {
    THEME: "devizee_theme",
    SETTINGS: "devizee_settings",
    WELCOME_SEEN: "devizee_welcome_seen",
    EQ_PRESET: "devizee_eq_preset",
    EQ_BANDS: "devizee_eq_bands",
    CUSTOM_EQ_PRESETS: "devizee_custom_eq_presets",
    ZOOM: "devizee_zoom",
    VOLUME: "devizee_volume",
    MEDIA_VIEW_MODE: "devizee_media_view_mode",
    CUSTOM_FOLDERS: "devizee_custom_folders",
    SETTINGS_SECTION: "devizee_settings_section",
    SIDECAR_HASHES: "devizee_sidecar_hashes_v1",
    ANNOUNCEMENTS_CACHE: "devizee_announcements_cache",
    ANNOUNCEMENTS_LAST_CHECK: "devizee_announcements_last_checked",
    ANNOUNCEMENTS_READ_IDS: "devizee_read_announcements",
} as const;

export const IPC_EVENTS = {
    DOWNLOAD_PROGRESS: "download-progress",
    STREAM_URL: "stream-url",
    OPEN_URL: "open-url",
    TRAY_TOGGLE: "tray-toggle",
} as const;
