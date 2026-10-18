import { useState, useRef, useEffect } from "react";
import type { RefObject } from "react";
import {
    Bookmark,
    Calendar,
    Check,
    CheckCircle2,
    ChevronDown,
    Download,
    Film,
    Folder,
    FolderPlus,
    History,
    Info,
    Loader2,
    Maximize2,
    Minimize2,
    Moon,
    Music,
    Pause,
    Play,
    RotateCcw,
    RotateCw,
    Scissors,
    Subtitles,
    Volume2,
    VolumeX,
    X,
} from "lucide-react";
import { invoke } from "@tauri-apps/api/core";
import { open } from "@tauri-apps/plugin-dialog";
import { formatFileSize, formatEstimatedSize, formatSecondsToTime, parseTimeToSeconds } from "../../lib/format";
import { WaveformVisualizer } from "../common/WaveformVisualizer";
import { TimeSegmentInput } from "./TimeSegmentInput";
import { DualRangeSlider } from "./DualRangeSlider";
import type { DownloadRecord, FormatOption, VideoInfo } from "../../types";
import type { TranslationKey } from "../../lib/i18n";
import { attachEqualizerToMedia, ensureAudioContext } from "../../lib/audioContext";

export interface VideoPresetDef {
    key: string;
    label: string;
    shortLabel: string;
    res: string;
}

export const VIDEO_PRESET_RESOLUTIONS: VideoPresetDef[] = [
    { key: "8K", label: "8K (Ultra HD)", shortLabel: "8K", res: "4320p" },
    { key: "4K", label: "4K (Ultra HD)", shortLabel: "4K", res: "2160p" },
    { key: "1440p", label: "2K (1440p QHD)", shortLabel: "1440p", res: "1440p" },
    { key: "1080p", label: "1080p (Full HD)", shortLabel: "1080p", res: "1080p" },
    { key: "720p", label: "720p (HD)", shortLabel: "720p", res: "720p" },
    { key: "480p", label: "480p", shortLabel: "480p", res: "480p" },
    { key: "360p", label: "360p", shortLabel: "360p", res: "360p" },
];

export const STANDARD_AUDIO_FORMATS: FormatOption[] = [
    { format_id: "bestaudio/best", label: "MP3 (320 kbps)", ext: "mp3", is_audio_only: true, resolution: null, filesize_approx: null },
    { format_id: "bestaudio/best", label: "M4A (256 kbps AAC)", ext: "m4a", is_audio_only: true, resolution: null, filesize_approx: null },
    { format_id: "bestaudio/best", label: "FLAC (Lossless)", ext: "flac", is_audio_only: true, resolution: null, filesize_approx: null },
    { format_id: "bestaudio/best", label: "WAV (Uncompressed)", ext: "wav", is_audio_only: true, resolution: null, filesize_approx: null },
];

function matchFormat(stdKey: string, formats: FormatOption[]): FormatOption | undefined {
    return formats.find((f) => {
        const res = (f.resolution || "").toLowerCase();
        const lbl = (f.label || "").toLowerCase();
        if (stdKey === "8K") return res === "4320p" || lbl.includes("8k") || lbl.includes("4320p");
        if (stdKey === "4K") return res === "2160p" || lbl.includes("4k") || lbl.includes("2160p");
        if (stdKey === "1440p") return res === "1440p" || lbl.includes("1440p") || lbl.includes("2k");
        if (stdKey === "1080p") return res === "1080p" || lbl.includes("1080p");
        if (stdKey === "720p") return res === "720p" || lbl.includes("720p");
        if (stdKey === "Best") return res === "max" || lbl.includes("best") || lbl.includes("auto-mux") || f.is_highest_available;
        if (stdKey === "480p") return res === "480p" || lbl.includes("480p");
        if (stdKey === "360p") return res === "360p" || lbl.includes("360p");
        return false;
    });
}

function getHighestAvailableVideoFormat(formats: FormatOption[]): FormatOption | undefined {
    if (!formats || formats.length === 0) return undefined;
    const fHighest = formats.find(f => f.is_highest_available);
    if (fHighest) return fHighest;
    const f8k = matchFormat("8K", formats);
    if (f8k) return f8k;
    const f4k = matchFormat("4K", formats);
    if (f4k) return f4k;
    const f1440 = matchFormat("1440p", formats);
    if (f1440) return f1440;
    const f1080 = matchFormat("1080p", formats);
    if (f1080) return f1080;
    const f720 = matchFormat("720p", formats);
    if (f720) return f720;
    const f480 = matchFormat("480p", formats);
    if (f480) return f480;
    const f360 = matchFormat("360p", formats);
    if (f360) return f360;
    const fBest = matchFormat("Best", formats);
    if (fBest) return fBest;
    return formats[0];
}

export type VideoManagerApi = {
    activeVideoPlaying: boolean;
    isVideoLoading: boolean;
    videoStreamUrl: string | null;
    videoFullscreen: boolean;
    videoContainerRef: RefObject<HTMLDivElement | null>;
    videoElementRef: RefObject<HTMLVideoElement | null>;
    iframeRef: RefObject<HTMLIFrameElement | null>;
    previewingId: string | null;
    isAudioElementPlaying: boolean;
    isLoadingAudioId: string | null;
    previewTime: number;
    previewDuration: number;
    audioRef: RefObject<HTMLAudioElement | null>;
    volume: number;
    isMuted: boolean;
    isTrimming: boolean;
    setIsTrimming: (v: boolean) => void;
    trimStart: string;
    setTrimStart: (v: string) => void;
    trimEnd: string;
    setTrimEnd: (v: string) => void;
    handlePlayVideo: (entry: { id: string; url: string; title: string; thumbnail: string; duration_string: string }, forceRefresh?: boolean) => void;
    handleVideoEnded: () => void;
    toggleFullscreen: () => void;
    handleCloseVideoPlayer: () => void;
    exitFullscreenAndKeepPlaying: () => void;
    sendIframeCommand: (func: string, args?: any[]) => void;
    toggleAudioPreview: (url: string, id: string, forceRefresh?: boolean) => void;
    handleSeek: (seconds: number) => void;
    handleSeekRelative: (offset: number) => void;
    toggleMute: () => void;
    handleVolumeChange: (newVol: number) => void;
    adjustTrimTimestamp: (currentVal: string, setter: (v: string) => void, delta: number) => void;
    handleStartDownload: (
        formatId: string,
        ext: string,
        isAudio: boolean,
        specificInfo?: any,
        formatLabel?: string,
        duplicateAction?: "overwrite" | "keep_both",
        customFolder?: string,
        downloadSubtitlesOverride?: boolean
    ) => Promise<void>;
    handleRetryDownload: (record: DownloadRecord) => void;
    openFile: (path: string | null) => void;
    formatSeconds: (secs: number) => string;
    setisAudioElementPlaying: (v: boolean) => void;
    setPreviewingId: (id: string | null) => void;
    transitionPlayback: (next: import("../../types").NowPlaying) => void;
    nowPlaying: import("../../types").NowPlaying;
    stopAudioPlayback: () => void;
    repeatMode: "off" | "all" | "one";
    cycleRepeatMode: () => void;
    audioShuffle: boolean;
    toggleAudioShuffle: () => void;
    audioNext: () => void;
    audioPrev: () => void;
    playlistInfo: import("../../types").PlaylistInfo | null;
    selectedPlaylistItems: Set<string>;
};

