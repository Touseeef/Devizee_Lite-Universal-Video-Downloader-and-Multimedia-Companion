import type { TaskStatus, ErrorCode } from "../status";

export type FormatOption = {
    format_id: string;
    label: string;
    ext: string;
    is_audio_only: boolean;
    resolution: string | null;
    filesize_approx: number | null;
    is_highest_available?: boolean;
};

export type Chapter = {
    start_time: number;
    end_time: number;
    title: string;
};

export type VideoInfo = {
    id: string;
    title: string;
    url: string;
    thumbnail: string;
    duration: number | null;
    duration_string: string;
    uploader: string;
    video_formats: FormatOption[];
    audio_formats: FormatOption[];
    formats: FormatOption[];
    has_subtitles?: boolean;
    subtitle_languages?: string[];
    chapters?: Chapter[];
    preview_restricted?: boolean;
};

export type PlaylistEntry = {
    id: string;
    title: string;
    url: string;
    thumbnail: string;
    duration_string: string;
    isSynthetic?: boolean;
};

export type PlaylistInfo = {
    id: string;
    title: string;
    uploader: string;
    entries: PlaylistEntry[];
};

export type DownloadRecord = {
    id: string;
    url: string;
    title: string;
    file_path: string | null;
    status: TaskStatus;
    percent: number;
    speed?: string;
    eta?: string;
    format: string;
    format_id?: string;
    date_added: number;
    hidden: boolean;
    file_size?: number | null;
    downloaded_bytes?: string;
    total_bytes?: string;
    error_code?: ErrorCode;
    error_message?: string;
    thumbnail?: string | null;
};

// Single source of truth for "what is playing, and is it playing or paused".
export type NowPlayingState = "playing" | "paused";

export type NowPlaying =
    | { type: "none"; source?: "dashboard" | "multimedia" }
    | {
          type: "audio" | "video";
          id: string;
          state: NowPlayingState;
          source?: "dashboard" | "multimedia";
          title?: string;
          thumbnail?: string;
          duration?: number;
          currentTime?: number;
      };

// Playback source context to prevent queue collisions between live playlists and local library
export type PlaySource = "none" | "downloadedLibrary" | "livePlaylist";

export type SessionStatus = {
    site: string;
    is_authenticated: boolean;
    cookie_count: number;
    file_path: string;
    is_expired: boolean;
    updated_at: number | null;
};

// Primary Navigation Tabs for Devizee Lite
export type TabType = "dashboard" | "downloads" | "multimedia" | "settings";