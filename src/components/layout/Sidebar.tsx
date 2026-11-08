// src/components/layout/Sidebar.tsx
import type { RefObject } from "react";
import {
    Bell,
    Download,
    Film,
    Gauge,
    HelpCircle,
    LayoutDashboard,
    Music,
    PanelLeftClose,
    PanelLeftOpen,
    Pause,
    Play,
    Settings as SettingsIcon,
    SkipBack,
    SkipForward,
    Sliders,
} from "lucide-react";
import { SidebarNavItem } from "./SidebarNavItem";
import { ThemeDropdown } from "../common/ThemeDropdown";
import { AudioOutputDropdown } from "../common/AudioOutputDropdown";
import { EqualizerDropdown } from "../common/EqualizerDropdown";
import logo from "../../assets/devizee-logo.png";
import type { DownloadRecord, NowPlaying, TabType, PlaySource } from "../../types";
import type { TranslationKey } from "../../lib/i18n";

export function Sidebar({
    collapsed = false,
    onToggleCollapse,
    onOpenWelcome,
    activeTab,
    setActiveTab,
    onScrollToTop,
    activeCount,
    queuedCount: _queuedCount,
    activeDownload,
    activeDownloads = [],
    nowPlaying,
    audioRef: _audioRef,
    videoElementRef: _videoElementRef,
    theme,
    handleThemeChange,
    audioDevices = [],
    selectedAudioDevice = "default",
    onSelectAudioDevice,
    selectedEqPreset = "flat",
    onSelectEqPreset,
    playSource = "none",
    t,
    unreadAnnouncementsCount = 0,
    onOpenAnnouncements,
}: {
    collapsed?: boolean;
    onToggleCollapse?: () => void;
    activeTab: TabType;
    setActiveTab: (tab: TabType) => void;
    onScrollToTop?: () => void;
    activeCount: number;
    queuedCount: number;
    activeDownload?: DownloadRecord | null;
    activeDownloads?: DownloadRecord[];
    nowPlaying: NowPlaying;
    audioRef: RefObject<HTMLAudioElement | null>;
    videoElementRef: RefObject<HTMLVideoElement | null>;
    theme: string;
    handleThemeChange: (theme: string) => void;
    audioDevices?: MediaDeviceInfo[];
    selectedAudioDevice?: string;
    onSelectAudioDevice?: (deviceId: string) => void;
    selectedEqPreset?: string;
    onSelectEqPreset?: (presetId: string) => void;
    playSource?: PlaySource;
    t?: (key: TranslationKey) => string;
    onOpenWelcome?: () => void;
    unreadAnnouncementsCount?: number;
    onOpenAnnouncements?: () => void;
}) {
    const pillVisible = nowPlaying.type !== "none";
    const pillPlaying = pillVisible && nowPlaying.state === "playing";

    const originTab: TabType = (nowPlaying.source === "multimedia" || (!nowPlaying.source && playSource !== "livePlaylist"))
        ? "multimedia"
        : "dashboard";
    const isOnOriginTab = activeTab === originTab;

    const handleTabClick = (tab: TabType) => {
        if (activeTab === tab) {
            onScrollToTop?.();
        } else {
            setActiveTab(tab);
        }
    };

    return (
        <aside
            className={`${collapsed ? "w-[64px]" : "w-60"
                } bg-surface-1 border-r border-border-subtle flex flex-col shrink-0 transition-[width] duration-200`}
        >
            {/* Branding — drag region */}
            <div
                data-tauri-drag-region
                className={`border-b border-border-subtle flex items-center ${
                    collapsed ? "justify-center py-3 flex-col gap-2.5" : "px-4 py-4 gap-2"
                }`}
            >
                <button
                    type="button"
                    onClick={() => handleTabClick("dashboard")}
                    className="flex items-center gap-3 min-w-0 flex-1 text-left cursor-pointer group hover:opacity-85 transition-opacity"
                    title="Go to Dashboard"
                >
                    <img
                        src={logo}
                        alt="Devizee"
                        className="w-8 h-8 shrink-0 pointer-events-none group-hover:scale-105 transition-transform"
                        draggable={false}
                    />
                    {!collapsed && (
                        <div className="min-w-0 flex-1">
                            <div className="font-bold text-body-sm tracking-tight text-primary leading-tight group-hover:text-accent transition-colors">
                                Devizee Lite
                            </div>
                            <div className="text-[10px] text-tertiary leading-tight truncate" title="Universal Video Downloader & Multimedia Companion">
                                Universal Video Downloader & Multimedia Companion
                            </div>
                        </div>
                    )}
                </button>

                {/* When expanded: show Bell, Help, and Collapse button in a neat row */}
                {!collapsed ? (
                    <div className="flex items-center gap-1 shrink-0">
                        {onOpenAnnouncements && (
                            <button
                                type="button"
                                onClick={onOpenAnnouncements}
                                className="relative p-1.5 rounded-lg text-tertiary hover:text-accent hover:bg-surface-2 transition-colors cursor-pointer"
                                title={unreadAnnouncementsCount > 0 ? `Announcements & Updates (${unreadAnnouncementsCount} new)` : "Announcements & Updates"}
                            >
                                <Bell size={15} />
                                {unreadAnnouncementsCount > 0 && (
                                    <span className="absolute top-1 right-1 w-2 h-2 rounded-full bg-accent ring-2 ring-surface-1 animate-pulse" />
                                )}
                            </button>
                        )}

                        {onOpenWelcome && (
                            <button
                                type="button"
                                onClick={onOpenWelcome}
                                className="p-1.5 rounded-lg text-tertiary hover:text-accent hover:bg-surface-2 transition-colors cursor-pointer"
                                title="Quick Start Guide & Compatibility"
                            >
                                <HelpCircle size={15} />
                            </button>
                        )}

                        {onToggleCollapse && (
                            <button
                                type="button"
                                onClick={onToggleCollapse}
                                className="p-1.5 rounded-lg text-tertiary hover:text-primary hover:bg-surface-2 transition-colors cursor-pointer"
                                title="Collapse to Icons Only"
                            >
                                <PanelLeftClose size={15} />
                            </button>
                        )}
                    </div>
                ) : (
                    /* When collapsed: render the Expand button cleanly centered with no clipping */
                    onToggleCollapse && (
                        <button
                            type="button"
                            onClick={onToggleCollapse}
                            className="w-8 h-8 flex items-center justify-center rounded-lg text-tertiary hover:text-primary hover:bg-surface-2 transition-colors cursor-pointer"
                            title="Expand Sidebar"
                        >
                            <PanelLeftOpen size={16} />
                        </button>
                    )
                )}
            </div>

            {/* Navigation (4 Curated Tabs for Devizee Lite) */}
            <nav className={`flex-1 overflow-y-auto ${collapsed ? "p-2 space-y-1" : "p-3 space-y-1"}`}>
                <SidebarNavItem
                    active={activeTab === "dashboard"}
                    onClick={() => handleTabClick("dashboard")}
                    icon={<LayoutDashboard size={16} />}
                    label={t ? t("nav_dashboard") : "Dashboard"}
                    collapsed={collapsed}
                />
                <SidebarNavItem
                    active={activeTab === "downloads"}
                    onClick={() => handleTabClick("downloads")}
                    icon={<Download size={16} />}
                    label={t ? t("nav_downloads") : "Downloads"}
                    badge={activeCount > 0 ? activeCount : undefined}
                    collapsed={collapsed}
                />
                <SidebarNavItem
                    active={activeTab === "multimedia"}
                    onClick={() => handleTabClick("multimedia")}
                    icon={<Film size={16} />}
                    label={t ? t("nav_multimedia") : "Multimedia"}
                    collapsed={collapsed}
                />
                <SidebarNavItem
                    active={activeTab === "settings"}
                    onClick={() => handleTabClick("settings")}
                    icon={<SettingsIcon size={16} />}
                    label={t ? t("nav_settings") : "Settings"}
                    collapsed={collapsed}
                />
            </nav>

            {/* Sleek Mini-Player — Track title, thumbnail, transport controls, slim progress bar (hidden when already on origin tab) */}
            {pillVisible && !isOnOriginTab && (
                <div
                    onClick={() => {
                        setActiveTab(originTab);
                    }}
                    className={`rounded-xl bg-surface-2 border border-border-subtle hover:border-accent/40 transition-all cursor-pointer shadow-2xs group ${
                        collapsed ? "mx-2 mb-2 p-2 flex flex-col items-center justify-center gap-1.5" : "mx-3 mb-3 p-2.5 space-y-2"
                    }`}
                    title={collapsed ? `${pillPlaying ? "Playing" : "Paused"} ${nowPlaying.type} — Click to view in ${originTab === "dashboard" ? "Dashboard" : "Multimedia Hub"}` : `Click to view active playback in ${originTab === "dashboard" ? "Dashboard" : "Multimedia Hub"}`}
                >
                    {collapsed ? (
                        <>
                            {nowPlaying.thumbnail ? (
                                <img
                                    src={nowPlaying.thumbnail}
                                    alt="Art"
                                    className="w-8 h-8 rounded-md object-cover ring-1 ring-border-subtle"
                                />
                            ) : (
                                <div className="w-8 h-8 rounded-md bg-surface-3 flex items-center justify-center text-accent">
                                    <Music size={14} />
                                </div>
                            )}
                            <button
                                type="button"
                                onClick={(e) => {
                                    e.stopPropagation();
                                    window.dispatchEvent(new CustomEvent("devizee-media-toggle-play"));
                                }}
                                className="w-7 h-7 rounded-full bg-accent text-white flex items-center justify-center shadow-xs hover:scale-105 active:scale-95 transition-transform"
                                title={pillPlaying ? "Pause" : "Play"}
                            >
                                {pillPlaying ? <Pause size={11} fill="currentColor" /> : <Play size={11} fill="currentColor" className="ml-0.5" />}
                            </button>
                        </>
                    ) : (
                        <>
                            {/* Track Info */}
                            <div className="flex items-center gap-2.5 min-w-0">
                                {nowPlaying.thumbnail ? (
                                    <img
                                        src={nowPlaying.thumbnail}
                                        alt="Cover"
                                        className="w-9 h-9 rounded-lg object-cover ring-1 ring-border-subtle shrink-0"
                                    />
                                ) : (
                                    <div className="w-9 h-9 rounded-lg bg-surface-3 flex items-center justify-center text-accent shrink-0">
                                        <Music size={16} />
                                    </div>
                                )}
                                <div className="min-w-0 flex-1">
                                    <div className="text-caption font-bold text-primary truncate leading-tight group-hover:text-accent transition-colors">
                                        {nowPlaying.title || `Playing ${nowPlaying.type}`}
                                    </div>
                                    <div className="flex items-center gap-1.5 text-[10px] text-tertiary mt-0.5">
                                        <span className={`inline-block w-1.5 h-1.5 rounded-full ${pillPlaying ? "bg-accent animate-pulse" : "bg-tertiary"}`} />
                                        <span className="capitalize">{nowPlaying.state}</span>
                                    </div>
                                </div>
                            </div>

                            {/* Transport Controls */}
                            <div className="flex items-center justify-between pt-0.5" onClick={(e) => e.stopPropagation()}>
                                <button
                                    type="button"
                                    onClick={() => window.dispatchEvent(new CustomEvent("devizee-media-prev"))}
                                    className="p-1 rounded-md text-tertiary hover:text-primary hover:bg-surface-3 transition-colors cursor-pointer"
                                    title="Previous Track"
                                >
                                    <SkipBack size={13} />
                                </button>
                                <button
                                    type="button"
                                    onClick={() => window.dispatchEvent(new CustomEvent("devizee-media-toggle-play"))}
                                    className="w-7 h-7 rounded-full bg-accent hover:bg-accent-hover text-white flex items-center justify-center shadow-xs hover:scale-105 active:scale-95 transition-all cursor-pointer"
                                    title={pillPlaying ? "Pause" : "Play"}
                                >
                                    {pillPlaying ? <Pause size={12} fill="currentColor" /> : <Play size={12} fill="currentColor" className="ml-0.5" />}
                                </button>
                                <button
                                    type="button"
                                    onClick={() => window.dispatchEvent(new CustomEvent("devizee-media-next"))}
                                    className="p-1 rounded-md text-tertiary hover:text-primary hover:bg-surface-3 transition-colors cursor-pointer"
                                    title="Next Track"
                                >
                                    <SkipForward size={13} />
                                </button>
                            </div>
                        </>
                    )}
                </div>
            )}

            {/* Active Download Speedometer Card — ONLY visible when navigated away from Downloads tab */}
            {(() => {
                const items = activeDownloads.length > 0
                    ? activeDownloads
                    : (activeDownload ? [activeDownload] : []);
                if (activeTab === "downloads" || items.length === 0) return null;

                return (
                    <div
                        onClick={() => setActiveTab("downloads")}
                        className={`cursor-pointer transition-all rounded-xl border border-accent/40 bg-accent-subtle/30 hover:bg-accent-subtle/50 group ${
                            collapsed ? "mx-2 mb-2 p-2 flex flex-col items-center justify-center relative" : "mx-3 mb-3 p-3 space-y-2.5"
                        }`}
                        title={
                            items.length === 1
                                ? `Active download: ${items[0].title} (${items[0].percent}%) — click to view in Downloads`
                                : `${items.length} downloads in progress — click to view in Downloads`
                        }
                    >
                        {collapsed ? (
                            <div className="relative flex flex-col items-center justify-center">
                                <Gauge size={16} className="shrink-0 animate-pulse text-accent" />
                                {items.length > 1 && (
                                    <span className="absolute -top-1.5 -right-2 px-1 min-w-[13px] h-3.5 rounded-full bg-accent text-[8.5px] font-bold text-white flex items-center justify-center shadow-xs">
                                        {items.length > 9 ? "9+" : items.length}
                                    </span>
                                )}
                                <span className="text-[9px] font-mono font-bold text-accent mt-1">
                                    {items[0].percent}%
                                </span>
                            </div>
                        ) : items.length === 1 ? (
                            <>
                                <div className="flex items-center justify-between text-caption">
                                    <div className="flex items-center gap-1.5 font-bold text-accent truncate">
                                        <Gauge size={14} className="shrink-0 animate-pulse text-accent" />
                                        <span className="truncate">{items[0].title}</span>
                                    </div>
                                    <span className="font-mono text-[11px] font-bold text-accent shrink-0 ml-1">
                                        {items[0].percent}%
                                    </span>
                                </div>

                                <div className="w-full bg-surface-2 rounded-full h-1.5 overflow-hidden">
                                    <div
                                        className="bg-accent h-full transition-all duration-300"
                                        style={{ width: `${Math.min(100, Math.max(0, items[0].percent))}%` }}
                                    />
                                </div>

                                <div className="flex items-center justify-between text-[10px] font-mono text-secondary">
                                    <span className="font-semibold text-primary">{items[0].speed || (items[0].status === "queued" ? "Queued" : "Downloading...")}</span>
                                    <span>{items[0].eta || ""}</span>
                                </div>
                            </>
                        ) : (
                            <>
                                <div className="flex items-center justify-between text-caption">
                                    <div className="flex items-center gap-1.5 font-bold text-accent truncate">
                                        <Gauge size={14} className="shrink-0 animate-pulse text-accent" />
                                        <span className="text-[11px] uppercase tracking-wider font-bold">Downloads</span>
                                    </div>
                                    <div className="flex items-center gap-1.5 shrink-0">
                                        {items[0].speed && (
                                            <span className="text-[10px] font-mono text-secondary truncate max-w-[75px]">
                                                {items[0].speed}
                                            </span>
                                        )}
                                        <span className="font-mono text-[10px] font-bold px-1.5 py-0.2 rounded-full bg-accent/20 text-accent">
                                            {items.length}
                                        </span>
                                    </div>
                                </div>

                                <div className="space-y-2 pt-0.5">
                                    {items.slice(0, 3).map((item, idx) => (
                                        <div key={item.id || idx} className="space-y-1">
                                            <div className="flex items-center justify-between text-[11px] leading-tight gap-1.5">
                                                <span className="truncate font-medium text-primary text-[10.5px]" title={item.title}>
                                                    {item.title}
                                                </span>
                                                <span className="font-mono text-[10px] font-bold text-accent shrink-0">
                                                    {item.status === "queued"
                                                        ? "Queued"
                                                        : item.status === "muxing"
                                                        ? "Muxing"
                                                        : item.status === "trimming"
                                                        ? "Trimming"
                                                        : `${item.percent}%`}
                                                </span>
                                            </div>
                                            <div className="w-full bg-surface-2 rounded-full h-1 overflow-hidden">
                                                <div
                                                    className={`h-full transition-all duration-300 ${
                                                        item.status === "queued" ? "bg-tertiary/40 w-full" : "bg-accent"
                                                    }`}
                                                    style={{
                                                        width: item.status === "queued" ? "100%" : `${Math.min(100, Math.max(0, item.percent))}%`,
                                                    }}
                                                />
                                            </div>
                                        </div>
                                    ))}
                                </div>

                                {items.length > 3 && (
                                    <div className="pt-1 flex items-center justify-between text-[10.5px] text-tertiary border-t border-border-subtle/40">
                                        <span className="font-semibold text-accent/90 bg-accent/15 px-2 py-0.5 rounded-full text-[9.5px]">
                                            +{items.length - 3} more
                                        </span>
                                        <span className="text-[10px] text-tertiary group-hover:text-primary transition-colors flex items-center gap-0.5">
                                            View all →
                                        </span>
                                    </div>
                                )}
                            </>
                        )}
                    </div>
                );
            })()}

            {/* Audio Output & Equalizer */}
            <div className={`border-t border-border-subtle ${collapsed ? "p-2 space-y-2" : "px-3 pt-3 pb-2 space-y-2.5"}`}>
                <div>
                    {!collapsed && (
                        <div className="text-[10px] uppercase text-tertiary font-semibold tracking-wider px-1 mb-1.5">
                            Audio Output
                        </div>
                    )}
                    <AudioOutputDropdown
                        audioDevices={audioDevices}
                        selectedDevice={selectedAudioDevice}
                        onSelectDevice={onSelectAudioDevice || (() => { })}
                        placement={collapsed ? "right" : "up"}
                        compact={collapsed}
                    />
                </div>

                <div>
                    {!collapsed && (
                        <div className="text-[10px] uppercase text-tertiary font-semibold tracking-wider px-1 mb-1.5 flex items-center justify-between">
                            <span>Equalizer</span>
                        </div>
                    )}
                    {collapsed ? (
                        <EqualizerDropdown
                            selectedPreset={selectedEqPreset}
                            onSelectPreset={onSelectEqPreset || (() => { })}
                            placement="right"
                            compact={true}
                        />
                    ) : (
                        <div className="flex items-center gap-1.5">
                            <div className="flex-1 min-w-0">
                                <EqualizerDropdown
                                    selectedPreset={selectedEqPreset}
                                    onSelectPreset={onSelectEqPreset || (() => { })}
                                    placement="up"
                                    compact={false}
                                />
                            </div>
                            <button
                                type="button"
                                onClick={() => {
                                    setActiveTab("settings");
                                    try { localStorage.setItem("devizee_settings_section", "audio"); } catch { }
                                    window.dispatchEvent(new CustomEvent("devizee-navigate-settings", { detail: { section: "audio" } }));
                                }}
                                className="h-8.5 w-8.5 rounded-lg bg-surface-2 hover:bg-surface-3 border border-border-subtle text-secondary hover:text-accent flex items-center justify-center transition-colors cursor-pointer shrink-0"
                                title="Equalizer Tuning in Settings"
                            >
                                <Sliders size={14} />
                            </button>
                        </div>
                    )}
                </div>
            </div>

            {/* Bottom section: quick actions in collapsed mode + Theme switcher */}
            <div className={`border-t border-border-subtle/50 ${collapsed ? "p-2 space-y-2 flex flex-col items-center" : "px-3 pb-3 pt-2"}`}>
                {collapsed && (
                    <div className="flex flex-col items-center gap-1 w-full pb-1 border-b border-border-subtle/40">
                        {onOpenAnnouncements && (
                            <button
                                type="button"
                                onClick={onOpenAnnouncements}
                                className="relative w-8 h-8 flex items-center justify-center rounded-lg text-tertiary hover:text-accent hover:bg-surface-2 transition-colors cursor-pointer"
                                title={unreadAnnouncementsCount > 0 ? `Announcements & Updates (${unreadAnnouncementsCount} new)` : "Announcements & Updates"}
                            >
                                <Bell size={15} />
                                {unreadAnnouncementsCount > 0 && (
                                    <span className="absolute top-1.5 right-1.5 w-2 h-2 rounded-full bg-accent ring-2 ring-surface-1 animate-pulse" />
                                )}
                            </button>
                        )}
                        {onOpenWelcome && (
                            <button
                                type="button"
                                onClick={onOpenWelcome}
                                className="w-8 h-8 flex items-center justify-center rounded-lg text-tertiary hover:text-accent hover:bg-surface-2 transition-colors cursor-pointer"
                                title="Quick Start Guide & Compatibility"
                            >
                                <HelpCircle size={15} />
                            </button>
                        )}
                    </div>
                )}
                {!collapsed && (
                    <div className="text-[10px] uppercase text-tertiary font-semibold tracking-wider px-1 mb-1.5">
                        Theme
                    </div>
                )}
                <ThemeDropdown
                    currentTheme={theme}
                    onSelectTheme={handleThemeChange}
                    placement={collapsed ? "right" : "up"}
                    fullWidth
                    compact={collapsed}
                />
            </div>
        </aside>
    );
}