export function VideoCard({
    videoInfo,
    settings,
    selectedFormat,
    setSelectedFormat,
    activeCardTask: _activeCardTask,
    onDismissProgress: _onDismissProgress,
    t,
    vm,
    isAnalyzing = false,
    existingDownloads = [],
    onRevealInFolder,
    onOpenExistingFile,
    onClose,
    onUpdateSetting,
}: {
    videoInfo: VideoInfo;
    settings: any;
    selectedFormat: FormatOption | null;
    setSelectedFormat: (f: FormatOption) => void;
    activeCardTask: DownloadRecord | null | undefined;
    onDismissProgress: () => void;
    t: (key: TranslationKey) => string;
    vm: VideoManagerApi;
    isAnalyzing?: boolean;
    /** W2-9: completed downloads already in the library for this URL */
    existingDownloads?: DownloadRecord[];
    /** W2-9: single-click handler for library chips — reveal in Explorer */
    onRevealInFolder?: (path: string | null) => void;
    /** W2-9: double-click handler for library chips — open in default player */
    onOpenExistingFile?: (path: string | null) => void;
    onClose?: () => void;
    onUpdateSetting?: (key: string, val: any) => void;
}) {
    const {
        activeVideoPlaying,
        isVideoLoading,
        videoStreamUrl,
        videoFullscreen,
        videoContainerRef,
        videoElementRef,
        iframeRef,
        isAudioElementPlaying,
        isLoadingAudioId,
        previewingId,
        volume,
        isMuted,
        isTrimming,
        setIsTrimming,
        trimStart,
        setTrimStart,
        trimEnd,
        setTrimEnd,
        handlePlayVideo,
        handleVideoEnded,
        toggleFullscreen,
        handleCloseVideoPlayer,
        exitFullscreenAndKeepPlaying,
        sendIframeCommand,
        toggleAudioPreview,
        toggleMute,
        handleVolumeChange,
        adjustTrimTimestamp,
        handleStartDownload,
        stopAudioPlayback,
        transitionPlayback,
        previewTime,
        previewDuration,
        audioRef,
        handleSeek,
        handleSeekRelative,
        formatSeconds,
    } = vm;

    const [isStartingDownload, setIsStartingDownload] = useState(false);
    const [customSaveFolder, setCustomSaveFolder] = useState<string | null>(null);
    const [videoPlaybackError, setVideoPlaybackError] = useState(false);
    const [isRefreshingStream, setIsRefreshingStream] = useState(false);

    const isAudioSelected = !!selectedFormat?.is_audio_only;
    const isLoadingThisAudio = isLoadingAudioId === videoInfo.id;
    const isThisPreviewing = previewingId === videoInfo.id || isLoadingThisAudio;
    const isAudioPreviewing = previewingId === videoInfo.id && isAudioElementPlaying;

    const formatLocalDateTime = (date: Date) => {
        const pad = (n: number) => n.toString().padStart(2, '0');
        return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}T${pad(date.getHours())}:${pad(date.getMinutes())}`;
    };

    // Schedule Download State
    const [isScheduleOpen, setIsScheduleOpen] = useState(false);
    const [selectedSchedulePreset, setSelectedSchedulePreset] = useState<string | null>(null);
    const [scheduleDateTime, setScheduleDateTime] = useState(() => {
        const d = new Date();
        d.setHours(d.getHours() + 1);
        d.setMinutes(0);
        return formatLocalDateTime(d);
    });
    const [activeScheduleTime, setActiveScheduleTime] = useState<string | null>(null);
    const scheduleTimerRef = useRef<any>(null);

    const handleConfirmSchedule = () => {
        const target = new Date(scheduleDateTime);
        const delay = target.getTime() - Date.now();
        if (delay <= 0) {
            onDownloadClick();
            setIsScheduleOpen(false);
            return;
        }

        const timeLabel = target.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit', month: 'short', day: 'numeric' });
        setActiveScheduleTime(timeLabel);
        setIsScheduleOpen(false);

        clearTimeout(scheduleTimerRef.current);
        scheduleTimerRef.current = setTimeout(async () => {
            try {
                await onDownloadClick();
            } catch (e) {
                console.error("Scheduled download failed:", e);
            }
            setActiveScheduleTime(null);
        }, delay);
    };

    const handleCancelSchedule = () => {
        clearTimeout(scheduleTimerRef.current);
        setActiveScheduleTime(null);
    };

    const setSchedulePreset = (presetKey: string, offsetHours: number, fixedHour?: number) => {
        const d = new Date();
        if (fixedHour !== undefined) {
            if (d.getHours() >= fixedHour) {
                d.setDate(d.getDate() + 1);
            }
            d.setHours(fixedHour, 0, 0, 0);
        } else {
            d.setHours(d.getHours() + offsetHours);
        }
        setSelectedSchedulePreset(presetKey);
        setScheduleDateTime(formatLocalDateTime(d));
    };

    const [customSubtitleUrl, setCustomSubtitleUrl] = useState<string | null>(null);
    const [customSubtitleName, setCustomSubtitleName] = useState<string | null>(null);
    // Subtitle availability detection from yt-dlp metadata
    const hasSubtitles = videoInfo.has_subtitles ?? (videoInfo.subtitle_languages && videoInfo.subtitle_languages.length > 0);
    // Subtitles default to OFF (Phase 4)
    const [includeSubtitles, setIncludeSubtitles] = useState<boolean>(() => Boolean(settings?.downloadSubtitles ?? false));

    useEffect(() => {
        setIncludeSubtitles(Boolean(settings?.downloadSubtitles ?? false));
    }, [videoInfo.id, settings?.downloadSubtitles]);

    useEffect(() => {
        if (videoElementRef.current) {
            attachEqualizerToMedia(videoElementRef.current);
            ensureAudioContext()?.resume().catch(() => {});
        }
    }, [videoStreamUrl]);

    const toggleSubtitles = () => {
        if (hasSubtitles === false) return;
        const nextState = !includeSubtitles;
        setIncludeSubtitles(nextState);

        if (videoElementRef.current) {
            const tracks = videoElementRef.current.textTracks;
            for (let i = 0; i < tracks.length; i++) {
                tracks[i].mode = nextState ? "showing" : "disabled";
            }
        }
        try {
            if (nextState) {
                sendIframeCommand("loadModule", ["captions"]);
                sendIframeCommand("setOption", ["captions", "track", { languageCode: "en" }]);
            } else {
                sendIframeCommand("unloadModule", ["captions"]);
            }
        } catch (_) {}
    };

    useEffect(() => {
        if (videoElementRef.current) {
            const tracks = videoElementRef.current.textTracks;
            for (let i = 0; i < tracks.length; i++) {
                tracks[i].mode = includeSubtitles ? "showing" : "disabled";
            }
        }
    }, [includeSubtitles, customSubtitleUrl, activeVideoPlaying]);

    useEffect(() => {
        return () => {
            if (activeVideoPlaying) {
                transitionPlayback({ type: "none" });
            }
        };
    }, [activeVideoPlaying, transitionPlayback]);

    const handleRefreshStream = async () => {
        setIsRefreshingStream(true);
        setVideoPlaybackError(false);
        try {
            if (isAudioPreviewing) {
                toggleAudioPreview(videoInfo.url, videoInfo.id, true);
            } else {
                // If YouTube iframe player is active, reload iframe source
                if (iframeRef?.current && iframeRef.current.src) {
                    const currentSrc = iframeRef.current.src;
                    iframeRef.current.src = "about:blank";
                    setTimeout(() => {
                        if (iframeRef?.current) {
                            iframeRef.current.src = currentSrc;
                        }
                    }, 50);
                }
                await handlePlayVideo({
                    id: videoInfo.id,
                    url: videoInfo.url,
                    title: videoInfo.title,
                    thumbnail: videoInfo.thumbnail,
                    duration_string: videoInfo.duration_string || "",
                }, true);
            }
        } finally {
            setTimeout(() => setIsRefreshingStream(false), 600);
        }
    };

    const handleAddSubtitleTrack = async () => {
        try {
            const selected = await open({
                title: "Select Subtitle File",
                multiple: false,
                filters: [{ name: "Subtitles", extensions: ["srt", "vtt", "txt"] }],
            });
            if (selected && typeof selected === "string") {
                const vttContent = await invoke<string>("read_subtitle_file", { path: selected });
                if (customSubtitleUrl) {
                    try { URL.revokeObjectURL(customSubtitleUrl); } catch (_) { }
                }
                const blob = new Blob([vttContent], { type: "text/vtt" });
                const blobUrl = URL.createObjectURL(blob);
                const filename = selected.split(/[\\/]/).pop() || "Subtitles";
                setCustomSubtitleUrl(blobUrl);
                setCustomSubtitleName(filename);
            }
        } catch (err) {
            console.error("Load subtitles error:", err);
        }
    };

    const [toastMessage, setToastMessage] = useState<string | null>(null);
    const userRequestedTierRef = useRef<string | null>(null);
    const [isDestDropdownOpen, setIsDestDropdownOpen] = useState(false);
    const destDropdownRef = useRef<HTMLDivElement | null>(null);

    // Auto-dismiss toast notification after 6s
    useEffect(() => {
        if (!toastMessage) return;
        const timer = setTimeout(() => setToastMessage(null), 6000);
        return () => clearTimeout(timer);
    }, [toastMessage]);

    // Handle outside clicks to close the destination dropdown
    useEffect(() => {
        if (!isDestDropdownOpen) return;
        const handleClickOutside = (e: MouseEvent) => {
            if (destDropdownRef.current && !destDropdownRef.current.contains(e.target as Node)) {
                setIsDestDropdownOpen(false);
            }
        };
        window.addEventListener("mousedown", handleClickOutside);
        return () => window.removeEventListener("mousedown", handleClickOutside);
    }, [isDestDropdownOpen]);

    // Deliverable 1: No pre-selected quality on initial load
    // Keep selectedFormat as null until probing finishes or user clicks an option
    useEffect(() => {
        // If probing has completed and user hasn't selected a format yet, select the best/highest available
        if (!selectedFormat && videoInfo.video_formats && videoInfo.video_formats.length > 0) {
            const matched = matchFormat("1080p", videoInfo.video_formats)
                || matchFormat("Best", videoInfo.video_formats)
                || getHighestAvailableVideoFormat(videoInfo.video_formats);
            if (matched) {
                setSelectedFormat({
                    ...matched,
                    ext: "mp4",
                    label: matched.label,
                });
            }
        }
    }, [videoInfo.video_formats, videoInfo.id]);

    // Deliverable 2 & 3: Background Metadata Sync & Smart Fallback
    useEffect(() => {
        const formats = videoInfo.video_formats;
        if (!formats || formats.length === 0) return;

        // If user explicitly clicked a tier before probing completed (e.g. 4K)
        if (userRequestedTierRef.current) {
            const reqKey = userRequestedTierRef.current;
            const matched = matchFormat(reqKey, formats);
            if (matched) {
                setSelectedFormat({
                    ...matched,
                    ext: "mp4",
                    label: matched.label,
                });
            } else {
                // Smart Fallback: requested tier unavailable for this media
                const highest = getHighestAvailableVideoFormat(formats);
                if (highest) {
                    setSelectedFormat({
                        ...highest,
                        ext: "mp4",
                        label: highest.label,
                    });
                    const reqDef = VIDEO_PRESET_RESOLUTIONS.find(p => p.key === reqKey);
                    const reqName = reqDef ? reqDef.shortLabel : reqKey;
                    setToastMessage(
                        `Selected ${reqName} unavailable • Automatically downloading highest available: ${highest.label}`
                    );
                }
            }
            userRequestedTierRef.current = null;
            return;
        }

        // If format is currently a placeholder, sync with actual probed formats
        if (selectedFormat && (selectedFormat.format_id.startsWith("preset_") || selectedFormat.format_id === "best")) {
            const currentRes = selectedFormat.resolution || "1080p";
            const matched = formats.find(f => (f.resolution || "").toLowerCase() === currentRes.toLowerCase())
                || matchFormat("1080p", formats)
                || matchFormat("Best", formats)
                || getHighestAvailableVideoFormat(formats);
            if (matched) {
                setSelectedFormat({
                    ...matched,
                    ext: "mp4",
                    label: matched.label,
                });
            }
        }
    }, [videoInfo.video_formats, videoInfo.id]);

    const [recentFolders, setRecentFolders] = useState<string[]>(() => {
        try {
            const saved = localStorage.getItem("devizee_recent_folders");
            return saved ? JSON.parse(saved) : [];
        } catch {
            return [];
        }
    });

    const handleSelectFolder = (path: string) => {
        setCustomSaveFolder(path);
        if (onUpdateSetting) {
            onUpdateSetting("saveFolder", path);
        }
        setRecentFolders((prev) => {
            const next = [path, ...prev.filter((p) => p !== path)].slice(0, 5);
            try { localStorage.setItem("devizee_recent_folders", JSON.stringify(next)); } catch {}
            return next;
        });
        setIsDestDropdownOpen(false);
    };

    const handleBrowseCustomFolder = async () => {
        try {
            const selected = await open({
                directory: true,
                multiple: false,
                defaultPath: customSaveFolder || settings.saveFolder,
            });
            if (selected && typeof selected === "string") {
                handleSelectFolder(selected);
            }
        } catch (err) {
            console.error("Browse destination folder error:", err);
        }
    };

    const onDownloadClick = async () => {
        setIsStartingDownload(true);
        try {
            let fmtId = selectedFormat?.format_id || "best";
            let ext = selectedFormat?.ext || (isAudioSelected ? "mp3" : "mp4");
            const isAud = !!selectedFormat?.is_audio_only;
            let label = selectedFormat?.label || (isAud ? "Audio (MP3)" : "Best Video");

            // Smart fallback if downloading before or during probing resolution
            if (!isAud && videoInfo.video_formats && videoInfo.video_formats.length > 0) {
                if (fmtId.startsWith("preset_") || fmtId === "best") {
                    const reqKey = userRequestedTierRef.current || (selectedFormat?.resolution ? selectedFormat.resolution : "1080p");
                    const matched = matchFormat(reqKey, videoInfo.video_formats);
                    if (matched) {
                        fmtId = matched.format_id;
                        label = matched.label;
                    } else {
                        const highest = getHighestAvailableVideoFormat(videoInfo.video_formats);
                        if (highest) {
                            fmtId = highest.format_id;
                            label = highest.label;
                            setToastMessage(
                                `Selected ${selectedFormat?.label || "tier"} unavailable • Automatically downloading highest available: ${highest.label}`
                            );
                        }
                    }
                }
            }

            await handleStartDownload(fmtId, ext, isAud, undefined, label, undefined, customSaveFolder || undefined, includeSubtitles);
        } finally {
            setIsStartingDownload(false);
        }
    };

    const currentDestination = customSaveFolder || (
        isAudioSelected
            ? (settings.audioFolder || (settings.saveFolder ? `${settings.saveFolder}/Music` : "Downloads/Devizee/Music"))
            : (settings.videoFolder || (settings.saveFolder ? `${settings.saveFolder}/Videos` : "Downloads/Devizee/Videos"))
    );
    const displayFolder = currentDestination.length > 32
        ? "..." + currentDestination.slice(-28)
        : currentDestination;

    return (
        <div className="bg-surface-1 rounded-2xl p-5 border border-border-subtle relative overflow-visible animate-in fade-in slide-in-from-bottom-2 duration-fast shadow-sm space-y-4">
            {/* Floating Toast Notification for Smart Fallbacks & Resolution Updates */}
            {toastMessage && (
                <div className="absolute top-4 right-4 left-4 sm:left-auto sm:max-w-md z-50 p-3 rounded-xl bg-surface-1/95 border border-status-warning/40 shadow-floating backdrop-blur-md flex items-center justify-between gap-2.5 animate-in fade-in slide-in-from-top-2 duration-fast text-body-sm text-primary">
                    <div className="flex items-center gap-2 min-w-0">
                        <Info size={16} className="text-status-warning shrink-0" />
                        <span className="font-semibold text-caption leading-tight">
                            {toastMessage}
                        </span>
                    </div>
                    <button
                        type="button"
                        onClick={() => setToastMessage(null)}
                        className="p-1 rounded-md text-tertiary hover:text-primary transition-colors cursor-pointer shrink-0"
                        title="Dismiss notification"
                    >
                        <X size={14} />
                    </button>
                </div>
            )}

            {/* 2-Column Inspector Layout: col-span-5 for video, col-span-7 for settings */}
            <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
                {/* COLUMN 1: Visual Media Inspection Box & Audio Preview */}
                <div className="lg:col-span-5 space-y-3">
                    <div
                        ref={videoContainerRef}
                        onPointerDown={() => stopAudioPlayback()}
                        onWheel={(e) => {
                            if ((e.target as HTMLElement)?.closest('[data-queue-drawer="true"]')) {
                                return;
                            }
                            e.preventDefault();
                            if (e.deltaY < 0) {
                                handleVolumeChange(Math.min(1, volume + 0.05));
                            } else if (e.deltaY > 0) {
                                handleVolumeChange(Math.max(0, volume - 0.05));
                            }
                        }}
                        className="aspect-video rounded-xl overflow-hidden bg-black shrink-0 relative shadow-sm group border border-border-subtle/60"
                        style={{ isolation: "isolate", transform: "translateZ(0)" }}
                    >
                        {activeVideoPlaying ? (
                            <div className="w-full h-full relative flex items-center justify-center bg-black rounded-xl overflow-hidden" style={{ isolation: "isolate" }}>
                                {isVideoLoading ? (
                                    <div className="flex flex-col items-center gap-2 text-white text-caption">
                                        <Loader2 size={24} className="animate-spin text-accent" />
                                        <span className="font-semibold tracking-wide">Loading Video...</span>
                                    </div>
                                ) : videoStreamUrl ? (
                                    <>
                                        <video
                                            ref={videoElementRef}
                                            src={videoStreamUrl}
                                            controls
                                            autoPlay
                                            onError={() => setVideoPlaybackError(true)}
                                            onEnded={handleVideoEnded}
                                            onPlay={() => {
                                                setVideoPlaybackError(false);
                                                stopAudioPlayback();
                                                transitionPlayback({ type: "video", id: videoInfo.id, state: "playing" });
                                                if (videoElementRef.current) {
                                                    attachEqualizerToMedia(videoElementRef.current);
                                                    ensureAudioContext()?.resume().catch(() => {});
                                                }
                                            }}
                                            onPause={() => {
                                                transitionPlayback({ type: "video", id: videoInfo.id, state: "paused" });
                                            }}
                                            className="w-full h-full object-contain rounded-xl overflow-hidden"
                                        >
                                            {customSubtitleUrl && (
                                                <track
                                                    key={customSubtitleUrl}
                                                    src={customSubtitleUrl}
                                                    kind="subtitles"
                                                    label={customSubtitleName || "Subtitles"}
                                                    default
                                                />
                                            )}
                                        </video>
                                        {(videoPlaybackError || videoInfo.preview_restricted) && (
                                            <div className="absolute inset-0 z-30 bg-black/92 backdrop-blur-md flex flex-col items-center justify-center p-6 text-center animate-in fade-in duration-fast rounded-xl overflow-hidden">
                                                <div className="w-10 h-10 rounded-full bg-accent/15 text-accent flex items-center justify-center mb-2.5">
                                                    <Info size={22} className="stroke-[2.2]" />
                                                </div>
                                                <p className="text-white text-body-sm font-semibold">Direct Preview Restricted</p>
                                                <p className="text-secondary text-[11.5px] max-w-sm mt-1.5 leading-relaxed font-medium">
                                                    Direct preview is restricted by the platform, but offline download will work. Download below to watch in Multimedia Hub.
                                                </p>
                                                <div className="flex items-center gap-2.5 mt-4 flex-wrap justify-center">
                                                    <button
                                                        type="button"
                                                        onClick={onDownloadClick}
                                                        disabled={isStartingDownload}
                                                        className="px-4 py-2 rounded-xl bg-accent hover:bg-accent-hover text-white text-caption font-bold flex items-center gap-2 transition-all cursor-pointer shadow-md hover:scale-[1.02] active:scale-[0.98]"
                                                        title="Download complete media to watch in Multimedia Hub"
                                                    >
                                                        <Download size={14} className="stroke-[2.5]" />
                                                        <span>Download Below</span>
                                                    </button>
                                                    <button
                                                        type="button"
                                                        onClick={() => toggleAudioPreview(videoInfo.url, videoInfo.id)}
                                                        className="px-3.5 py-2 rounded-xl bg-surface-2 hover:bg-surface-3 border border-border-subtle text-primary text-caption font-semibold flex items-center gap-1.5 transition-colors cursor-pointer"
                                                        title="Preview audio track directly"
                                                    >
                                                        <Volume2 size={13} className="text-accent" />
                                                        <span>Audio Preview</span>
                                                    </button>
                                                    <button
                                                        type="button"
                                                        onClick={handleRefreshStream}
                                                        className="px-3 py-2 rounded-xl bg-surface-2/80 hover:bg-surface-3 border border-border-subtle/80 text-secondary hover:text-primary text-caption font-medium flex items-center gap-1.5 transition-colors cursor-pointer"
                                                        title="Re-fetch CDN stream URL"
                                                    >
                                                        <RotateCw size={12} className={isRefreshingStream ? "animate-spin" : ""} />
                                                        <span>Retry Stream</span>
                                                    </button>
                                                </div>
                                            </div>
                                        )}
                                    </>
                                ) : (
                                    /* Interactive YouTube Player Perfectly Centered & Clipped */
                                    <div className="w-full h-full relative overflow-hidden rounded-xl bg-black flex items-center justify-center group/yt" style={{ isolation: "isolate" }}>
                                        {(() => {
                                            const ytMatch = videoInfo.url?.match(/(?:v=|youtu\.be\/|shorts\/)([\w-]{11})/);
                                            const cleanId = ytMatch ? ytMatch[1] : (videoInfo.id && /^[\w-]{11}$/.test(videoInfo.id) ? videoInfo.id : null);
                                            return cleanId ? (
                                                <iframe
                                                    ref={iframeRef}
                                                    src={`https://www.youtube-nocookie.com/embed/${cleanId}?enablejsapi=1&autoplay=1&rel=0&modestbranding=1&playsinline=1&controls=1`}
                                                    title={videoInfo.title}
                                                    allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture; fullscreen"
                                                    allowFullScreen
                                                    onLoad={() => {
                                                        try {
                                                            iframeRef.current?.contentWindow?.postMessage(JSON.stringify({ event: "listening" }), "*");
                                                            sendIframeCommand("listening");
                                                        } catch {}
                                                        const effective = isMuted ? 0 : volume;
                                                        sendIframeCommand("setVolume", [Math.round(effective * 100)]);
                                                        if (isMuted || effective === 0) {
                                                            sendIframeCommand("mute");
                                                        } else {
                                                            sendIframeCommand("unMute");
                                                        }
                                                    }}
                                                    className="w-full h-full border-0 aspect-video object-contain rounded-xl overflow-hidden"
                                                />
                                            ) : (
                                                <div className="flex flex-col items-center justify-center p-4 text-center text-secondary text-caption">
                                                    <Info size={22} className="text-accent mb-2 stroke-[2.2]" />
                                                    <span>Direct preview is restricted by the platform, but offline download will work. Download below to watch in Multimedia Hub.</span>
                                                </div>
                                            );
                                        })()}
                                    </div>
                                )}

                                {/* Top Floating Window Controls (Fullscreen & Close only, no duplicate mute overlay) */}
                                <div className="absolute top-2 right-2 flex items-center gap-1.5 z-30 bg-black/75 backdrop-blur-md p-1 rounded-lg border border-white/10 opacity-0 group-hover:opacity-100 transition-opacity">
                                    <button
                                        type="button"
                                        onClick={toggleSubtitles}
                                        disabled={hasSubtitles === false}
                                        className={`w-7 h-7 rounded-md ${
                                            includeSubtitles ? "bg-accent text-white" : "bg-white/10 hover:bg-white/20 text-white"
                                        } flex items-center justify-center transition-colors cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed`}
                                        title={
                                            hasSubtitles === false
                                                ? "No subtitles available for this video"
                                                : includeSubtitles
                                                    ? "Subtitles Enabled: Captions are visible in player and will automatically download & embed into the video. Click to disable."
                                                    : "Subtitles Disabled: Captions are hidden and will not be downloaded. Click to enable automatic subtitle download."
                                        }
                                    >
                                        <Subtitles size={13} />
                                    </button>

                                    <button
                                        type="button"
                                        onClick={handleAddSubtitleTrack}
                                        className={`px-1.5 h-7 rounded-md ${customSubtitleUrl ? "bg-accent/40 text-white border border-accent" : "bg-white/10 hover:bg-white/20 text-white/80"} flex items-center justify-center transition-colors cursor-pointer text-[10px] font-mono`}
                                        title={customSubtitleName ? `Custom track: ${customSubtitleName}` : "Load custom local subtitle file (.srt, .vtt)"}
                                    >
                                        +SRT
                                    </button>

                                    <button
                                        type="button"
                                        onClick={toggleFullscreen}
                                        className="w-7 h-7 rounded-md bg-white/10 hover:bg-white/20 text-white flex items-center justify-center transition-colors cursor-pointer"
                                        title={videoFullscreen ? "Exit Fullscreen" : "Fullscreen"}
                                    >
                                        {videoFullscreen ? <Minimize2 size={13} /> : <Maximize2 size={13} />}
                                    </button>

                                    <button
                                        type="button"
                                        onClick={() => {
                                            if (videoFullscreen) exitFullscreenAndKeepPlaying();
                                            else handleCloseVideoPlayer();
                                        }}
                                        className="w-7 h-7 rounded-md bg-white/10 hover:bg-status-danger/80 text-white flex items-center justify-center transition-colors cursor-pointer"
                                        title="Close Video Preview"
                                    >
                                        <X size={13} />
                                    </button>
                                </div>
                            </div>
                        ) : (
                            /* Clean Poster Thumbnail with Click-To-Play Overlay */
                            <div
                                className="w-full h-full relative cursor-pointer"
                                onClick={() => handlePlayVideo(videoInfo)}
                                title="Click to inspect video in-app"
                            >
                                <img
                                    src={videoInfo.thumbnail}
                                    alt="Thumbnail"
                                    className="w-full h-full object-cover group-hover:scale-105 transition-transform duration-300"
                                    onError={(e) => {
                                        e.currentTarget.src = `https://i.ytimg.com/vi/${videoInfo.id}/hqdefault.jpg`;
                                    }}
                                />
                                <div className="absolute inset-0 bg-black/20 group-hover:bg-black/35 flex items-center justify-center transition-colors">
                                    <div className="w-12 h-12 rounded-full bg-accent text-white flex items-center justify-center shadow-floating group-hover:scale-110 transition-transform">
                                        <Play size={20} fill="currentColor" className="ml-0.5" />
                                    </div>
                                </div>
                                <div className="absolute bottom-2 right-2 bg-black/80 text-white font-mono text-[10px] px-2 py-0.5 rounded-md shadow-sm">
                                    {videoInfo.duration_string}
                                </div>
                            </div>
                        )}
                    </div>

                    {videoInfo.preview_restricted && !activeVideoPlaying && (
                        <div className="p-3 rounded-xl bg-accent/10 border border-accent/25 flex items-center gap-2.5 text-primary text-caption animate-in fade-in duration-fast">
                            <Info size={16} className="text-accent shrink-0 stroke-[2.2]" />
                            <span className="font-medium">
                                Direct preview is restricted by the platform, but offline download will work. Download below to watch in Multimedia Hub.
                            </span>
                        </div>
                    )}

                    {/* Title, Channel & Play Audio Preview Bar with Volume Slider */}
                    <div>
                        <h3 className="text-body font-bold leading-snug line-clamp-2 text-primary" title={videoInfo.title}>
                            {videoInfo.title}
                        </h3>
                        <p className="text-secondary text-caption truncate mt-0.5 font-medium">{videoInfo.uploader}</p>

                        <div className="flex flex-wrap items-center justify-between gap-2.5 mt-3 pt-2.5 border-t border-border-subtle/50">
                            {/* Bandwidth Saver: Play Audio Only Preview Button + Refresh Stream + Saves Data Badge */}
                            <div className="flex items-center gap-2 flex-wrap">
                                <button
                                    type="button"
                                    onClick={() => toggleAudioPreview(videoInfo.url, videoInfo.id)}
                                    disabled={isLoadingThisAudio}
                                    className={`px-3 py-1.5 rounded-lg text-caption font-semibold flex items-center gap-1.5 transition-all shadow-2xs cursor-pointer border ${isAudioPreviewing
                                        ? "bg-accent text-white border-accent ring-1 ring-accent"
                                        : isThisPreviewing
                                        ? "bg-accent/15 text-accent border-accent/40"
                                        : "bg-surface-2 hover:bg-surface-3 text-primary border-border-subtle hover:border-accent/40"
                                        }`}
                                    title="Stream lightweight audio only to check contents and save network bandwidth"
                                >
                                    {isLoadingThisAudio ? (
                                        <>
                                            <Loader2 size={13} className="animate-spin text-accent" />
                                            <span>Connecting audio...</span>
                                        </>
                                    ) : isAudioPreviewing ? (
                                        <>
                                            <VolumeX size={13} className="text-white animate-pulse" />
                                            <span>{t("pause_audio")}</span>
                                        </>
                                    ) : isThisPreviewing ? (
                                        <>
                                            <Volume2 size={13} className="text-accent" />
                                            <span>Resume Preview</span>
                                        </>
                                    ) : (
                                        <>
                                            <Volume2 size={13} className="text-accent" />
                                            <span>{t("preview_audio")}</span>
                                            <span className="text-[11px] opacity-75 font-normal">(Less Data)</span>
                                        </>
                                    )}
                                </button>
                            </div>

                            {/* Persistent Media Volume Slider */}
                            <div className="flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg bg-surface-2 border border-border-subtle shadow-2xs">
                                <button
                                    type="button"
                                    onClick={toggleMute}
                                    className="text-secondary hover:text-primary transition-colors cursor-pointer"
                                    title={isMuted ? "Unmute" : "Mute"}
                                >
                                    {isMuted || volume === 0 ? (
                                        <VolumeX size={13} className="text-status-danger" />
                                    ) : (
                                        <Volume2 size={13} className="text-accent" />
                                    )}
                                </button>
                                <input
                                    type="range"
                                    min="0"
                                    max="1"
                                    step="0.05"
                                    value={isMuted ? 0 : volume}
                                    onChange={(e) => handleVolumeChange(parseFloat(e.target.value))}
                                    className="w-16 sm:w-20 h-1.5 accent-accent cursor-pointer rounded-lg"
                                    title={`Volume: ${Math.round((isMuted ? 0 : volume) * 100)}%`}
                                />
                                <span className="text-[10px] font-mono text-tertiary w-6 text-right">
                                    {Math.round((isMuted ? 0 : volume) * 100)}%
                                </span>
                            </div>
                        </div>

                        {/* Audio Preview Transport Controls & Scrubber (Matching Playlist Panel) */}
                        {isThisPreviewing && (() => {
                            const effectivePreviewDuration = Number.isFinite(previewDuration) && previewDuration > 0
                                ? previewDuration
                                : (videoInfo?.duration || 0);
                            return (
                                <div className="mt-3 p-3 rounded-xl bg-surface-2/70 border border-border-subtle space-y-2 animate-in fade-in duration-fast">
                                    <div className="flex items-center justify-between text-caption text-secondary font-mono text-[10px]">
                                        <span className="flex items-center gap-1.5 text-accent font-semibold">
                                            {isLoadingThisAudio ? (
                                                <>
                                                    <Loader2 size={12} className="animate-spin text-accent" />
                                                    <span>Connecting Audio Stream...</span>
                                                </>
                                            ) : (
                                                <>
                                                    <Volume2 size={12} className={isAudioPreviewing ? "animate-pulse" : ""} />
                                                    <span>{isAudioPreviewing ? "Playing Audio Preview" : "Audio Preview Paused"}</span>
                                                    <WaveformVisualizer
                                                        mediaElement={audioRef.current}
                                                        isPlaying={isAudioElementPlaying}
                                                    />
                                                </>
                                            )}
                                        </span>
                                        <span className="font-bold text-primary">
                                            {formatSeconds(previewTime)} / {formatSeconds(effectivePreviewDuration)}
                                        </span>
                                    </div>
                                    <input
                                        type="range"
                                        min="0"
                                        max={effectivePreviewDuration || 100}
                                        step="0.5"
                                        value={previewTime}
                                        onChange={(e) => handleSeek(parseFloat(e.target.value))}
                                        className="w-full h-1 cursor-pointer rounded-full outline-none appearance-none [&::-webkit-slider-thumb]:appearance-none [&::-webkit-slider-thumb]:w-3 [&::-webkit-slider-thumb]:h-3 [&::-webkit-slider-thumb]:rounded-full [&::-webkit-slider-thumb]:bg-white [&::-webkit-slider-thumb]:shadow-sm [&::-webkit-slider-thumb]:-mt-1"
                                        style={{
                                            background: `linear-gradient(to right, var(--color-accent) 0%, var(--color-accent) ${(previewTime / Math.max(1, effectivePreviewDuration)) * 100}%, var(--color-surface-3) ${(previewTime / Math.max(1, effectivePreviewDuration)) * 100}%, var(--color-surface-3) 100%)`,
                                        }}
                                    />
                                    <div className="flex items-center justify-between">
                                        <div className="flex items-center gap-2">
                                            <button
                                                type="button"
                                                onClick={() => toggleAudioPreview(videoInfo.url, videoInfo.id)}
                                                className="w-6 h-6 rounded-md bg-accent hover:bg-accent-hover text-white flex items-center justify-center transition-colors cursor-pointer"
                                                title={isAudioPreviewing ? "Pause" : "Play"}
                                            >
                                                {isLoadingThisAudio ? (
                                                    <Loader2 size={10} className="animate-spin" />
                                                ) : isAudioPreviewing ? (
                                                    <Pause size={10} fill="currentColor" />
                                                ) : (
                                                    <Play size={10} fill="currentColor" className="ml-0.5" />
                                                )}
                                            </button>
                                            <button
                                                type="button"
                                                onClick={() => handleSeekRelative(-10)}
                                                className="text-[10px] text-secondary hover:text-primary flex items-center gap-1 px-1.5 py-0.5 rounded bg-surface-1 border border-border-subtle cursor-pointer hover:border-accent/30 transition-colors"
                                            >
                                                <RotateCcw size={10} /> -10s
                                            </button>
                                            <button
                                                type="button"
                                                onClick={() => handleSeekRelative(10)}
                                                className="text-[10px] text-secondary hover:text-primary flex items-center gap-1 px-1.5 py-0.5 rounded bg-surface-1 border border-border-subtle cursor-pointer hover:border-accent/30 transition-colors"
                                            >
                                                +10s <RotateCw size={10} />
                                            </button>
                                        </div>
                                        <button
                                            type="button"
                                            onClick={() => {
                                                stopAudioPlayback();
                                                transitionPlayback({ type: "none" });
                                            }}
                                            className="text-[10px] text-secondary hover:text-status-danger transition-colors cursor-pointer"
                                        >
                                            Dismiss Audio
                                        </button>
                                    </div>
                                </div>
                            );
                        })()}
                    </div>
                </div>

                {/* COLUMN 2: Apple-HIG "Configure & Go" Settings Panel */}
                <div className="lg:col-span-7 space-y-4 lg:border-l border-border-subtle lg:pl-5">
                    {/* Header */}
                    <div className="flex flex-wrap items-center justify-between pb-2.5 border-b border-border-subtle/60 gap-2">
                        <div className="min-w-0 flex-1">
                            <h4 className="text-body-sm font-bold text-primary truncate">Configure & Go</h4>
                            <p className="text-[11px] text-tertiary truncate">Select media type, quality tier & destination</p>
                        </div>
                        <div className="flex items-center gap-1.5 shrink-0">
                            {videoInfo.duration_string && (
                                <span className="text-[11px] font-mono font-medium text-tertiary px-2 py-1 rounded bg-surface-2 border border-border-subtle whitespace-nowrap" title="Total video duration">
                                    {videoInfo.duration_string}
                                </span>
                            )}
                            <button
                                type="button"
                                onClick={handleRefreshStream}
                                className="px-2.5 py-1 rounded-lg bg-surface-2 hover:bg-surface-3 text-secondary hover:text-primary border border-border-subtle hover:border-accent/40 text-[11px] font-semibold flex items-center gap-1.5 transition-colors cursor-pointer shadow-2xs whitespace-nowrap"
                                title="Refresh media stream link if video or audio preview link has expired"
                            >
                                <RotateCw size={11} className={isRefreshingStream ? "animate-spin text-accent" : "text-tertiary"} />
                                <span>Refresh Link</span>
                            </button>
                            {onClose && (
                                <button
                                    type="button"
                                    onClick={onClose}
                                    className="px-2.5 py-1 rounded-lg bg-surface-2 hover:bg-surface-3 text-secondary hover:text-primary border border-border-subtle hover:border-accent/40 text-[11px] font-semibold flex items-center gap-1 transition-colors cursor-pointer shadow-2xs whitespace-nowrap ml-0.5"
                                    title="Close preview card"
                                >
                                    <X size={12} />
                                    <span>Close</span>
                                </button>
                            )}
                        </div>
                    </div>

                    {/* Section 1: Video Resolutions & Container Toggle */}
                    <div className="space-y-2">
                        <div className="flex flex-wrap items-center justify-between gap-2">
                            <div className="flex items-center gap-2">
                                <label className="text-[10px] uppercase font-bold tracking-wider text-tertiary flex items-center gap-1">
                                    <Film size={12} className="text-accent shrink-0" />
                                    <span>Video Formats</span>
                                </label>
                                <span className="px-2 py-0.5 rounded-md text-[10px] font-bold bg-surface-2 text-accent border border-border-subtle shadow-2xs">
                                    MP4 <span className="opacity-70 font-normal text-[9px] hidden sm:inline">(Universal)</span>
                                </span>
                                {(isAnalyzing || !videoInfo.video_formats || videoInfo.video_formats.length === 0) && (
                                    <span className="flex items-center gap-1 text-[10px] text-tertiary font-medium animate-pulse">
                                        <Loader2 size={10} className="animate-spin text-accent" />
                                        <span>Syncing metadata...</span>
                                    </span>
                                )}
                            </div>
                            {!isAudioSelected && selectedFormat && (
                                <div className="flex flex-col sm:items-end">
                                    <span className="text-[11px] text-accent font-semibold">
                                        Active: {selectedFormat.label} [MP4]
                                    </span>
                                    {(selectedFormat.resolution === "2160p" || selectedFormat.label?.toLowerCase().includes("4k") || selectedFormat.label?.includes("2160")) && (
                                        <span className="text-[10px] text-amber-400/90 font-normal">
                                            Note: 4K uses VP9/AV1 codec; some video editors may require transcoding before import.
                                        </span>
                                    )}
                                </div>
                            )}
                        </div>

                        {/* Deliverable 1 & 2: Instant Rich Placeholder Resolutions + Background Metadata Sync & MAX badge */}
                        <div className="flex flex-wrap items-center gap-2">
                            {(() => {
                                const hasProbedFormats = !!(videoInfo.video_formats && videoInfo.video_formats.length > 0);
                                const highestAvailable = hasProbedFormats
                                    ? getHighestAvailableVideoFormat(videoInfo.video_formats)
                                    : undefined;

                                return (
                                    <>
                                        {VIDEO_PRESET_RESOLUTIONS.map((preset) => {
                                            const matched = hasProbedFormats
                                                ? matchFormat(preset.key, videoInfo.video_formats)
                                                : undefined;
                                            const isUnavailable = hasProbedFormats && !matched;
                                            const isMax = hasProbedFormats && !!matched && (
                                                matched.is_highest_available ||
                                                (!!highestAvailable && (
                                                    matched.format_id === highestAvailable.format_id ||
                                                    (preset.key === "8K" && highestAvailable.resolution === "4320p") ||
                                                    (preset.key === "4K" && (highestAvailable.resolution === "2160p" || highestAvailable.label?.toLowerCase().includes("4k"))) ||
                                                    (preset.key === "1080p" && (highestAvailable.resolution === "1080p" || highestAvailable.label?.toLowerCase().includes("1080p")) && !matchFormat("4K", videoInfo.video_formats))
                                                ))
                                            );
                                            const isSelected = !isAudioSelected && (
                                                selectedFormat?.resolution === preset.res ||
                                                selectedFormat?.label === preset.label ||
                                                (matched && selectedFormat?.format_id === matched.format_id)
                                            );
                                            const approxSize = formatEstimatedSize(
                                                { resolution: preset.res, label: preset.label, filesize_approx: matched?.filesize_approx },
                                                videoInfo.duration
                                            );

                                            return (
                                                <button
                                                    key={preset.key}
                                                    type="button"
                                                    disabled={isUnavailable}
                                                    aria-disabled={isUnavailable ? "true" : undefined}
                                                    onClick={() => {
                                                        if (isUnavailable) return;
                                                        userRequestedTierRef.current = preset.key;
                                                        if (matched) {
                                                            setSelectedFormat({
                                                                ...matched,
                                                                ext: "mp4",
                                                                label: matched.label,
                                                            });
                                                        } else {
                                                            setSelectedFormat({
                                                                format_id: preset.key === "Best" ? "best" : `preset_${preset.key}`,
                                                                label: preset.label,
                                                                ext: "mp4",
                                                                is_audio_only: false,
                                                                resolution: preset.res,
                                                                filesize_approx: null,
                                                            });
                                                        }
                                                    }}
                                                    className={`px-2.5 sm:px-3 py-1 sm:py-1.5 rounded-lg text-xs sm:text-caption font-semibold transition-all border whitespace-nowrap flex items-center gap-1.5 ${
                                                        isUnavailable
                                                            ? "opacity-35 cursor-not-allowed bg-surface-2 text-tertiary border-border-subtle"
                                                            : isSelected
                                                                ? "bg-accent/15 text-accent border-accent ring-2 ring-accent/40 font-bold shadow-xs cursor-pointer"
                                                                : "bg-surface-2 text-primary border-border-subtle hover:border-accent/40 hover:bg-surface-3 cursor-pointer"
                                                    }`}
                                                    title={
                                                        isUnavailable
                                                            ? "Resolution unavailable for this media"
                                                            : preset.key === "4K"
                                                                ? `Download video in 4K as MP4${approxSize ? ` (${approxSize})` : ""} — Note: Uses VP9/AV1 codec; some video editors may require transcoding`
                                                                : `Download video in ${preset.label} as MP4${approxSize ? ` (${approxSize})` : ""}`
                                                    }
                                                >
                                                    <span>{preset.label}</span>
                                                    {approxSize && (
                                                        <span className="text-[10px] opacity-75 font-normal font-mono">
                                                            {approxSize}
                                                        </span>
                                                    )}
                                                    {isMax && (
                                                        <span className="px-1.5 py-0.2 rounded text-[9px] font-black bg-emerald-500/20 text-emerald-400 border border-emerald-500/30 uppercase tracking-wider">
                                                            MAX
                                                        </span>
                                                    )}
                                                </button>
                                            );
                                        })}

                                        {/* Dropdown for extra non-standard resolutions if probed */}
                                        {hasProbedFormats && (() => {
                                            const matchedFormatIds = new Set(
                                                VIDEO_PRESET_RESOLUTIONS
                                                    .map((k) => matchFormat(k.key, videoInfo.video_formats))
                                                    .filter(Boolean)
                                                    .map((f) => f!.format_id)
                                            );
                                            const extraFormats = videoInfo.video_formats.filter(
                                                (f) => !matchedFormatIds.has(f.format_id)
                                            );
                                            if (extraFormats.length === 0) return null;
                                            const isDropdownSelected = !selectedFormat?.is_audio_only &&
                                                extraFormats.some((x) => x.format_id === selectedFormat?.format_id);

                                            return (
                                                <select
                                                    value={isDropdownSelected ? selectedFormat?.format_id : ""}
                                                    onChange={(e) => {
                                                        const f = extraFormats.find((x) => x.format_id === e.target.value);
                                                        if (f) {
                                                            setSelectedFormat({
                                                                ...f,
                                                                ext: "mp4",
                                                                label: f.label,
                                                            });
                                                        }
                                                    }}
                                                    className={`px-2 sm:px-2.5 py-1 sm:py-1.5 rounded-lg text-xs sm:text-caption font-medium outline-none cursor-pointer border whitespace-nowrap ${
                                                        isDropdownSelected
                                                            ? "bg-accent/15 text-accent border-accent ring-2 ring-accent/40 font-bold"
                                                            : "bg-surface-2 text-primary border-border-subtle hover:border-accent/40"
                                                    }`}
                                                    title="Select more video resolutions"
                                                >
                                                    {extraFormats.map((f) => {
                                                        const est = formatEstimatedSize(f, videoInfo.duration);
                                                        return (
                                                            <option key={f.format_id + f.label} value={f.format_id} className="bg-surface-1 text-primary">
                                                                {f.label}{est ? ` (${est})` : ""}
                                                            </option>
                                                        );
                                                    })}
                                                </select>
                                            );
                                        })()}
                                    </>
                                );
                            })()}
                        </div>
                    </div>

                    {/* Divider between Video and Audio */}
                    <div className="border-t border-border-subtle/50 my-1" />

                    {/* Section 2: Audio Extraction Formats (Instant Rendering & Pure Icons) */}
                    <div className="space-y-1.5">
                        <div className="flex items-center justify-between">
                            <label className="text-[10px] uppercase font-bold tracking-wider text-tertiary flex items-center gap-1">
                                <Music size={12} className="text-accent shrink-0" />
                                <span>Audio Formats (Audio Extraction)</span>
                            </label>
                            {isAudioSelected && selectedFormat && (
                                <span className="text-[11px] text-accent font-semibold">Active: {selectedFormat.label}</span>
                            )}
                        </div>
                        <div className="flex flex-wrap items-center gap-2">
                            {(videoInfo.audio_formats && videoInfo.audio_formats.length > 0
                                ? videoInfo.audio_formats.slice(0, 4)
                                : STANDARD_AUDIO_FORMATS
                            ).map((f) => {
                                const isSelected = !!selectedFormat?.is_audio_only && (selectedFormat.ext?.toLowerCase() === f.ext?.toLowerCase());
                                const approxSize = formatEstimatedSize(f, videoInfo.duration);
                                return (
                                    <button
                                        key={f.format_id + f.label + f.ext}
                                        type="button"
                                        onClick={() => setSelectedFormat(f)}
                                        className={`px-2.5 sm:px-3 py-1 sm:py-1.5 rounded-lg text-xs sm:text-caption font-semibold transition-all border cursor-pointer whitespace-nowrap flex items-center gap-1.5 ${
                                            isSelected
                                                ? "bg-accent/15 text-accent border-accent ring-2 ring-accent/40 font-bold shadow-xs"
                                                : "bg-surface-2 text-primary border-border-subtle hover:border-accent/40 hover:bg-surface-3"
                                        }`}
                                        title={`Extract audio stream as ${f.label}${approxSize ? ` (${approxSize})` : ""}`}
                                    >
                                        <Music size={12} className="text-accent shrink-0" />
                                        <span>{f.label}</span>
                                        {approxSize && (
                                            <span className="text-[10px] opacity-75 font-normal font-mono">
                                                {approxSize}
                                            </span>
                                        )}
                                    </button>
                                );
                            })}
                        </div>
                    </div>

                    {/* W2-9: Already in Library row */}
                    {existingDownloads.length > 0 && (
                        <div className="p-2.5 rounded-xl bg-status-success-subtle/30 border border-status-success/30 space-y-1.5">
                            <div className="flex items-center gap-1.5">
                                <CheckCircle2 size={12} className="text-status-success" />
                                <span className="text-[10px] uppercase font-bold tracking-wider text-status-success">
                                    Already in library
                                </span>
                                <span className="text-[10px] text-tertiary">
                                    · {existingDownloads.length} {existingDownloads.length === 1 ? "copy" : "copies"}
                                </span>
                            </div>
                            <div className="flex flex-wrap gap-1.5">
                                {existingDownloads.map((rec) => {
                                    const isAudio = rec.format.toLowerCase().includes("mp3")
                                        || rec.format.toLowerCase().includes("m4a")
                                        || rec.format.toLowerCase().includes("flac")
                                        || rec.format.toLowerCase().includes("opus")
                                        || rec.format.toLowerCase().includes("wav");
                                    const shortFormat = rec.format
                                        .replace(/\s*\(.*?\)\s*/g, "")
                                        .replace(/\[.*?\]/g, "")
                                        .trim()
                                        .slice(0, 24);
                                    const sizeLabel = rec.file_size
                                        ? formatFileSize(rec.file_size)
                                        : "size unknown";
                                    const dateLabel = rec.date_added
                                        ? new Date(rec.date_added * 1000).toLocaleDateString(undefined, {
                                            month: "short",
                                            day: "numeric",
                                        })
                                        : "—";
                                    return (
                                        <button
                                            key={rec.id}
                                            type="button"
                                            onClick={(e) => {
                                                // Defer single-click 250ms so a double-click can cancel it
                                                const target = e.currentTarget;
                                                const path = rec.file_path;
                                                const timer = window.setTimeout(() => {
                                                    onRevealInFolder?.(path);
                                                    delete (target as any).__pendingClickTimer;
                                                }, 250);
                                                (target as any).__pendingClickTimer = timer;
                                            }}
                                            onDoubleClick={(e) => {
                                                const target = e.currentTarget;
                                                const pending = (target as any).__pendingClickTimer;
                                                if (pending) {
                                                    clearTimeout(pending);
                                                    delete (target as any).__pendingClickTimer;
                                                }
                                                onOpenExistingFile?.(rec.file_path);
                                            }}
                                            className="flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-surface-1 hover:bg-surface-2 border border-status-success/30 hover:border-status-success/60 text-caption transition-colors cursor-pointer shadow-2xs group/chip"
                                            title={`${rec.file_path || "path unknown"}\n\nClick to reveal in Explorer · Double-click to open`}
                                        >
                                            {isAudio ? (
                                                <Music size={11} className="text-accent shrink-0" />
                                            ) : (
                                                <Film size={11} className="text-accent shrink-0" />
                                            )}
                                            <span className="font-semibold text-primary">
                                                {shortFormat || rec.format}
                                            </span>
                                            <span className="text-tertiary">·</span>
                                            <span className="font-mono text-[10px] text-tertiary">
                                                {sizeLabel}
                                            </span>
                                            <span className="text-tertiary">·</span>
                                            <span className="font-mono text-[10px] text-tertiary">
                                                {dateLabel}
                                            </span>
                                        </button>
                                    );
                                })}
                            </div>
                        </div>
                    )}
                    {/* Row 3: Destination Folder Selector & Clip Trimmer Button */}
                    <div className="flex flex-col sm:flex-row items-stretch sm:items-start gap-2.5 pt-1">
                        {/* Destination Folder: Unified Destination Dropdown (Image 2 Location button removed & consolidated) */}
                        <div className="flex-1 min-w-0 flex flex-col gap-1">
                            <label className="text-[10px] uppercase font-bold tracking-wider text-tertiary block leading-none">Destination</label>
                            <div ref={destDropdownRef} className="relative w-full">
                                <button
                                    type="button"
                                    onClick={() => setIsDestDropdownOpen((prev) => !prev)}
                                    className="w-full h-10 flex items-center justify-between px-3 rounded-xl bg-surface-2 hover:bg-surface-3 border border-border-subtle hover:border-accent/40 text-caption transition-all text-left group cursor-pointer shadow-2xs"
                                    title={`Current Destination: ${currentDestination}\nClick to choose destination or browse folders`}
                                    aria-expanded={isDestDropdownOpen}
                                    aria-haspopup="listbox"
                                >
                                    <div className="flex items-center gap-2 min-w-0 flex-1 mr-2">
                                        <Folder size={14} className="text-accent shrink-0" />
                                        <span className="truncate font-medium text-primary text-body-sm">
                                            {displayFolder}
                                        </span>
                                    </div>
                                    <div className="flex items-center gap-1 text-tertiary group-hover:text-primary transition-colors shrink-0">
                                        <span className="text-[11px] font-semibold hidden sm:inline text-secondary">Change</span>
                                        <ChevronDown size={14} className={`transition-transform duration-200 ${isDestDropdownOpen ? "rotate-180" : ""}`} />
                                    </div>
                                </button>

                                {isDestDropdownOpen && (
                                    <div className="absolute top-full left-0 right-0 mt-1.5 z-50 bg-surface-1 border border-border-subtle rounded-xl shadow-floating py-1.5 animate-in fade-in slide-in-from-top-1 duration-fast text-body-sm max-h-72 overflow-y-auto">
                                        {/* 1. Default Destination */}
                                        {settings?.saveFolder && (
                                            <button
                                                type="button"
                                                onClick={() => handleSelectFolder(settings.saveFolder)}
                                                className={`w-full px-3 py-2 text-left flex items-center justify-between hover:bg-surface-2 transition-colors cursor-pointer ${
                                                    currentDestination.replace(/\\/g, "/").toLowerCase() === settings.saveFolder.replace(/\\/g, "/").toLowerCase()
                                                        ? "bg-accent/10 text-accent font-semibold"
                                                        : "text-primary"
                                                }`}
                                            >
                                                <div className="flex items-center gap-2 min-w-0">
                                                    <Folder size={14} className="text-accent shrink-0" />
                                                    <div className="min-w-0">
                                                        <div className="text-caption font-semibold truncate">Default Destination</div>
                                                        <div className="text-[11px] text-tertiary truncate font-mono">{settings.saveFolder}</div>
                                                    </div>
                                                </div>
                                                {currentDestination.replace(/\\/g, "/").toLowerCase() === settings.saveFolder.replace(/\\/g, "/").toLowerCase() && (
                                                    <Check size={14} className="text-accent shrink-0 ml-2" />
                                                )}
                                            </button>
                                        )}

                                        {/* 2. Context Folder (Music if audio mode, Videos if video mode) */}
                                        {isAudioSelected ? (
                                            settings?.audioFolder && settings.audioFolder.toLowerCase() !== (settings.saveFolder || "").toLowerCase() && (
                                                <button
                                                    type="button"
                                                    onClick={() => handleSelectFolder(settings.audioFolder)}
                                                    className={`w-full px-3 py-2 text-left flex items-center justify-between hover:bg-surface-2 transition-colors cursor-pointer ${
                                                        currentDestination.replace(/\\/g, "/").toLowerCase() === settings.audioFolder.replace(/\\/g, "/").toLowerCase()
                                                            ? "bg-accent/10 text-accent font-semibold"
                                                            : "text-primary"
                                                    }`}
                                                >
                                                    <div className="flex items-center gap-2 min-w-0">
                                                        <Music size={14} className="text-accent shrink-0" />
                                                        <div className="min-w-0">
                                                            <div className="text-caption font-semibold truncate">Music Folder</div>
                                                            <div className="text-[11px] text-tertiary truncate font-mono">{settings.audioFolder}</div>
                                                        </div>
                                                    </div>
                                                    {currentDestination.replace(/\\/g, "/").toLowerCase() === settings.audioFolder.replace(/\\/g, "/").toLowerCase() && (
                                                        <Check size={14} className="text-accent shrink-0 ml-2" />
                                                    )}
                                                </button>
                                            )
                                        ) : (
                                            settings?.videoFolder && settings.videoFolder.toLowerCase() !== (settings.saveFolder || "").toLowerCase() && (
                                                <button
                                                    type="button"
                                                    onClick={() => handleSelectFolder(settings.videoFolder)}
                                                    className={`w-full px-3 py-2 text-left flex items-center justify-between hover:bg-surface-2 transition-colors cursor-pointer ${
                                                        currentDestination.replace(/\\/g, "/").toLowerCase() === settings.videoFolder.replace(/\\/g, "/").toLowerCase()
                                                            ? "bg-accent/10 text-accent font-semibold"
                                                            : "text-primary"
                                                    }`}
                                                >
                                                    <div className="flex items-center gap-2 min-w-0">
                                                        <Film size={14} className="text-accent shrink-0" />
                                                        <div className="min-w-0">
                                                            <div className="text-caption font-semibold truncate">Videos Folder</div>
                                                            <div className="text-[11px] text-tertiary truncate font-mono">{settings.videoFolder}</div>
                                                        </div>
                                                    </div>
                                                    {currentDestination.replace(/\\/g, "/").toLowerCase() === settings.videoFolder.replace(/\\/g, "/").toLowerCase() && (
                                                        <Check size={14} className="text-accent shrink-0 ml-2" />
                                                    )}
                                                </button>
                                            )
                                        )}

                                        {/* 3. Recent 5 Destinations */}
                                        {recentFolders.length > 0 && (() => {
                                            const defaultNorm = (settings?.saveFolder || "").replace(/\\/g, "/").toLowerCase();
                                            const audioNorm = (settings?.audioFolder || "").replace(/\\/g, "/").toLowerCase();
                                            const videoNorm = (settings?.videoFolder || "").replace(/\\/g, "/").toLowerCase();
                                            const filteredRecent = recentFolders.filter(rf => {
                                                const n = rf.replace(/\\/g, "/").toLowerCase();
                                                return n !== defaultNorm && n !== audioNorm && n !== videoNorm;
                                            }).slice(0, 5);

                                            if (filteredRecent.length === 0) return null;

                                            return (
                                                <>
                                                    <div className="border-t border-border-subtle/60 my-1" />
                                                    <div className="px-3 py-1 text-[10px] font-bold uppercase tracking-wider text-tertiary">
                                                        Recent Destinations
                                                    </div>
                                                    {filteredRecent.map((rf) => {
                                                        const shortName = rf.split(/[\\/]/).filter(Boolean).pop() || rf;
                                                        const isActive = currentDestination.replace(/\\/g, "/").toLowerCase() === rf.replace(/\\/g, "/").toLowerCase();
                                                        return (
                                                            <button
                                                                key={rf}
                                                                type="button"
                                                                onClick={() => handleSelectFolder(rf)}
                                                                className={`w-full px-3 py-1.5 text-left flex items-center justify-between hover:bg-surface-2 transition-colors cursor-pointer ${
                                                                    isActive ? "bg-accent/10 text-accent font-semibold" : "text-primary"
                                                                }`}
                                                            >
                                                                <div className="flex items-center gap-2 min-w-0">
                                                                    <History size={13} className="text-tertiary shrink-0" />
                                                                    <div className="min-w-0">
                                                                        <div className="text-caption font-medium truncate">{shortName}</div>
                                                                        <div className="text-[10px] text-tertiary truncate font-mono">{rf}</div>
                                                                    </div>
                                                                </div>
                                                                {isActive && <Check size={13} className="text-accent shrink-0 ml-2" />}
                                                            </button>
                                                        );
                                                    })}
                                                </>
                                            );
                                        })()}

                                        {/* 4. Browse New Folder... */}
                                        <div className="border-t border-border-subtle/60 my-1" />
                                        <button
                                            type="button"
                                            onClick={() => {
                                                setIsDestDropdownOpen(false);
                                                handleBrowseCustomFolder();
                                            }}
                                            className="w-full px-3 py-2 text-left flex items-center gap-2 hover:bg-surface-2 text-accent font-semibold transition-colors cursor-pointer text-caption"
                                        >
                                            <FolderPlus size={14} className="text-accent shrink-0" />
                                            <span>Browse New Folder...</span>
                                        </button>
                                    </div>
                                )}
                            </div>
                        </div>

                        {/* Clip Trimmer Action */}
                        <div className="shrink-0 flex flex-col gap-1">
                            <label className="text-[10px] uppercase font-bold tracking-wider text-tertiary block leading-none">Trim Section</label>
                            <button
                                type="button"
                                onClick={() => {
                                    setIsTrimming(!isTrimming);
                                    if (!trimEnd && videoInfo.duration_string !== "--:--") {
                                        setTrimEnd(videoInfo.duration_string);
                                    }
                                }}
                                className={`h-10 flex items-center justify-center gap-1.5 px-3.5 rounded-xl border text-caption font-bold transition-all cursor-pointer shadow-2xs whitespace-nowrap ${isTrimming
                                    ? "bg-accent text-white border-accent shadow-xs"
                                    : "bg-surface-2 hover:bg-surface-3 text-secondary hover:text-primary border-border-subtle"
                                    }`}
                                title="Trim video segment before downloading without fetching full video"
                            >
                                <Scissors size={14} className="shrink-0" />
                                <span className="flex items-center gap-1.5">
                                    <span>{isTrimming ? "Trimming On" : "Clip Trimmer"}</span>
                                    {videoInfo.chapters && videoInfo.chapters.length > 0 && (
                                        <span className="text-[10px] px-1.5 py-0.2 rounded-full bg-accent/20 text-accent font-semibold">
                                            {videoInfo.chapters.length} chapters
                                        </span>
                                    )}
                                </span>
                            </button>
                        </div>
                    </div>

                    {/* Optional Trimming Bar */}
                    {isTrimming && (
                        <div className="p-3.5 bg-surface-2/60 rounded-xl border border-border-subtle space-y-3 animate-in fade-in duration-fast">
                            <div className="flex items-center justify-between text-caption font-semibold text-primary">
                                <span className="flex items-center gap-1.5 text-accent">
                                    <Scissors size={14} />
                                    <span>Download Specific Section</span>
                                </span>
                                <span className="text-[11px] font-mono text-tertiary">
                                    Total: {videoInfo.duration_string || formatSecondsToTime(videoInfo.duration || 0, true)}
                                </span>
                            </div>

                            {videoInfo.chapters && videoInfo.chapters.length > 0 && (
                                <div className="p-2.5 rounded-lg bg-surface-1 border border-border-subtle space-y-2">
                                    <div className="flex flex-col sm:flex-row sm:items-center gap-2">
                                        <div className="flex items-center gap-1.5 text-secondary shrink-0 text-caption font-semibold">
                                            <Bookmark size={13} className="text-accent" />
                                            <span>Select Chapter:</span>
                                        </div>
                                        <select
                                            onChange={(e) => {
                                                const idx = parseInt(e.target.value, 10);
                                                if (!isNaN(idx) && videoInfo.chapters && videoInfo.chapters[idx]) {
                                                    const ch = videoInfo.chapters[idx];
                                                    setTrimStart(formatSecondsToTime(ch.start_time));
                                                    setTrimEnd(formatSecondsToTime(ch.end_time));
                                                    if (videoElementRef.current) {
                                                        videoElementRef.current.currentTime = ch.start_time;
                                                    }
                                                }
                                            }}
                                            defaultValue=""
                                            className="flex-1 min-w-0 bg-surface-2 hover:bg-surface-3 border border-border-subtle rounded-md px-2.5 py-1 text-caption text-primary outline-none focus:ring-1 focus:ring-accent cursor-pointer truncate"
                                        >
                                            <option value="" disabled>Choose a chapter to auto-fill times ({videoInfo.chapters.length} available)...</option>
                                            {videoInfo.chapters.map((ch, idx) => (
                                                <option key={idx} value={idx}>
                                                    {ch.title} ({formatSecondsToTime(ch.start_time)} - {formatSecondsToTime(ch.end_time)})
                                                </option>
                                            ))}
                                        </select>
                                    </div>

                                    {/* Quick Chapter Chips Track */}
                                    <div className="flex items-center gap-1.5 overflow-x-auto pb-1 scrollbar-thin">
                                        {videoInfo.chapters.map((ch, idx) => (
                                            <button
                                                key={idx}
                                                type="button"
                                                onClick={() => {
                                                    setTrimStart(formatSecondsToTime(ch.start_time));
                                                    setTrimEnd(formatSecondsToTime(ch.end_time));
                                                    if (videoElementRef.current) {
                                                        videoElementRef.current.currentTime = ch.start_time;
                                                    }
                                                }}
                                                className="shrink-0 px-2.5 py-1 rounded-lg bg-surface-2 hover:bg-surface-3 border border-border-subtle hover:border-accent/40 text-[11px] text-secondary hover:text-primary transition-all cursor-pointer flex items-center gap-1.5 shadow-2xs active:scale-[0.98]"
                                                title={`${ch.title} (${formatSecondsToTime(ch.start_time)} - ${formatSecondsToTime(ch.end_time)})`}
                                            >
                                                <Bookmark size={10} className="text-accent shrink-0" />
                                                <span className="font-medium truncate max-w-[130px]">{ch.title}</span>
                                                <span className="font-mono text-[10px] text-tertiary shrink-0">
                                                    {formatSecondsToTime(ch.start_time)}
                                                </span>
                                            </button>
                                        ))}
                                    </div>
                                </div>
                            )}

                            {/* Dual-Handle Range Slider */}
                            {videoInfo.duration && videoInfo.duration > 0 && (
                                <DualRangeSlider
                                    min={0}
                                    max={videoInfo.duration}
                                    startValue={parseTimeToSeconds(trimStart)}
                                    endValue={parseTimeToSeconds(trimEnd) || videoInfo.duration}
                                    showHours={videoInfo.duration >= 3600}
                                    onChange={(newStart, newEnd) => {
                                        const showH = videoInfo.duration ? videoInfo.duration >= 3600 : false;
                                        setTrimStart(formatSecondsToTime(newStart, showH));
                                        setTrimEnd(formatSecondsToTime(newEnd, showH));
                                        if (videoElementRef.current) {
                                            videoElementRef.current.currentTime = newStart;
                                        }
                                    }}
                                />
                            )}

                            <div className="flex items-center gap-4">
                                <div className="flex-1 space-y-1.5">
                                    <TimeSegmentInput
                                        label="Start Time"
                                        value={trimStart}
                                        onChange={setTrimStart}
                                        maxDurationSeconds={videoInfo.duration}
                                        maxSecondsLimit={parseTimeToSeconds(trimEnd) > 0 ? parseTimeToSeconds(trimEnd) - 1 : (videoInfo.duration || 86399)}
                                    />
                                    <div className="flex items-center justify-center gap-1 mt-1">
                                        <button
                                            type="button"
                                            onClick={() => adjustTrimTimestamp(trimStart, setTrimStart, -5)}
                                            className="px-2 py-0.5 rounded bg-surface-3 text-[10px] font-mono text-secondary hover:text-primary hover:bg-surface-1 transition-colors cursor-pointer"
                                            title="Step back 5 seconds"
                                        >
                                            -5s
                                        </button>
                                        <button
                                            type="button"
                                            onClick={() => adjustTrimTimestamp(trimStart, setTrimStart, 5)}
                                            className="px-2 py-0.5 rounded bg-surface-3 text-[10px] font-mono text-secondary hover:text-primary hover:bg-surface-1 transition-colors cursor-pointer"
                                            title="Step forward 5 seconds"
                                        >
                                            +5s
                                        </button>
                                    </div>
                                </div>

                                <div className="flex-1 space-y-1.5">
                                    <TimeSegmentInput
                                        label="End Time"
                                        value={trimEnd}
                                        onChange={setTrimEnd}
                                        maxDurationSeconds={videoInfo.duration}
                                        minSeconds={parseTimeToSeconds(trimStart) + 1}
                                    />
                                    <div className="flex items-center justify-center gap-1 mt-1">
                                        <button
                                            type="button"
                                            onClick={() => adjustTrimTimestamp(trimEnd, setTrimEnd, -5)}
                                            className="px-2 py-0.5 rounded bg-surface-3 text-[10px] font-mono text-secondary hover:text-primary hover:bg-surface-1 transition-colors cursor-pointer"
                                            title="Step back 5 seconds"
                                        >
                                            -5s
                                        </button>
                                        <button
                                            type="button"
                                            onClick={() => adjustTrimTimestamp(trimEnd, setTrimEnd, 5)}
                                            className="px-2 py-0.5 rounded bg-surface-3 text-[10px] font-mono text-secondary hover:text-primary hover:bg-surface-1 transition-colors cursor-pointer"
                                            title="Step forward 5 seconds"
                                        >
                                            +5s
                                        </button>
                                    </div>
                                </div>
                            </div>
                        </div>
                    )}

                    {/* Primary Download Action Row */}
                    <div className="flex items-center gap-2 pt-1">
                        <button
                            type="button"
                            onClick={onDownloadClick}
                            disabled={isStartingDownload}
                            className="flex-1 min-w-0 py-2.5 sm:py-3 px-3 sm:px-4 rounded-xl bg-accent hover:bg-accent-hover text-white font-bold text-caption sm:text-body-sm shadow-md transition-all active:scale-[0.99] flex items-center justify-center gap-2 cursor-pointer disabled:opacity-50"
                            title={isAudioSelected ? "Extract audio stream now" : "Download full video stream now"}
                        >
                            {isStartingDownload ? (
                                <Loader2 size={16} className="animate-spin shrink-0" />
                            ) : isAudioSelected ? (
                                <Music size={16} className="shrink-0" />
                            ) : (
                                <Download size={16} strokeWidth={2.5} className="shrink-0" />
                            )}
                            <span className="truncate whitespace-nowrap">
                                {isStartingDownload
                                    ? "Starting Download..."
                                    : isAudioSelected
                                        ? `Download Audio (${selectedFormat?.label || "MP3"}${formatEstimatedSize(selectedFormat, videoInfo.duration) ? ` • ${formatEstimatedSize(selectedFormat, videoInfo.duration)}` : ""})`
                                        : `Download Video (${selectedFormat?.label || "Best Quality"}${formatEstimatedSize(selectedFormat, videoInfo.duration) ? ` • ${formatEstimatedSize(selectedFormat, videoInfo.duration)}` : ""})`}
                            </span>
                        </button>

                        <div className="flex items-center gap-1.5 sm:gap-2 shrink-0">
                            {!isAudioSelected && (
                                <button
                                    type="button"
                                    onClick={toggleSubtitles}
                                    disabled={isStartingDownload || hasSubtitles === false}
                                    className={`px-3 py-2.5 sm:py-3 rounded-xl border transition-all shadow-2xs shrink-0 flex items-center gap-1.5 text-xs font-semibold whitespace-nowrap ${
                                        hasSubtitles === false
                                            ? "bg-surface-2/60 border-border-subtle/50 text-tertiary/60 opacity-60 cursor-not-allowed"
                                            : includeSubtitles
                                                ? "bg-accent/15 border-accent text-accent hover:bg-accent/25 cursor-pointer shadow-xs"
                                                : "bg-surface-2 hover:bg-surface-3 border-border-subtle text-tertiary cursor-pointer"
                                    }`}
                                    title={
                                        hasSubtitles === false
                                            ? "No subtitles or captions available for this video on the source platform"
                                            : includeSubtitles
                                                ? "Subtitles Enabled: Captions are visible in player and will automatically download & embed into the video. Click to disable."
                                                : "Subtitles Disabled: Captions are hidden and will not be downloaded. Click to enable automatic subtitle download."
                                    }
                                >
                                    <Subtitles size={15} className="shrink-0" />
                                    <span className="hidden sm:inline">
                                        {hasSubtitles === false ? "No Subs" : includeSubtitles ? "Subs: On" : "Subs: Off"}
                                    </span>
                                </button>
                            )}

                            <button
                                type="button"
                                onClick={() => setIsScheduleOpen(true)}
                                disabled={isStartingDownload}
                                className={`px-3.5 py-2.5 sm:py-3 rounded-xl border transition-all cursor-pointer shadow-2xs shrink-0 flex items-center justify-center ${activeScheduleTime
                                    ? "bg-accent text-white border-accent"
                                    : "bg-surface-2 hover:bg-surface-3 border-border-subtle text-secondary hover:text-accent"
                                    }`}
                                title={activeScheduleTime ? `Download scheduled for ${activeScheduleTime}. Click to edit schedule.` : "Schedule Download (Night Mode / Off-Peak Queue)"}
                            >
                                <Moon size={16} className="shrink-0" />
                            </button>
                        </div>
                    </div>

                    {/* Active Schedule Notification Banner */}
                    {activeScheduleTime && (
                        <div className="p-2.5 rounded-xl bg-accent/15 border border-accent/30 flex items-center justify-between text-caption text-primary animate-in fade-in duration-fast">
                            <span className="flex items-center gap-1.5 font-medium">
                                <Moon size={14} className="text-accent shrink-0" />
                                <span>Download scheduled for <strong className="text-accent">{activeScheduleTime}</strong></span>
                            </span>
                            <button
                                type="button"
                                onClick={handleCancelSchedule}
                                className="text-status-danger hover:underline text-[11px] font-semibold cursor-pointer shrink-0 ml-2"
                            >
                                Cancel Schedule
                            </button>
                        </div>
                    )}

                </div>
            </div>

            {/* Schedule Download Modal */}
            {isScheduleOpen && (
                <div className="fixed inset-0 z-50 bg-black/60 backdrop-blur-sm flex items-center justify-center p-4 animate-in fade-in duration-fast">
                    <div className="bg-surface-1 border border-border-subtle rounded-2xl p-6 max-w-md w-full shadow-floating space-y-4">
                        <div className="flex items-center justify-between pb-2 border-b border-border-subtle">
                            <div className="flex items-center gap-2.5">
                                <div className="w-8 h-8 rounded-lg bg-accent-subtle text-accent flex items-center justify-center">
                                    <Calendar size={16} />
                                </div>
                                <div>
                                    <h3 className="font-bold text-body text-primary">Schedule Download</h3>
                                    <p className="text-caption text-secondary">Set a future time for automated download</p>
                                </div>
                            </div>
                            <button
                                type="button"
                                onClick={() => setIsScheduleOpen(false)}
                                className="p-1 rounded-lg text-tertiary hover:text-primary transition-colors cursor-pointer"
                            >
                                <X size={16} />
                            </button>
                        </div>

                        <div className="space-y-3">
                            <label className="text-caption font-bold text-primary block">
                                Choose Start Date & Time
                            </label>
                            <input
                                type="datetime-local"
                                value={scheduleDateTime}
                                onChange={(e) => {
                                    setScheduleDateTime(e.target.value);
                                    setSelectedSchedulePreset(null);
                                }}
                                className="w-full px-3 py-2.5 rounded-xl bg-surface-2 border border-border-subtle text-body-sm font-semibold text-primary outline-none focus:border-accent"
                            />

                            {/* Quick Presets */}
                            <div className="space-y-1.5 pt-1">
                                <span className="text-[11px] font-bold text-tertiary uppercase tracking-wider">Quick Presets:</span>
                                <div className="grid grid-cols-3 gap-2">
                                    <button
                                        type="button"
                                        onClick={() => setSchedulePreset("1h", 1)}
                                        className={`py-1.5 px-2 rounded-lg text-caption font-semibold border transition-all cursor-pointer ${
                                            selectedSchedulePreset === "1h"
                                                ? "bg-accent/20 border-accent text-accent font-bold shadow-xs"
                                                : "bg-surface-2 hover:bg-surface-3 text-secondary hover:text-primary border-border-subtle"
                                        }`}
                                    >
                                        In 1 Hour
                                    </button>
                                    <button
                                        type="button"
                                        onClick={() => setSchedulePreset("tonight", 0, 2)}
                                        className={`py-1.5 px-2 rounded-lg text-caption font-semibold border transition-all cursor-pointer ${
                                            selectedSchedulePreset === "tonight"
                                                ? "bg-accent/20 border-accent text-accent font-bold shadow-xs"
                                                : "bg-surface-2 hover:bg-surface-3 text-secondary hover:text-primary border-border-subtle"
                                        }`}
                                    >
                                        Tonight 2 AM
                                    </button>
                                    <button
                                        type="button"
                                        onClick={() => setSchedulePreset("tomorrow", 0, 8)}
                                        className={`py-1.5 px-2 rounded-lg text-caption font-semibold border transition-all cursor-pointer ${
                                            selectedSchedulePreset === "tomorrow"
                                                ? "bg-accent/20 border-accent text-accent font-bold shadow-xs"
                                                : "bg-surface-2 hover:bg-surface-3 text-secondary hover:text-primary border-border-subtle"
                                        }`}
                                    >
                                        Tomorrow 8 AM
                                    </button>
                                </div>
                            </div>
                        </div>

                        <div className="flex items-center justify-end gap-2.5 pt-3 border-t border-border-subtle">
                            <button
                                type="button"
                                onClick={() => setIsScheduleOpen(false)}
                                className="px-4 py-2 rounded-xl bg-surface-2 hover:bg-surface-3 text-secondary text-caption font-bold transition-colors cursor-pointer"
                            >
                                Cancel
                            </button>
                            <button
                                type="button"
                                onClick={handleConfirmSchedule}
                                className="px-5 py-2 rounded-xl bg-accent hover:bg-accent-hover text-white text-caption font-bold shadow-sm transition-all cursor-pointer"
                            >
                                Confirm Schedule
                            </button>
                        </div>
                    </div>
                </div>
            )}
        </div>
    );
}