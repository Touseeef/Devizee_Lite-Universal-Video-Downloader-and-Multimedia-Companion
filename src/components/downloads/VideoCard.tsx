import { useState, useRef, useEffect, useMemo } from "react";
import type { RefObject } from "react";
import {
    AlertCircle,
    Bookmark,
    Calendar,
    CheckCircle2,
    Download,
    Film,
    Folder,
    Loader2,
    Maximize2,
    Minimize2,
    Moon,
    Music,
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
import type { DownloadRecord, FormatOption, VideoInfo } from "../../types";
import type { TranslationKey } from "../../lib/i18n";
import { attachEqualizerToMedia, ensureAudioContext } from "../../lib/audioContext";

const STANDARD_RESOLUTIONS = ["1080p", "720p", "480p", "360p", "Best", "4K"] as const;

function matchFormat(std: string, formats: FormatOption[]): FormatOption | undefined {
    return formats.find((f) => {
        const res = (f.resolution || "").toLowerCase();
        const lbl = (f.label || "").toLowerCase();
        if (std === "1080p") return res === "1080p" || lbl.includes("1080p");
        if (std === "720p") return res === "720p" || lbl.includes("720p");
        if (std === "480p") return res === "480p" || lbl.includes("480p");
        if (std === "360p") return res === "360p" || lbl.includes("360p");
        if (std === "Best") return res === "max" || lbl.includes("best") || lbl.includes("auto-mux");
        if (std === "4K") return res === "2160p" || lbl.includes("4k") || lbl.includes("2160p");
        return false;
    });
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

    useEffect(() => {
        if (!selectedFormat && videoInfo.video_formats && videoInfo.video_formats.length > 0) {
            const defaultFmt = matchFormat("1080p", videoInfo.video_formats)
                || matchFormat("Best", videoInfo.video_formats)
                || videoInfo.video_formats[0];
            if (defaultFmt) {
                setSelectedFormat({
                    ...defaultFmt,
                    ext: "mp4",
                    label: defaultFmt.label,
                });
            }
        }
    }, [videoInfo.video_formats, selectedFormat, setSelectedFormat]);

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
    };

    const folderOptions = useMemo(() => {
        const list: { label: string; path: string }[] = [];
        const seen = new Set<string>();

        if (settings?.saveFolder) {
            const short = settings.saveFolder.split(/[\\/]/).filter(Boolean).pop() || settings.saveFolder;
            list.push({ label: `Default (${short})`, path: settings.saveFolder });
            seen.add(settings.saveFolder.replace(/\\/g, "/").toLowerCase());
        }
        if (settings?.videoFolder) {
            const norm = settings.videoFolder.replace(/\\/g, "/").toLowerCase();
            if (!seen.has(norm)) {
                const short = settings.videoFolder.split(/[\\/]/).filter(Boolean).pop() || settings.videoFolder;
                list.push({ label: `Videos (${short})`, path: settings.videoFolder });
                seen.add(norm);
            }
        }
        if (settings?.audioFolder) {
            const norm = settings.audioFolder.replace(/\\/g, "/").toLowerCase();
            if (!seen.has(norm)) {
                const short = settings.audioFolder.split(/[\\/]/).filter(Boolean).pop() || settings.audioFolder;
                list.push({ label: `Music (${short})`, path: settings.audioFolder });
                seen.add(norm);
            }
        }
        for (const rf of recentFolders) {
            const norm = rf.replace(/\\/g, "/").toLowerCase();
            if (!seen.has(norm)) {
                const short = rf.split(/[\\/]/).filter(Boolean).pop() || rf;
                list.push({ label: short, path: rf });
                seen.add(norm);
            }
        }
        return list;
    }, [settings?.saveFolder, settings?.videoFolder, settings?.audioFolder, recentFolders]);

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
            const fmtId = selectedFormat?.format_id || "best";
            const ext = selectedFormat?.ext || (isAudioSelected ? "mp3" : "mp4");
            const isAud = !!selectedFormat?.is_audio_only;
            const label = selectedFormat?.label || (isAud ? "Audio (MP3)" : "Best Video");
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
        <div className="bg-surface-1 rounded-2xl p-5 border border-border-subtle relative overflow-hidden animate-in fade-in slide-in-from-bottom-2 duration-fast shadow-sm space-y-4">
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
                                        {videoPlaybackError && (
                                            <div className="absolute inset-0 z-30 bg-black/92 backdrop-blur-md flex flex-col items-center justify-center p-6 text-center animate-in fade-in duration-fast rounded-xl overflow-hidden">
                                                <div className="w-10 h-10 rounded-full bg-status-warning/15 text-status-warning flex items-center justify-center mb-2.5">
                                                    <AlertCircle size={22} />
                                                </div>
                                                <p className="text-white text-body-sm font-semibold">Direct Stream Protected by Platform</p>
                                                <p className="text-secondary text-[11.5px] max-w-sm mt-1.5 leading-relaxed">
                                                    Twitter/X, TikTok, and Instagram CDNs block external players from hotlink streaming. You can download the full video with 1-click to watch it in Devizee's built-in Multimedia Player.
                                                </p>
                                                <div className="flex items-center gap-2.5 mt-4 flex-wrap justify-center">
                                                    <button
                                                        type="button"
                                                        onClick={onDownloadClick}
                                                        disabled={isStartingDownload}
                                                        className="px-4 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white text-caption font-bold flex items-center gap-2 transition-all cursor-pointer shadow-md hover:scale-[1.02] active:scale-[0.98]"
                                                        title="Download complete video to watch in Multimedia Hub"
                                                    >
                                                        <Download size={14} className="stroke-[2.5]" />
                                                        <span>Download & Watch</span>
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
                                                    <AlertCircle size={22} className="text-status-warning mb-2" />
                                                    <span>Direct preview unavailable. Use download button to fetch media.</span>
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
                                    className={`px-3 py-1.5 rounded-lg text-caption font-semibold flex items-center gap-1.5 transition-all shadow-2xs cursor-pointer border ${isAudioPreviewing
                                        ? "bg-accent text-white border-accent ring-1 ring-accent"
                                        : "bg-surface-2 hover:bg-surface-3 text-primary border-border-subtle hover:border-accent/40"
                                        }`}
                                    title="Stream lightweight audio only to check contents and save network bandwidth"
                                >
                                    {isAudioPreviewing ? (
                                        <>
                                            <VolumeX size={13} className="text-white animate-pulse" />
                                            <span>{t("pause_audio")}</span>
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
                        {isAudioPreviewing && (() => {
                            const effectivePreviewDuration = Number.isFinite(previewDuration) && previewDuration > 0
                                ? previewDuration
                                : (videoInfo?.duration || 0);
                            return (
                                <div className="mt-3 p-3 rounded-xl bg-surface-2/70 border border-border-subtle space-y-2 animate-in fade-in duration-fast">
                                    <div className="flex items-center justify-between text-caption text-secondary font-mono text-[10px]">
                                        <span className="flex items-center gap-1.5 text-accent font-semibold">
                                            <Volume2 size={12} className="animate-pulse" />
                                            <span>Playing Audio Preview</span>
                                            <WaveformVisualizer
                                                mediaElement={audioRef.current}
                                                isPlaying={isAudioElementPlaying}
                                            />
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
                                <label className="text-[10px] uppercase font-bold tracking-wider text-tertiary">
                                    🎬 Video Formats
                                </label>
                                <span className="px-2 py-0.5 rounded-md text-[10px] font-bold bg-surface-2 text-accent border border-border-subtle shadow-2xs">
                                    MP4 <span className="opacity-70 font-normal text-[9px] hidden sm:inline">(Universal)</span>
                                </span>
                            </div>
                            {!isAudioSelected && selectedFormat && (
                                <span className="text-[11px] text-accent font-semibold">
                                    Active: {selectedFormat.label} [MP4]
                                </span>
                            )}
                        </div>
                        <div className="flex flex-wrap items-center gap-2">
                            {isAnalyzing || !videoInfo.video_formats || videoInfo.video_formats.length === 0 ? (
                                <div className="flex flex-wrap items-center gap-2">
                                    {STANDARD_RESOLUTIONS.map((resKey) => (
                                        <button
                                            key={resKey}
                                            type="button"
                                            disabled
                                            className="px-2.5 sm:px-3 py-1 sm:py-1.5 rounded-lg text-xs sm:text-caption font-semibold border border-border-subtle bg-surface-2 text-secondary opacity-40 cursor-not-allowed pointer-events-none"
                                            title="Probing available resolutions..."
                                        >
                                            {resKey}
                                        </button>
                                    ))}
                                    <div className="flex items-center gap-1.5 px-2 py-1 text-[11px] text-tertiary font-medium animate-pulse">
                                        <Loader2 size={11} className="animate-spin text-accent" />
                                        <span>Probing resolutions...</span>
                                    </div>
                                </div>
                            ) : (
                                <>
                                    {STANDARD_RESOLUTIONS.map((resKey) => {
                                        const matched = matchFormat(resKey, videoInfo.video_formats || []);
                                        if (!matched) {
                                            return (
                                                <button
                                                    key={resKey}
                                                    type="button"
                                                    disabled
                                                    className="px-2.5 sm:px-3 py-1 sm:py-1.5 rounded-lg text-xs sm:text-caption font-semibold border border-border-subtle bg-surface-2 text-tertiary opacity-30 cursor-not-allowed pointer-events-none"
                                                    title={`${resKey} unavailable for this media`}
                                                >
                                                    {resKey}
                                                </button>
                                            );
                                        }
                                        const isSelected = selectedFormat?.format_id === matched.format_id && !selectedFormat?.is_audio_only;
                                        return (
                                            <button
                                                key={resKey}
                                                type="button"
                                                onClick={() => {
                                                    setSelectedFormat({
                                                        ...matched,
                                                        ext: "mp4",
                                                        label: matched.label,
                                                    });
                                                }}
                                                className={`px-2.5 sm:px-3 py-1 sm:py-1.5 rounded-lg text-xs sm:text-caption font-semibold transition-all border cursor-pointer whitespace-nowrap ${isSelected
                                                    ? "bg-accent/15 text-accent border-accent ring-2 ring-accent/40 font-bold shadow-xs"
                                                    : "bg-surface-2 text-primary border-border-subtle hover:border-accent/40 hover:bg-surface-3"
                                                    }`}
                                                title={`Download video in ${matched.label} as MP4`}
                                            >
                                                {resKey}
                                            </button>
                                        );
                                    })}

                                    {(() => {
                                        const matchedFormatIds = new Set(
                                            STANDARD_RESOLUTIONS
                                                .map((k) => matchFormat(k, videoInfo.video_formats || []))
                                                .filter(Boolean)
                                                .map((f) => f!.format_id)
                                        );
                                        const extraFormats = (videoInfo.video_formats || []).filter(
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
                                                className={`px-2 sm:px-2.5 py-1 sm:py-1.5 rounded-lg text-xs sm:text-caption font-medium outline-none cursor-pointer border whitespace-nowrap ${isDropdownSelected
                                                    ? "bg-accent/15 text-accent border-accent ring-2 ring-accent/40 font-bold"
                                                    : "bg-surface-2 text-primary border-border-subtle hover:border-accent/40"
                                                    }`}
                                                title="Select more video resolutions"
                                            >
                                                <option value="" disabled>More Resolutions...</option>
                                                {extraFormats.map((f) => (
                                                    <option key={f.format_id + f.label} value={f.format_id} className="bg-surface-1 text-primary">
                                                        {f.label}
                                                    </option>
                                                ))}
                                            </select>
                                        );
                                    })()}
                                </>
                            )}
                        </div>
                    </div>

                    {/* Divider between Video and Audio */}
                    <div className="border-t border-border-subtle/50 my-1" />

                    {/* Section 2: Audio Extraction Formats */}
                    <div className="space-y-1.5">
                        <div className="flex items-center justify-between">
                            <label className="text-[10px] uppercase font-bold tracking-wider text-tertiary">
                                🎵 Audio Formats (Audio Extraction)
                            </label>
                            {isAudioSelected && selectedFormat && (
                                <span className="text-[11px] text-accent font-semibold">Active: {selectedFormat.label}</span>
                            )}
                        </div>
                        <div className="flex flex-wrap items-center gap-2">
                            {isAnalyzing ? (
                                <div className="flex items-center gap-2 py-1">
                                    <div className="flex items-center gap-2 px-3 py-1.5 rounded-lg bg-surface-2 text-secondary text-caption border border-border-subtle animate-pulse">
                                        <Loader2 size={12} className="animate-spin text-accent" />
                                        <span>Probing audio streams...</span>
                                    </div>
                                    <div className="h-7 w-16 rounded-lg bg-surface-2/50 animate-pulse border border-border-subtle/40" />
                                </div>
                            ) : (
                                (videoInfo.audio_formats && videoInfo.audio_formats.length > 0
                                    ? videoInfo.audio_formats
                                    : [
                                        { format_id: "bestaudio/best", label: "MP3 (320 kbps)", ext: "mp3", is_audio_only: true, resolution: null, filesize_approx: null },
                                        { format_id: "bestaudio/best", label: "M4A (256 kbps AAC)", ext: "m4a", is_audio_only: true, resolution: null, filesize_approx: null },
                                        { format_id: "bestaudio/best", label: "FLAC (Lossless)", ext: "flac", is_audio_only: true, resolution: null, filesize_approx: null },
                                        { format_id: "bestaudio/best", label: "WAV (Uncompressed)", ext: "wav", is_audio_only: true, resolution: null, filesize_approx: null },
                                    ]
                                ).slice(0, 4).map((f) => {
                                    const isSelected = !!selectedFormat?.is_audio_only && (selectedFormat.ext?.toLowerCase() === f.ext?.toLowerCase());
                                    return (
                                        <button
                                            key={f.format_id + f.label + f.ext}
                                            type="button"
                                            onClick={() => setSelectedFormat(f)}
                                            className={`px-2.5 sm:px-3 py-1 sm:py-1.5 rounded-lg text-xs sm:text-caption font-semibold transition-all border cursor-pointer whitespace-nowrap ${isSelected
                                                ? "bg-accent/15 text-accent border-accent ring-2 ring-accent/40 font-bold shadow-xs"
                                                : "bg-surface-2 text-primary border-border-subtle hover:border-accent/40 hover:bg-surface-3"
                                                }`}
                                            title={`Extract audio stream as ${f.label}`}
                                        >
                                            🎵 {f.label}
                                        </button>
                                    );
                                })
                            )}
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
                        {/* Destination Folder */}
                        <div className="flex-1 min-w-0 flex flex-col gap-1">
                            <label className="text-[10px] uppercase font-bold tracking-wider text-tertiary block leading-none">Destination</label>
                            <div className="flex items-center gap-1.5 w-full">
                                <button
                                    type="button"
                                    onClick={handleBrowseCustomFolder}
                                    className="flex-1 min-w-0 h-10 flex items-center justify-between px-3 rounded-xl bg-surface-2 hover:bg-surface-3 border border-border-subtle text-caption transition-all text-left group cursor-pointer shadow-2xs"
                                    title="Click to choose a custom save folder for this specific file"
                                >
                                    <div className="flex items-center gap-2 min-w-0">
                                        <Folder size={14} className="text-accent shrink-0" />
                                        <span className="truncate font-medium text-primary">
                                            {displayFolder}
                                        </span>
                                    </div>
                                    <span className="px-2.5 py-1 rounded-lg bg-surface-3 hover:bg-accent text-primary hover:text-white border border-border-subtle font-bold text-[11px] shadow-2xs transition-colors shrink-0 ml-2">
                                        Change...
                                    </span>
                                </button>
                                <select
                                    value=""
                                    onChange={(e) => {
                                        const val = e.target.value;
                                        if (val === "__browse__") {
                                            handleBrowseCustomFolder();
                                        } else if (val) {
                                            handleSelectFolder(val);
                                        }
                                    }}
                                    className="h-10 px-2 rounded-xl bg-surface-2 hover:bg-surface-3 border border-border-subtle text-caption font-semibold text-secondary hover:text-primary outline-none cursor-pointer shrink-0 shadow-2xs"
                                    title="Quick Destination Switcher: Recent Folders & Browse"
                                >
                                    <option value="" disabled>Location ▾</option>
                                    {folderOptions.map((f) => (
                                        <option key={f.path} value={f.path} className="bg-surface-1 text-primary">
                                            {f.label}
                                        </option>
                                    ))}
                                    <option value="__browse__" className="bg-surface-1 text-accent font-semibold">
                                        📂 Browse...
                                    </option>
                                </select>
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