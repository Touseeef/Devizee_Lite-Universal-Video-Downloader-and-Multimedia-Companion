import { useState, useEffect, useMemo, useRef } from "react";
import {
    AlertCircle,
    Check,
    ChevronDown,
    Clock,
    Copy,
    Cpu,
    Download,
    ExternalLink,
    FastForward,
    FolderOpen,
    Globe,
    KeyRound,
    Loader2,
    LogIn,
    Plus,
    RefreshCw,
    Search,
    Shield,
    Sliders,
    Sparkles,
    Trash2,
    Upload,
    Volume1,
    Volume2,
    VolumeX,
    X,
} from "lucide-react";
import { invoke } from "@tauri-apps/api/core";
import { listen } from "@tauri-apps/api/event";
import { check } from "@tauri-apps/plugin-updater";
import { relaunch } from "@tauri-apps/plugin-process";
import { SettingsSection } from "../common/SettingsSection";
import type { SessionStatus } from "../../types";
import { SettingRow, SettingToggle } from "../common/SettingRow";
import { ThemeDropdown } from "../common/ThemeDropdown";
import type { TranslationKey } from "../../lib/i18n";
import { VerticalEqSlider } from "../common/VerticalEqSlider";

import { currentEqGains, setGlobalEqualizerGains, EQ_PRESETS, getCustomEqPresets, saveCustomEqPreset, deleteCustomEqPreset, type EqPreset } from "../../lib/audioContext";

type SettingsTabId =
    | "general"
    | "downloads"
    | "connection"
    | "equalizer"
    | "accounts"
    | "advanced"
    | "about";

const EQ_FREQUENCIES = ["60Hz", "150Hz", "400Hz", "1kHz", "2.4kHz", "6kHz", "12kHz", "16kHz"];

const EQ_BAND_INFO = [
    {
        name: "Sub-Bass",
        freq: "60Hz",
        high: "Deep sub rumble, heavy punch, kick drums, synthetic 808s",
        low: "Cuts muddy low rumble, boominess, and microphone handling noise"
    },
    {
        name: "Bass",
        freq: "150Hz",
        high: "Warm bass body, bass guitar fullness, punch in rhythm tracks",
        low: "Removes boomy or hollow bass resonance, cleans muddy low-end"
    },
    {
        name: "Low-Mids",
        freq: "400Hz",
        high: "Warmth and weight in vocals, acoustic guitars, and brass instruments",
        low: "Clears boxy, 'cardboard' sound and indoor room reverberation"
    },
    {
        name: "Midrange",
        freq: "1kHz",
        high: "Vocal presence, speech clarity, dialogue projection in videos",
        low: "Reduces harsh, nasal, telephone-like vocal sharpness"
    },
    {
        name: "High-Mids",
        freq: "2.4kHz",
        high: "Crunch in guitars, vocal bite, snare snap, speech intelligibility",
        low: "Softens aggressive ear fatigue and shrill, piercing tones"
    },
    {
        name: "Presence",
        freq: "6kHz",
        high: "Vocal breath, definition, acoustic sparkle, snare drum crack",
        low: "Tames harsh sibilance ('s', 'sh', 'ch' sounds) and mouth clicks"
    },
    {
        name: "Brilliance",
        freq: "12kHz",
        high: "Crisp cymbals, open high-end sheen, detailed recording texture",
        low: "Reduces background tape/microphone hiss and harsh bright treble"
    },
    {
        name: "Air",
        freq: "16kHz",
        high: "Ultra-high air, acoustic atmosphere, delicate ambient space",
        low: "Eliminates high-frequency noise, electronic whine, and hiss"
    },
];

export function SettingsTab({
    t,
    settings,
    updateSetting,
    theme,
    handleThemeChange,
    audioDevices,
    selectedAudioDevice,
    handleDeviceChange,
    volume,
    isMuted,
    handleVolumeChange,
    toggleMute,
    handleToggleAutostart,
    handleBrowseFolder,
    openFolder,
    onOpenSupportedSites,
    selectedEqPreset = "flat",
    onSelectEqPreset,
    isYouTubePlaying = false,
    onEqAttemptWhenUnsupported,
    zoomLevel = 100,
    onZoomChange,
}: {
    t: (key: TranslationKey) => string;
    settings: any;
    updateSetting: (key: string, val: any) => void;
    theme: string;
    handleThemeChange: (theme: string) => void;
    audioDevices: MediaDeviceInfo[];
    selectedAudioDevice: string;
    handleDeviceChange: (deviceId: string) => void;
    volume: number;
    isMuted: boolean;
    handleVolumeChange: (v: number) => void;
    toggleMute: () => void;
    handleToggleAutostart: (enable: boolean) => void;
    handleBrowseFolder: (
        key:
            | "saveFolder"
            | "videoFolder"
            | "audioFolder"
            | "documentsFolder"
            | "generalFolder"
            | "compressedFolder"
            | "programsFolder"
            | "subtitlesFolder"
            | "tempFolder"
    ) => void;
    openFolder: (path?: string | null) => void;
    onOpenSupportedSites?: () => void;
    selectedEqPreset?: string;
    onSelectEqPreset?: (presetId: string) => void;
    isYouTubePlaying?: boolean;
    onEqAttemptWhenUnsupported?: () => void;
    zoomLevel?: number;
    onZoomChange?: (newZoom: number) => void;
}) {
    const [activeSection, setActiveSection] = useState<SettingsTabId>("general");
    const [eqBands, setEqBands] = useState<number[]>([...currentEqGains]);
    const [diagCopied, setDiagCopied] = useState(false);

    // Sync equalizer bands whenever selectedEqPreset changes from sidebar or elsewhere
    useEffect(() => {
        if (selectedEqPreset && selectedEqPreset !== "custom") {
            const p = EQ_PRESETS.find((x) => x.id === selectedEqPreset);
            if (p) {
                setEqBands([...p.gains]);
            }
        }
    }, [selectedEqPreset]);

    // Engine Core (yt-dlp) update state
    const [engineInfo, setEngineInfo] = useState<{ current_version: string; binary_path: string; is_custom_updated: boolean } | null>(null);
    const [engineUpdateCheck, setEngineUpdateCheck] = useState<{ current_version: string; latest_version: string; update_available: boolean } | null>(null);
    const [isCheckingEngine, setIsCheckingEngine] = useState(false);
    const [isUpdatingEngine, setIsUpdatingEngine] = useState(false);
    const [engineStatusMessage, setEngineStatusMessage] = useState<string | null>(null);

    const handleFetchEngineInfo = async () => {
        try {
            const info = await invoke<{ current_version: string; binary_path: string; is_custom_updated: boolean }>("get_engine_info");
            setEngineInfo(info);
        } catch (e: any) {
            console.error("Failed to get engine info:", e);
        }
    };

    const handleCheckEngineUpdate = async () => {
        setIsCheckingEngine(true);
        setEngineStatusMessage(null);
        try {
            const check = await invoke<{ current_version: string; latest_version: string; update_available: boolean }>("check_engine_update");
            setEngineUpdateCheck(check);
            if (!check.update_available) {
                setEngineStatusMessage(`Engine is up to date (v${check.current_version})`);
            }
        } catch (e: any) {
            setEngineStatusMessage(`Update check failed: ${e}`);
        } finally {
            setIsCheckingEngine(false);
        }
    };

    const [isCheckingAppUpdate, setIsCheckingAppUpdate] = useState(false);
    const [appUpdateAvailable, setAppUpdateAvailable] = useState<any>(null);
    const [appUpdateMessage, setAppUpdateMessage] = useState<string>("");
    const [isInstallingAppUpdate, setIsInstallingAppUpdate] = useState(false);
    const [appDownloadProgress, setAppDownloadProgress] = useState<number | null>(null);

    const handleCheckAppUpdate = async () => {
        setIsCheckingAppUpdate(true);
        setAppUpdateMessage("");
        try {
            const update = await check();
            if (update?.available) {
                setAppUpdateAvailable(update);
                setAppUpdateMessage(`Devizee Desktop v${update.version} is available!`);
            } else {
                setAppUpdateMessage("Devizee Lite is up to date (running v0.7.2).");
                setAppUpdateAvailable(null);
            }
        } catch (err: any) {
            const errStr = String(err);
            if (errStr.includes("Could not fetch a valid release JSON") || errStr.includes("404") || errStr.includes("not found") || errStr.includes("network")) {
                setAppUpdateMessage("You are running Devizee Lite v0.7.2 (Latest build). No remote update manifest found.");
            } else {
                setAppUpdateMessage(`Update check: ${errStr}`);
            }
        } finally {
            setIsCheckingAppUpdate(false);
        }
    };

    const handleInstallAppUpdate = async () => {
        if (!appUpdateAvailable) return;
        setIsInstallingAppUpdate(true);
        let downloaded = 0;
        let contentLength = 0;

        try {
            await appUpdateAvailable.downloadAndInstall((event: any) => {
                switch (event.event) {
                    case "Started":
                        contentLength = event.data.contentLength || 0;
                        break;
                    case "Progress":
                        downloaded += event.data.chunkLength;
                        if (contentLength > 0) {
                            setAppDownloadProgress(Math.round((downloaded / contentLength) * 100));
                        }
                        break;
                    case "Finished":
                        setAppDownloadProgress(100);
                        break;
                }
            });
            await relaunch();
        } catch (err: any) {
            setAppUpdateMessage(`Installation failed: ${err}`);
            setIsInstallingAppUpdate(false);
        }
    };

    const handleUpdateEngine = async () => {
        setIsUpdatingEngine(true);
        setEngineStatusMessage("Downloading latest yt-dlp binary from GitHub...");
        try {
            const res = await invoke<{ success: boolean; new_version: string; new_hash?: string; message: string }>("update_engine");
            setEngineStatusMessage(res.message);
            // Regression 3 fix: update baseline hash in localStorage immediately so SC-3 does not alert
            if (res.new_hash) {
                try {
                    const raw = localStorage.getItem("devizee_sidecar_hashes_v1");
                    const parsed = raw ? JSON.parse(raw) : {};
                    parsed.yt_dlp = res.new_hash;
                    localStorage.setItem("devizee_sidecar_hashes_v1", JSON.stringify(parsed));
                } catch (e) {
                    console.error("Failed to update sidecar baseline hash:", e);
                }
            }
            setEngineUpdateCheck(null);
            await handleFetchEngineInfo();
        } catch (e: any) {
            setEngineStatusMessage(`Upgrade failed: ${e}`);
        } finally {
            setIsUpdatingEngine(false);
        }
    };

    const [pairedExtension, setPairedExtension] = useState<string | null>(null);
    const [bridgeToken, setBridgeToken] = useState<string>("");
    const [tokenCopied, setTokenCopied] = useState<boolean>(false);

    const loadBridgeInfo = async () => {
        try {
            const token = await invoke<string>("get_bridge_token");
            setBridgeToken(token);
            const paired = await invoke<string | null>("get_paired_extension");
            setPairedExtension(paired);
        } catch (e) {
            console.error("Failed to load bridge info:", e);
        }
    };

    const handleResetPairing = async () => {
        try {
            await invoke("reset_extension_pairing");
            setPairedExtension(null);
        } catch (e) {
            console.error("Failed to reset pairing:", e);
        }
    };

    const handleCopyBridgeToken = async () => {
        if (!bridgeToken) return;
        try {
            await navigator.clipboard.writeText(bridgeToken);
            setTokenCopied(true);
            setTimeout(() => setTokenCopied(false), 2000);
        } catch (e) {
            console.error("Copy failed:", e);
        }
    };

    useEffect(() => {
        if (activeSection === "advanced") {
            handleFetchEngineInfo();
            loadBridgeInfo();
        }
    }, [activeSection]);

    const tabs: { id: SettingsTabId; label: string; icon: any }[] = [
        { id: "general", label: "General", icon: Sliders },
        { id: "downloads", label: "Downloads & Folders", icon: Download },
        { id: "connection", label: "Connection & Limits", icon: FastForward },
        { id: "equalizer", label: "Sound & Equalizer", icon: Volume2 },
        { id: "accounts", label: "Accounts & Sessions", icon: KeyRound },
        { id: "advanced", label: "Advanced & Engine", icon: Cpu },
        { id: "about", label: "About & Roadmap", icon: Shield },
    ];

    // In-App Authentication & Session Management
    const [sessions, setSessions] = useState<SessionStatus[]>([]);
    const [activeLoginSite, setActiveLoginSite] = useState<string | null>(null);
    const [isSavingSession, setIsSavingSession] = useState(false);
    const [isOpeningLogin, setIsOpeningLogin] = useState(false);
    const [customSiteModalOpen, setCustomSiteModalOpen] = useState(false);
    const [customSiteName, setCustomSiteName] = useState("");
    const [customSiteUrl, setCustomSiteUrl] = useState("");
    const [authFeedback, setAuthFeedback] = useState<string | null>(null);

    const loadSessions = async () => {
        try {
            const list = await invoke<SessionStatus[]>("get_all_sessions");
            setSessions(list);
        } catch (err) {
            console.error("Failed to load sessions:", err);
        }
    };

    useEffect(() => {
        if (activeSection === "accounts") {
            loadSessions();
        }
    }, [activeSection]);

    useEffect(() => {
        let unlisten: (() => void) | null = null;
        listen<SessionStatus>("auth-session-updated", (event) => {
            loadSessions();
            if (activeLoginSite && activeLoginSite === event.payload.site) {
                setActiveLoginSite(null);
                setAuthFeedback(`Session for ${event.payload.site} successfully saved (${event.payload.cookie_count} cookies).`);
            }
        }).then((fn) => {
            unlisten = fn;
        });

        return () => {
            if (unlisten) unlisten();
        };
    }, [activeLoginSite]);

    const handleSignIn = async (site: string, customUrl?: string) => {
        setIsOpeningLogin(true);
        setAuthFeedback(null);
        try {
            await invoke("open_in_app_login", { site, customUrl: customUrl || null });
            setActiveLoginSite(site);
            setAuthFeedback(`Login window opened for ${site}. Complete login, then close the window or click "Finish & Save Session".`);
        } catch (err: any) {
            setAuthFeedback(`Failed to open login window: ${err}`);
        } finally {
            setIsOpeningLogin(false);
        }
    };

    const handleSaveSession = async (site: string) => {
        setIsSavingSession(true);
        try {
            const probe = await invoke<{ success: boolean; message: string }>("save_session_cookies", {
                site,
                probeUrl: null,
            });
            await loadSessions();
            if (probe.success) {
                setActiveLoginSite(null);
                setAuthFeedback(`Session saved for ${site}! ${probe.message}`);
            } else {
                setAuthFeedback(`Verification warning: ${probe.message} Please finish signing in before closing.`);
            }
        } catch (err: any) {
            setAuthFeedback(`Failed to save session cookies: ${err}`);
        } finally {
            setIsSavingSession(false);
        }
    };

    const handleClearSession = async (site: string) => {
        try {
            await invoke("clear_session", { site });
            await loadSessions();
            setAuthFeedback(`Session cleared for ${site}.`);
        } catch (err: any) {
            setAuthFeedback(`Failed to clear session: ${err}`);
        }
    };

    const [targetSiteForImport, setTargetSiteForImport] = useState<string | null>(null);
    const [isImportingCookies, setIsImportingCookies] = useState(false);
    const [installedBrowsers, setInstalledBrowsers] = useState<string[]>([]);
    const [importDropdownOpen, setImportDropdownOpen] = useState(false);
    const cookieFileInputRef = useRef<HTMLInputElement>(null);

    useEffect(() => {
        if (activeSection === "accounts") {
            invoke<string[]>("get_installed_browsers")
                .then((browsers) => setInstalledBrowsers(browsers || []))
                .catch((err) => console.error("Failed to load installed browsers:", err));
        }
    }, [activeSection]);

    const handleImportFromBrowser = async (browser: string) => {
        setImportDropdownOpen(false);
        setIsImportingCookies(true);
        setAuthFeedback(`Extracting cookies from ${browser}...`);
        try {
            const res = await invoke<{ success: boolean; sites: string[]; cookie_count: number; message: string }>(
                "import_cookies_from_browser",
                { browser }
            );
            await loadSessions();
            setAuthFeedback(res.message);
        } catch (err: any) {
            setAuthFeedback(String(err));
        } finally {
            setIsImportingCookies(false);
        }
    };

    const handleTriggerImport = (siteKey?: string) => {
        setTargetSiteForImport(siteKey || null);
        if (cookieFileInputRef.current) {
            cookieFileInputRef.current.value = "";
            cookieFileInputRef.current.click();
        }
    };

    const handleCookieFileSelected = async (e: React.ChangeEvent<HTMLInputElement>) => {
        const file = e.target.files?.[0];
        if (!file) return;
        setIsImportingCookies(true);
        setAuthFeedback(null);
        try {
            const text = await file.text();
            if (!text.trim()) {
                setAuthFeedback("Selected file is empty.");
                return;
            }
            const res = await invoke<{ success: boolean; sites: string[]; cookie_count: number; message: string }>(
                "import_cookies_text",
                {
                    site: targetSiteForImport || null,
                    content: text,
                }
            );
            await loadSessions();
            setAuthFeedback(`✅ ${res.message}`);
        } catch (err: any) {
            console.error("Failed to import cookies:", err);
            setAuthFeedback(`❌ ${err}`);
        } finally {
            setIsImportingCookies(false);
            setTargetSiteForImport(null);
        }
    };

    const POPULAR_PLATFORMS = [
        { key: "youtube", name: "YouTube", category: "video", desc: "Age-restricted, private videos, channel memberships", badgeColor: "text-red-500 bg-red-500/10 border-red-500/20" },
        { key: "coursera", name: "Coursera", category: "learning", desc: "Enrolled courses, video lectures, educational certificates", badgeColor: "text-blue-400 bg-blue-500/10 border-blue-500/20" },
        { key: "instagram", name: "Instagram", category: "social", desc: "Private reels, stories, follower-only posts", badgeColor: "text-pink-400 bg-pink-500/10 border-pink-500/20" },
        { key: "tiktok", name: "TikTok", category: "social", desc: "Age-gated videos, sound tracks, follower-only feeds", badgeColor: "text-cyan-400 bg-cyan-500/10 border-cyan-500/20" },
        { key: "twitter", name: "Twitter / X", category: "social", desc: "Age-restricted media, threads, spaces, exclusive feeds", badgeColor: "text-slate-300 bg-slate-500/10 border-slate-500/20" },
        { key: "reddit", name: "Reddit", category: "social", desc: "NSFW subreddits, quarantined posts, private media", badgeColor: "text-orange-400 bg-orange-500/10 border-orange-500/20" },
        { key: "vimeo", name: "Vimeo", category: "video", desc: "Password-protected showcases, On-Demand films", badgeColor: "text-sky-400 bg-sky-500/10 border-sky-500/20" },
        { key: "udemy", name: "Udemy", category: "learning", desc: "Paid video courses, course lectures, modules", badgeColor: "text-purple-400 bg-purple-500/10 border-purple-500/20" },
        { key: "patreon", name: "Patreon", category: "social", desc: "Patron-exclusive video posts, creator rewards", badgeColor: "text-rose-400 bg-rose-500/10 border-rose-500/20" },
        { key: "facebook", name: "Facebook", category: "social", desc: "Private group videos, friend-only reels", badgeColor: "text-blue-500 bg-blue-600/10 border-blue-600/20" },
        { key: "soundcloud", name: "SoundCloud", category: "video", desc: "Private audio tracks, GO+ streams, playlist sets", badgeColor: "text-amber-400 bg-amber-500/10 border-amber-500/20" },
        { key: "twitch", name: "Twitch", category: "video", desc: "Subscriber-only VODs, subscriber clips", badgeColor: "text-violet-400 bg-violet-500/10 border-violet-500/20" },
    ];

    const [quickDetectUrl, setQuickDetectUrl] = useState("");
    const [isDetectingUrl, setIsDetectingUrl] = useState(false);
    const [platformCategory, setPlatformCategory] = useState<"all" | "authenticated" | "learning" | "social" | "video">("all");
    const [siteSearch, setSiteSearch] = useState("");

    const handleDetectAndSignIn = async () => {
        const trimmed = quickDetectUrl.trim();
        if (!trimmed) return;
        setIsDetectingUrl(true);
        try {
            const detectedSite = await invoke<string | null>("resolve_site_from_url", { url: trimmed });
            const siteKey = detectedSite || "custom";
            await handleSignIn(siteKey, trimmed);
            setQuickDetectUrl("");
        } catch (err: any) {
            setAuthFeedback(`Failed to detect site: ${err}`);
        } finally {
            setIsDetectingUrl(false);
        }
    };

    const displayedPlatforms = useMemo(() => {
        const list = [...POPULAR_PLATFORMS];
        for (const s of sessions) {
            if (!list.some((p) => p.key === s.site)) {
                list.push({
                    key: s.site,
                    name: s.site.charAt(0).toUpperCase() + s.site.slice(1),
                    category: "custom",
                    desc: `Custom domain session (${s.file_path})`,
                    badgeColor: "text-purple-400 bg-purple-500/10 border-purple-500/20",
                });
            }
        }

        return list.filter((p) => {
            const s = sessions.find((x) => x.site === p.key);
            const isAuth = !!s?.is_authenticated && !s?.is_expired;

            if (platformCategory === "authenticated" && !isAuth) {
                return false;
            }
            if (platformCategory !== "all" && platformCategory !== "authenticated" && p.category !== platformCategory) {
                return false;
            }

            if (siteSearch.trim()) {
                const query = siteSearch.trim().toLowerCase();
                const matchName = p.name.toLowerCase().includes(query);
                const matchKey = p.key.toLowerCase().includes(query);
                const matchDesc = p.desc.toLowerCase().includes(query);
                if (!matchName && !matchKey && !matchDesc) return false;
            }

            return true;
        });
    }, [sessions, platformCategory, siteSearch]);

    const [customPresets, setCustomPresets] = useState<EqPreset[]>(() => getCustomEqPresets());
    const [customPresetName, setCustomPresetName] = useState("");
    const [isSavingPreset, setIsSavingPreset] = useState(false);

    useEffect(() => {
        const handleNav = (e: any) => {
            const sec = e.detail?.section;
            if (sec === "equalizer" || sec === "audio") setActiveSection("equalizer");
            else if (sec === "accounts") setActiveSection("accounts");
            else if (sec) setActiveSection(sec);
        };
        window.addEventListener("devizee-navigate-settings", handleNav);
        return () => window.removeEventListener("devizee-navigate-settings", handleNav);
    }, []);

    const allPresets = [...EQ_PRESETS, ...customPresets];

    const applyEqPreset = (presetId: string) => {
        if (isYouTubePlaying) {
            onEqAttemptWhenUnsupported?.();
        }
        const p = allPresets.find((x) => x.id === presetId);
        if (p) {
            setEqBands([...p.gains]);
            setGlobalEqualizerGains(p.gains);
            onSelectEqPreset?.(presetId);
        }
    };

    const handleSaveCustomPreset = () => {
        if (!customPresetName.trim()) return;
        const newPreset = saveCustomEqPreset(customPresetName.trim(), eqBands);
        setCustomPresets(getCustomEqPresets());
        setCustomPresetName("");
        setIsSavingPreset(false);
        onSelectEqPreset?.(newPreset.id);
    };

    const handleDeleteCustomPreset = (id: string, e: React.MouseEvent) => {
        e.stopPropagation();
        deleteCustomEqPreset(id);
        const updated = getCustomEqPresets();
        setCustomPresets(updated);
        if (selectedEqPreset === id) {
            applyEqPreset("flat");
        }
    };

    const handleBandChange = (index: number, val: number) => {
        if (isYouTubePlaying) {
            onEqAttemptWhenUnsupported?.();
        }
        const next = [...eqBands];
        next[index] = val;
        setEqBands(next);
        onSelectEqPreset?.("custom");
        setGlobalEqualizerGains(next);
    };

    return (
        <div className="w-full max-w-5xl xl:max-w-6xl mx-auto space-y-6 pb-12 animate-in fade-in duration-150">
            {/* Top Navigation Tabs (Single-Row Horizontal Scrollable Bar) */}
            <div className="flex items-center gap-1.5 p-1.5 bg-surface-1 rounded-2xl border border-border-subtle shadow-2xs overflow-x-auto no-scrollbar">
                {tabs.map((tab) => {
                    const Icon = tab.icon;
                    const isActive = activeSection === tab.id;
                    return (
                        <button
                            key={tab.id}
                            type="button"
                            onClick={() => setActiveSection(tab.id)}
                            className={`flex items-center gap-2 px-3.5 py-2.5 rounded-xl text-caption font-bold transition-all cursor-pointer whitespace-nowrap shrink-0 ${isActive
                                ? "bg-accent text-white shadow-xs"
                                : "text-secondary hover:text-primary hover:bg-surface-2"
                                }`}
                            title={`Switch to ${tab.label}`}
                        >
                            <Icon size={15} />
                            <span>{tab.label}</span>
                        </button>
                    );
                })}
            </div>

            {/* TAB 1: GENERAL */}
            {activeSection === "general" && (
                <SettingsSection title={t("settings_general")} icon={<Sliders size={16} />}>
                    <SettingRow title={t("settings_theme")} desc="Choose from 4 curated visual themes (Signature, Light, Frost, OLED)">
                        <ThemeDropdown currentTheme={theme} onSelectTheme={handleThemeChange} />
                    </SettingRow>

                    <SettingRow title={t("settings_lang")} desc="Application interface display language">
                        <select
                            value={settings.language}
                            onChange={(e) => updateSetting("language", e.target.value)}
                            className="bg-surface-2 border border-border-subtle rounded-md px-3 py-1.5 text-caption font-semibold outline-none text-primary cursor-pointer"
                        >
                            <option value="en">English (US)</option>
                            <option value="es">Español</option>
                            <option value="de">Deutsch</option>
                            <option value="fr">Français</option>
                            <option value="zh">中文 (简体)</option>
                            <option value="ja">日本語</option>
                            <option value="ru">Русский</option>
                            <option value="pt">Português</option>
                            <option value="it">Italiano</option>
                            <option value="tr">Türkçe</option>
                            <option value="ar">العربية</option>
                            <option value="hi">हिन्दी</option>
                            <option value="ur">اردو</option>
                            <option value="ko">한국어</option>
                        </select>
                    </SettingRow>

                    <SettingRow
                        title="Interface Scaling & Zoom"
                        desc="Adjust application display scale. Shortcut: Ctrl + / Ctrl - (Ctrl 0 to reset)"
                    >
                        <div className="flex items-center gap-2">
                            <button
                                type="button"
                                onClick={() => onZoomChange?.(Math.max(75, (zoomLevel || 100) - 5))}
                                disabled={(zoomLevel || 100) <= 75}
                                className="w-8 h-8 rounded-lg bg-surface-2 hover:bg-surface-3 text-secondary hover:text-primary border border-border-subtle flex items-center justify-center font-bold text-caption cursor-pointer disabled:opacity-40 transition-colors shadow-2xs"
                                title="Zoom Out (Ctrl -)"
                            >
                                -
                            </button>
                            <span className="w-14 text-center font-mono font-bold text-caption text-primary px-2 py-1.5 rounded-lg bg-surface-2 border border-border-subtle shadow-2xs">
                                {zoomLevel || 100}%
                            </span>
                            <button
                                type="button"
                                onClick={() => onZoomChange?.(Math.min(140, (zoomLevel || 100) + 5))}
                                disabled={(zoomLevel || 100) >= 140}
                                className="w-8 h-8 rounded-lg bg-surface-2 hover:bg-surface-3 text-secondary hover:text-primary border border-border-subtle flex items-center justify-center font-bold text-caption cursor-pointer disabled:opacity-40 transition-colors shadow-2xs"
                                title="Zoom In (Ctrl +)"
                            >
                                +
                            </button>
                            {(zoomLevel || 100) !== 100 && (
                                <button
                                    type="button"
                                    onClick={() => onZoomChange?.(100)}
                                    className="px-2.5 py-1.5 rounded-lg bg-surface-2 hover:bg-surface-3 text-secondary hover:text-primary border border-border-subtle text-[11px] font-semibold cursor-pointer transition-colors shadow-2xs ml-1"
                                    title="Reset zoom to 100% (Ctrl 0)"
                                >
                                    Reset
                                </button>
                            )}
                        </div>
                    </SettingRow>

                    <SettingToggle
                        title={t("settings_autostart")}
                        desc={t("settings_autostart_desc")}
                        checked={settings.launchOnBoot}
                        onChange={handleToggleAutostart}
                    />

                    <SettingToggle
                        title={t("settings_tray")}
                        desc={t("settings_tray_desc")}
                        checked={settings.minimizeToTray}
                        onChange={(v) => updateSetting("minimizeToTray", v)}
                    />

                    <SettingToggle
                        title="Warn Before Closing Active Downloads"
                        desc="Show confirmation when closing app with active downloading tasks"
                        checked={settings.warnOnCloseActiveDownloads !== false}
                        onChange={(v) => updateSetting("warnOnCloseActiveDownloads", v)}
                    />

                    <SettingToggle
                        title="Developer Announcements & Feature Updates"
                        desc="Anonymously checks public GitHub feed for releases, tips, and feature announcements. Zero telemetry or personal data is collected."
                        checked={settings.enableAnnouncements !== false}
                        onChange={(v) => updateSetting("enableAnnouncements", v)}
                    />

                    <SettingRow title="Devizee Application Updates" desc="Check for new signed desktop releases directly from GitHub">
                        <div className="flex flex-col sm:flex-row sm:items-center gap-2">
                            <button
                                type="button"
                                disabled={isCheckingAppUpdate || isInstallingAppUpdate}
                                onClick={handleCheckAppUpdate}
                                className="px-3.5 py-1.5 rounded-lg bg-surface-2 hover:bg-surface-3 text-caption font-semibold flex items-center gap-1.5 text-accent border border-border-subtle cursor-pointer disabled:opacity-50 transition-colors shrink-0"
                            >
                                <RefreshCw size={13} className={isCheckingAppUpdate ? "animate-spin" : ""} />
                                <span>{isCheckingAppUpdate ? "Checking..." : "Check for App Update"}</span>
                            </button>

                            <a
                                href="https://github.com/Touseeef/Devizee_Lite-Universal-Video-Downloader-and-Multimedia-Companion/releases"
                                target="_blank"
                                rel="noreferrer"
                                className="px-3.5 py-1.5 rounded-lg bg-surface-2 hover:bg-surface-3 text-caption font-semibold flex items-center gap-1.5 text-secondary hover:text-primary border border-border-subtle transition-colors cursor-pointer shrink-0"
                                title="Open GitHub Releases in browser"
                            >
                                <span>GitHub Releases</span>
                                <ExternalLink size={12} />
                            </a>

                            {appUpdateAvailable && (
                                <button
                                    type="button"
                                    disabled={isInstallingAppUpdate}
                                    onClick={handleInstallAppUpdate}
                                    className="px-3.5 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-white text-caption font-bold flex items-center gap-1.5 cursor-pointer shadow-sm disabled:opacity-50 transition-all"
                                >
                                    {isInstallingAppUpdate ? (
                                        <Loader2 size={13} className="animate-spin" />
                                    ) : (
                                        <Download size={13} />
                                    )}
                                    <span>
                                        {isInstallingAppUpdate
                                            ? appDownloadProgress !== null ? `Installing (${appDownloadProgress}%)` : "Installing..."
                                            : `Install v${appUpdateAvailable.version} & Restart`}
                                    </span>
                                </button>
                            )}
                        </div>
                    </SettingRow>

                    {appUpdateMessage && (
                        <div className="p-3 rounded-xl bg-surface-2 border border-border-subtle text-caption flex items-center gap-2 text-secondary animate-in fade-in">
                            <Sparkles size={14} className="text-accent shrink-0" />
                            <span>{appUpdateMessage}</span>
                        </div>
                    )}
                </SettingsSection>
            )}

            {/* TAB 2: DOWNLOADS & FOLDERS */}
            {activeSection === "downloads" && (
                <SettingsSection title="Downloads & Folders" icon={<Download size={16} />}>
                    <SettingRow title={t("settings_save_loc")} desc="Base root directory where downloads are stored">
                        <div className="flex items-center gap-2">
                            <input
                                type="text"
                                readOnly
                                value={settings.saveFolder}
                                className="settings-input w-44 truncate"
                                title={settings.saveFolder}
                            />
                            <button
                                type="button"
                                onClick={() => handleBrowseFolder("saveFolder")}
                                className="px-3 py-1 rounded-md bg-accent text-white hover:bg-accent-hover text-caption font-semibold transition-colors shadow-sm cursor-pointer"
                            >
                                Browse...
                            </button>
                            <button
                                type="button"
                                onClick={() => openFolder(null)}
                                className="px-3 py-1 rounded-md bg-surface-2 hover:bg-surface-3 text-caption font-semibold border border-border-subtle cursor-pointer"
                            >
                                Open
                            </button>
                        </div>
                    </SettingRow>

                    <SettingRow title="Video Downloads Location" desc="Custom directory for video files (.mp4, .mkv, .webm)">
                        <div className="flex items-center gap-2">
                            <input
                                type="text"
                                readOnly
                                placeholder={`${settings.saveFolder || "Downloads/Devizee"}/Videos`}
                                value={settings.videoFolder || ""}
                                className="bg-surface-2 border border-border-subtle rounded-md px-2.5 py-1.5 text-caption text-primary outline-none w-44 truncate placeholder:text-secondary"
                                title={settings.videoFolder || `${settings.saveFolder || "Downloads/Devizee"}/Videos`}
                            />
                            <button
                                type="button"
                                onClick={() => handleBrowseFolder("videoFolder")}
                                className="px-3 py-1 rounded-md bg-surface-2 hover:bg-surface-3 text-caption font-semibold border border-border-subtle cursor-pointer"
                            >
                                Browse...
                            </button>
                            {settings.videoFolder && (
                                <button
                                    type="button"
                                    onClick={() => updateSetting("videoFolder", "")}
                                    className="px-2 py-1 rounded-md text-caption text-tertiary hover:text-status-danger cursor-pointer"
                                    title="Reset to default subfolder"
                                >
                                    Reset
                                </button>
                            )}
                        </div>
                    </SettingRow>

                    <SettingRow title="Audio Downloads Location" desc="Custom directory for audio files (.mp3, .m4a, .flac, .opus)">
                        <div className="flex items-center gap-2">
                            <input
                                type="text"
                                readOnly
                                placeholder={`${settings.saveFolder || "Downloads/Devizee"}/Music`}
                                value={settings.audioFolder || ""}
                                className="settings-input"
                                title={settings.audioFolder || `${settings.saveFolder || "Downloads/Devizee"}/Music`}
                            />
                            <button
                                type="button"
                                onClick={() => handleBrowseFolder("audioFolder")}
                                className="px-3 py-1 rounded-md bg-surface-2 hover:bg-surface-3 text-caption font-semibold border border-border-subtle cursor-pointer"
                            >
                                Browse...
                            </button>
                            {settings.audioFolder && (
                                <button
                                    type="button"
                                    onClick={() => updateSetting("audioFolder", "")}
                                    className="px-2 py-1 rounded-md text-caption text-tertiary hover:text-status-danger cursor-pointer"
                                    title="Reset to default subfolder"
                                >
                                    Reset
                                </button>
                            )}
                        </div>
                    </SettingRow>

                    <SettingRow
                        title="Subtitles Destination Folder"
                        desc="Directory where downloaded subtitle files (.srt, .vtt) are saved"
                    >
                        <div className="flex items-center gap-2">
                            <input
                                type="text"
                                readOnly
                                placeholder={`${settings.saveFolder || "Downloads/Devizee"}/Videos/Subtitles`}
                                value={settings.subtitlesFolder || ""}
                                className="settings-input"
                                title={settings.subtitlesFolder || `${settings.saveFolder || "Downloads/Devizee"}/Videos/Subtitles`}
                            />
                            <button
                                type="button"
                                onClick={() => handleBrowseFolder("subtitlesFolder")}
                                className="px-3 py-1 rounded-md bg-surface-2 hover:bg-surface-3 text-caption font-semibold border border-border-subtle cursor-pointer"
                            >
                                Browse...
                            </button>
                            <button
                                type="button"
                                onClick={() => openFolder(settings.subtitlesFolder || (settings.saveFolder ? `${settings.saveFolder}/Videos/Subtitles` : "Downloads/Devizee/Videos/Subtitles"))}
                                className="px-2.5 py-1 rounded-md bg-surface-2 hover:bg-surface-3 text-caption text-secondary hover:text-primary border border-border-subtle cursor-pointer flex items-center gap-1"
                                title="Open Subtitles Folder"
                            >
                                <ExternalLink size={12} />
                                <span>Open</span>
                            </button>
                            {settings.subtitlesFolder && (
                                <button
                                    type="button"
                                    onClick={() => updateSetting("subtitlesFolder", "")}
                                    className="px-2 py-1 rounded-md text-caption text-tertiary hover:text-status-danger cursor-pointer"
                                    title="Reset to default subtitles subfolder"
                                >
                                    Reset
                                </button>
                            )}
                        </div>
                    </SettingRow>


                    <SettingRow
                        title="Temporary / In-Progress Files Location"
                        desc="Scratch directory for active download segments before final muxing"
                    >
                        <div className="flex items-center gap-2">
                            <input
                                type="text"
                                readOnly
                                placeholder="System Temp (Default)"
                                value={settings.tempFolder || ""}
                                className="settings-input"
                                title={settings.tempFolder || "System Temp (Default)"}
                            />
                            <button
                                type="button"
                                onClick={() => handleBrowseFolder("tempFolder")}
                                className="px-3 py-1 rounded-md bg-surface-2 hover:bg-surface-3 text-caption font-semibold border border-border-subtle cursor-pointer"
                            >
                                Browse...
                            </button>
                            {settings.tempFolder && (
                                <button
                                    type="button"
                                    onClick={() => updateSetting("tempFolder", "")}
                                    className="px-2 py-1 rounded-md text-caption text-tertiary hover:text-status-danger cursor-pointer"
                                    title="Reset to default scratch location"
                                >
                                    Reset
                                </button>
                            )}
                        </div>
                    </SettingRow>

                    <SettingToggle
                        title={t("settings_auto_org")}
                        desc={t("settings_auto_org_desc")}
                        checked={settings.autoOrganize}
                        onChange={(v) => updateSetting("autoOrganize", v)}
                    />

                    <SettingRow title={t("settings_filename")} desc="Template used when naming downloaded files">
                        <input
                            type="text"
                            placeholder="%(title)s.%(ext)s"
                            value={settings.filenameTemplate}
                            onChange={(e) => updateSetting("filenameTemplate", e.target.value)}
                            className="settings-input font-mono w-56"
                        />
                    </SettingRow>

                    <SettingRow title={t("settings_duplicate")} desc="Action when file already exists on disk">
                        <select
                            value={settings.duplicateAction}
                            onChange={(e) => updateSetting("duplicateAction", e.target.value)}
                            className="bg-surface-2 border border-border-subtle rounded-md px-3 py-1.5 text-caption font-semibold outline-none text-primary cursor-pointer"
                        >
                            <option value="rename">Rename (Add Number)</option>
                            <option value="overwrite">Overwrite Existing</option>
                            <option value="skip">Skip Download</option>
                            <option value="ask">Always Ask</option>
                        </select>
                    </SettingRow>

                    <SettingToggle
                        title="Download Subtitles & Captions"
                        desc="Automatically download and embed subtitles and platform auto-captions into video files"
                        checked={settings.downloadSubtitles ?? false}
                        onChange={(v) => updateSetting("downloadSubtitles", v)}
                    />

                    {Boolean(settings.downloadSubtitles) && (
                        <>
                            <SettingRow title="Subtitle Languages" desc="Target languages to fetch and embed">
                                <select
                                    value={settings.subtitleLanguages || "en.*,en"}
                                    onChange={(e) => updateSetting("subtitleLanguages", e.target.value)}
                                    className="bg-surface-2 border border-border-subtle rounded-md px-3 py-1.5 text-caption font-semibold outline-none text-primary cursor-pointer"
                                >
                                    <option value="en.*,en">English (Default)</option>
                                    <option value="all">All Available Subtitles</option>
                                    <option value="es.*,es">Spanish (Español)</option>
                                    <option value="fr.*,fr">French (Français)</option>
                                    <option value="de.*,de">German (Deutsch)</option>
                                    <option value="zh.*,zh">Chinese (中文)</option>
                                    <option value="ja.*,ja">Japanese (日本語)</option>
                                    <option value="ar.*,ar">Arabic (العربية)</option>
                                    <option value="ru.*,ru">Russian (Русский)</option>
                                    <option value="hi.*,hi">Hindi (हिन्दी)</option>
                                    <option value="pt.*,pt">Portuguese (Português)</option>
                                </select>
                            </SettingRow>

                            <SettingToggle
                                title="Organize Subtitles into Subfolder"
                                desc="Place downloaded subtitle files (.vtt / .srt) in a 'subtitles' subfolder instead of root folder"
                                checked={settings.subtitlesInSubfolder ?? true}
                                onChange={(v) => updateSetting("subtitlesInSubfolder", v)}
                            />
                        </>
                    )}

                    <SettingToggle
                        title="Skip Sponsor Segments (SponsorBlock)"
                        desc="Automatically remove sponsored segments, self-promotions, and intros from downloaded YouTube videos using Ajay's SponsorBlock database"
                        checked={settings.enableSponsorBlock ?? false}
                        onChange={(v) => {
                            updateSetting("enableSponsorBlock", v);
                            invoke("save_db_setting", { key: "enable_sponsorblock", value: v ? "true" : "false" }).catch(() => {});
                        }}
                    />
                </SettingsSection>
            )}

            {/* TAB 3: CONNECTION & LIMITS */}
            {activeSection === "connection" && (
                <div className="space-y-6">
                    <SettingsSection title={t("settings_speed")} icon={<FastForward size={16} />}>
                        <SettingRow title="Maximum Concurrent Downloads" desc="Number of downloads allowed to execute concurrently">
                            <select
                                value={settings.maxParallel || 3}
                                onChange={(e) => updateSetting("maxParallel", parseInt(e.target.value, 10))}
                                className="bg-surface-2 border border-border-subtle rounded-md px-3 py-1.5 text-caption font-semibold outline-none text-primary cursor-pointer"
                            >
                                <option value={1}>1 download at a time</option>
                                <option value={2}>2 concurrent</option>
                                <option value={3}>3 concurrent (Default)</option>
                                <option value={5}>5 concurrent</option>
                                <option value={10}>10 concurrent (High Bandwidth)</option>
                            </select>
                        </SettingRow>

                        <SettingRow title={t("settings_speed_limit")} desc="Throttle bandwidth to prevent network saturation">
                            <div className="flex items-center gap-2">
                                <select
                                    value={settings.speedLimit}
                                    onChange={(e) => updateSetting("speedLimit", e.target.value)}
                                    className="bg-surface-2 border border-border-subtle rounded-md px-3 py-1.5 text-caption font-semibold outline-none text-primary cursor-pointer"
                                >
                                    <option value="unlimited">{t("settings_speed_unlimited")}</option>
                                    <option value="10M">10.0 MB/s (High Speed)</option>
                                    <option value="5M">5.0 MB/s (Gaming & Work Mode)</option>
                                    <option value="3M">3.0 MB/s (Balanced)</option>
                                    <option value="2M">2.0 MB/s (Eco & Streaming Mode)</option>
                                    <option value="1M">1.0 MB/s (Night / Low Bandwidth)</option>
                                    <option value="500K">500 KB/s (Ultra Background Saver)</option>
                                    <option value="custom">{t("settings_speed_custom")}</option>
                                </select>
                                {settings.speedLimit === "custom" && (
                                    <input
                                        type="text"
                                        placeholder="e.g. 500K, 2.5M"
                                        value={settings.customSpeedLimit}
                                        onChange={(e) => updateSetting("customSpeedLimit", e.target.value)}
                                        className="w-24 bg-surface-2 border border-border-subtle rounded-md px-2 py-1 text-caption text-primary outline-none font-mono"
                                    />
                                )}
                            </div>
                        </SettingRow>

                        <SettingToggle
                            title={t("settings_proxy")}
                            desc={t("settings_proxy_desc")}
                            checked={settings.proxyEnabled}
                            onChange={(v) => updateSetting("proxyEnabled", v)}
                        />

                        {settings.proxyEnabled && (
                            <div className="p-3 bg-surface-2/60 rounded-md space-y-2 border border-border-subtle animate-in fade-in duration-fast">
                                <div className="grid grid-cols-3 gap-2">
                                    <div>
                                        <label className="text-[10px] font-semibold text-secondary uppercase">Protocol</label>
                                        <select
                                            value={settings.proxyProtocol}
                                            onChange={(e) => updateSetting("proxyProtocol", e.target.value)}
                                            className="w-full bg-surface-2 border border-border-subtle rounded-md px-2 py-1 text-caption text-primary outline-none cursor-pointer"
                                        >
                                            <option value="socks5">SOCKS5</option>
                                            <option value="http">HTTP</option>
                                            <option value="https">HTTPS</option>
                                        </select>
                                    </div>
                                    <div>
                                        <label className="text-[10px] font-semibold text-secondary uppercase">Host / IP</label>
                                        <input
                                            type="text"
                                            placeholder="127.0.0.1"
                                            value={settings.proxyHost}
                                            onChange={(e) => updateSetting("proxyHost", e.target.value)}
                                            className="w-full bg-surface-1 border border-border-subtle rounded-md px-2 py-1 text-caption text-primary outline-none"
                                        />
                                    </div>
                                    <div>
                                        <label className="text-[10px] font-semibold text-secondary uppercase">Port</label>
                                        <input
                                            type="text"
                                            placeholder="1080"
                                            value={settings.proxyPort}
                                            onChange={(e) => updateSetting("proxyPort", e.target.value)}
                                            className="w-full bg-surface-1 border border-border-subtle rounded-md px-2 py-1 text-caption text-primary outline-none"
                                        />
                                    </div>
                                </div>
                            </div>
                        )}
                    </SettingsSection>

                    {/* Scheduler & Night Mode */}
                    <SettingsSection title={t("settings_scheduler")} icon={<Clock size={16} />}>
                        <SettingToggle
                            title="Enable Scheduled Queue"
                            desc="Automatically execute queued downloads at the specified time"
                            checked={settings.enableScheduler}
                            onChange={(v) => updateSetting("enableScheduler", v)}
                        />

                        {settings.enableScheduler && (
                            <div className="space-y-4 pt-2 border-t border-border-subtle/50">
                                <SettingRow title="Start Download Queue At" desc="Execute scheduled queue during off-peak hours">
                                    <input
                                        type="time"
                                        value={settings.scheduledTime}
                                        onChange={(e) => updateSetting("scheduledTime", e.target.value)}
                                        className="bg-surface-2 border border-border-subtle rounded-md px-3 py-1.5 text-caption font-mono text-primary outline-none"
                                    />
                                </SettingRow>

                                <SettingRow title="Quiet Hours Window" desc="Automatically throttle and silent download activity during this interval">
                                    <div className="flex items-center gap-2">
                                        <input
                                            type="time"
                                            value={settings.quietHoursStart}
                                            onChange={(e) => updateSetting("quietHoursStart", e.target.value)}
                                            className="bg-surface-2 border border-border-subtle rounded-md px-2 py-1 text-caption font-mono text-primary outline-none"
                                        />
                                        <span className="text-caption text-secondary">to</span>
                                        <input
                                            type="time"
                                            value={settings.quietHoursEnd}
                                            onChange={(e) => updateSetting("quietHoursEnd", e.target.value)}
                                            className="bg-surface-2 border border-border-subtle rounded-md px-2 py-1 text-caption font-mono text-primary outline-none"
                                        />
                                    </div>
                                </SettingRow>

                                <SettingRow title="Action When Finished" desc="What to do once all scheduled tasks conclude">
                                    <select
                                        value={settings.postDownloadAction}
                                        onChange={(e) => updateSetting("postDownloadAction", e.target.value)}
                                        className="bg-surface-2 border border-border-subtle rounded-md px-3 py-1.5 text-caption font-semibold outline-none text-primary cursor-pointer"
                                    >
                                        <option value="nothing">Do Nothing</option>
                                        <option value="sleep">Put System to Sleep</option>
                                        <option value="shutdown">Shutdown System</option>
                                        <option value="quit">Close Devizee</option>
                                    </select>
                                </SettingRow>
                            </div>
                        )}
                    </SettingsSection>
                </div>
            )}

            {/* TAB 4: SOUND & EQUALIZER */}
            {activeSection === "equalizer" && (
                <div className="space-y-6">
                    <SettingsSection title="Audio Output & Alerts" icon={<Volume2 size={16} />}>
                        <SettingRow title="Audio Output Device" desc="Output destination for preview audio and completion sounds">
                            <select
                                value={selectedAudioDevice}
                                onChange={(e) => handleDeviceChange(e.target.value)}
                                className="bg-surface-2 border border-border-subtle rounded-md px-3 py-1.5 text-caption font-semibold outline-none text-primary max-w-xs cursor-pointer"
                            >
                                {audioDevices.length === 0 ? (
                                    <option value="default">Default Audio Device</option>
                                ) : (
                                    audioDevices.map((d) => (
                                        <option key={d.deviceId} value={d.deviceId}>
                                            {d.label || `Device ${d.deviceId.slice(0, 8)}...`}
                                        </option>
                                    ))
                                )}
                            </select>
                        </SettingRow>

                        <SettingRow title="Master Volume" desc="Controls preview streams and alert loudness">
                            <div className="flex items-center gap-2.5">
                                <button
                                    type="button"
                                    onClick={toggleMute}
                                    className="text-secondary hover:text-primary transition-colors cursor-pointer"
                                    title={isMuted ? "Unmute" : "Mute"}
                                >
                                    {isMuted || volume === 0 ? (
                                        <VolumeX size={15} className="text-status-danger" />
                                    ) : volume < 0.5 ? (
                                        <Volume1 size={15} />
                                    ) : (
                                        <Volume2 size={15} />
                                    )}
                                </button>
                                <input
                                    type="range"
                                    min="0"
                                    max="1"
                                    step="0.05"
                                    value={isMuted ? 0 : volume}
                                    onChange={(e) => handleVolumeChange(parseFloat(e.target.value))}
                                    className="w-32 h-1.5 bg-surface-2 accent-accent cursor-pointer rounded-full"
                                />
                                <span className="text-caption font-mono w-10 text-right text-secondary">
                                    {Math.round((isMuted ? 0 : volume) * 100)}%
                                </span>
                            </div>
                        </SettingRow>

                        <SettingToggle
                            title="Audible Completion Chime"
                            desc="Play a pleasant harmonic chord upon task completion"
                            checked={settings.playSound}
                            onChange={(v) => updateSetting("playSound", v)}
                        />

                        <SettingToggle
                            title="Desktop Notifications"
                            desc="Display native system notifications when downloads conclude"
                            checked={settings.showNotifications}
                            onChange={(v) => updateSetting("showNotifications", v)}
                        />
                    </SettingsSection>

                    {/* Graphic Equalizer Section */}
                    <div className="p-6 bg-surface-1 rounded-2xl border border-border-subtle shadow-sm space-y-5">
                        <div className="flex flex-wrap items-center justify-between gap-3">
                            <div className="flex items-center gap-2.5">
                                <div className="w-8 h-8 rounded-lg bg-accent-subtle text-accent flex items-center justify-center">
                                    <Sliders size={16} />
                                </div>
                                <div>
                                    <h3 className="font-bold text-body text-primary">8-Band Hardware Equalizer</h3>
                                    <p className="text-caption text-secondary">Tune the frequency response for audio extractions and in-app previews</p>
                                </div>
                            </div>
                            <div className="flex items-center gap-2">
                                <button
                                    type="button"
                                    onClick={() => applyEqPreset("flat")}
                                    className="px-3 py-1.5 rounded-lg bg-surface-2 hover:bg-surface-3 border border-border-subtle text-caption font-semibold text-secondary hover:text-primary transition-colors cursor-pointer"
                                >
                                    Reset to Flat
                                </button>
                            </div>
                        </div>

                        {isYouTubePlaying && (
                            <div className="p-3 rounded-xl bg-amber-500/10 border border-amber-500/25 flex items-center gap-2.5 text-amber-300 text-caption font-medium animate-in fade-in duration-200">
                                <span className="text-base">⚠️</span>
                                <span>Equalizer does not work with live YouTube video streams. Go for Audio Preview instead or Multimedia Hub.</span>
                            </div>
                        )}

                        {/* Presets Bar */}
                        <div className="flex flex-wrap items-center gap-2 pb-1">
                            <span className="text-[11px] font-bold text-tertiary uppercase tracking-wider mr-1 shrink-0">Presets:</span>
                            {allPresets.map((p) => {
                                const isSelected = selectedEqPreset === p.id;
                                const isCustom = p.id.startsWith("custom_");
                                return (
                                    <div key={p.id} className="inline-flex items-center">
                                        <button
                                            type="button"
                                            onClick={() => applyEqPreset(p.id)}
                                            className={`px-3 py-1 text-caption font-semibold transition-all shrink-0 cursor-pointer ${
                                                isCustom ? "rounded-l-lg" : "rounded-lg"
                                            } ${isSelected
                                                ? "bg-accent text-white shadow-2xs font-bold"
                                                : "bg-surface-2 text-secondary hover:text-primary hover:bg-surface-3 border border-border-subtle/50"
                                            }`}
                                        >
                                            {p.name.replace(/ \(Default\)/, "")}
                                        </button>
                                        {isCustom && (
                                            <button
                                                type="button"
                                                onClick={(e) => handleDeleteCustomPreset(p.id, e)}
                                                className={`px-1.5 py-1 text-caption rounded-r-lg border-l-0 transition-colors cursor-pointer ${
                                                    isSelected
                                                        ? "bg-accent/80 text-white hover:bg-status-danger"
                                                        : "bg-surface-2 text-tertiary hover:text-status-danger hover:bg-surface-3 border border-border-subtle/50"
                                                }`}
                                                title={`Delete ${p.name}`}
                                            >
                                                <X size={12} />
                                            </button>
                                        )}
                                    </div>
                                );
                            })}
                            {selectedEqPreset === "custom" && (
                                <span className="px-3 py-1 rounded-lg text-caption font-bold bg-accent/20 text-accent border border-accent/40 shrink-0">
                                    Custom (Unsaved)
                                </span>
                            )}

                            {/* Save Custom Preset Button / Inline Form */}
                            {!isSavingPreset ? (
                                <button
                                    type="button"
                                    onClick={() => setIsSavingPreset(true)}
                                    className="px-2.5 py-1 rounded-lg text-caption font-semibold text-accent hover:bg-accent/15 border border-accent/30 transition-colors cursor-pointer shrink-0 ml-auto"
                                    title="Save current slider gains as a custom named preset"
                                >
                                    + Save as Custom Preset
                                </button>
                            ) : (
                                <div className="flex items-center gap-1.5 shrink-0 ml-auto animate-in fade-in duration-fast">
                                    <input
                                        type="text"
                                        placeholder="Preset Name (e.g. My Bass)"
                                        value={customPresetName}
                                        onChange={(e) => setCustomPresetName(e.target.value)}
                                        onKeyDown={(e) => {
                                            if (e.key === "Enter") handleSaveCustomPreset();
                                            else if (e.key === "Escape") setIsSavingPreset(false);
                                        }}
                                        autoFocus
                                        className="h-7 px-2.5 text-caption font-semibold rounded-lg bg-surface-2 border border-accent text-primary outline-none focus:ring-1 focus:ring-accent w-44"
                                    />
                                    <button
                                        type="button"
                                        onClick={handleSaveCustomPreset}
                                        disabled={!customPresetName.trim()}
                                        className="h-7 px-2.5 rounded-lg bg-accent text-white text-caption font-bold hover:bg-accent-hover transition-colors cursor-pointer disabled:opacity-50"
                                    >
                                        Save
                                    </button>
                                    <button
                                        type="button"
                                        onClick={() => setIsSavingPreset(false)}
                                        className="h-7 px-2 rounded-lg text-caption text-secondary hover:text-primary transition-colors cursor-pointer"
                                    >
                                        Cancel
                                    </button>
                                </div>
                            )}
                        </div>

                        {/* Sliders Grid — Custom Pointer-Based Sliders with Informative Tooltips */}
                        <div className="p-5 bg-surface-2/60 rounded-xl border border-border-subtle/70">
                            <div className="grid grid-cols-8 gap-2 sm:gap-4 justify-items-center">
                                {eqBands.map((gain, i) => {
                                    const band = EQ_BAND_INFO[i] || { name: `Band ${i + 1}`, freq: EQ_FREQUENCIES[i], high: "Boost", low: "Cut" };
                                    return (
                                        <div
                                            key={band.freq}
                                            className="flex flex-col items-center group cursor-help relative"
                                            title={`${band.name} (${band.freq})\n▲ High (+): ${band.high}\n▼ Low (-): ${band.low}`}
                                        >
                                            <span className="text-[10px] font-bold text-tertiary group-hover:text-accent mb-1 truncate max-w-full text-center transition-colors">
                                                {band.name}
                                            </span>

                                            <span
                                                className={`text-[11px] font-mono font-bold mb-2 w-10 text-center ${gain > 0
                                                    ? "text-accent"
                                                    : gain < 0
                                                        ? "text-status-warning"
                                                        : "text-tertiary"
                                                    }`}
                                            >
                                                {gain > 0 ? `+${gain}` : gain}
                                            </span>

                                            <VerticalEqSlider
                                                value={gain}
                                                min={-12}
                                                max={12}
                                                onChange={(v) => handleBandChange(i, v)}
                                            />

                                            <span className="text-[11px] font-bold text-secondary text-center mt-2 group-hover:text-primary transition-colors">
                                                {band.freq}
                                            </span>
                                        </div>
                                    );
                                })}
                            </div>
                        </div>
                    </div>
                </div>
            )}

            {/* TAB: ACCOUNTS & SESSIONS */}
            {activeSection === "accounts" && (
                <div className="space-y-6 animate-in fade-in duration-fast">
                    <SettingsSection title="Accounts & Sessions" icon={<KeyRound size={16} />}>
                        <div className="p-3.5 bg-surface-2/60 rounded-xl border border-border-subtle text-caption text-secondary space-y-2">
                            <p className="font-semibold text-primary">In-App Authentication (Cookie Vault)</p>
                            <p>
                                Sign in directly within Devizee to download private, age-restricted, or member-only media without touching external browser databases or risking DPAPI locks.
                            </p>
                            <div className="p-2.5 rounded-lg bg-amber-500/10 border border-amber-500/20 text-amber-600 dark:text-amber-400 text-xs font-medium space-y-1">
                                <p className="font-semibold flex items-center gap-1.5">
                                    <span>⚠️ Recommended: Use a Secondary Account</span>
                                </p>
                                <p>
                                    Automated extractors can trigger temporary platform rate limits or bot-detection challenges. We strongly recommend using a secondary account rather than your primary personal account.
                                </p>
                            </div>
                            <div className="flex items-center gap-2 pt-1 flex-wrap">
                                <div className="relative inline-block">
                                    <button
                                        onClick={() => setImportDropdownOpen(!importDropdownOpen)}
                                        disabled={isImportingCookies}
                                        className="px-3 py-1.5 rounded-lg text-xs font-semibold bg-surface-3 hover:bg-surface-2 border border-border-subtle text-primary transition flex items-center gap-1.5 shadow-2xs cursor-pointer disabled:opacity-50"
                                    >
                                        {isImportingCookies ? <Loader2 className="animate-spin" size={13} /> : <Upload size={13} className="text-accent" />}
                                        <span>Import Cookies</span>
                                        <ChevronDown size={12} className={`transition-transform duration-200 ${importDropdownOpen ? "rotate-180" : ""}`} />
                                    </button>

                                    {importDropdownOpen && (
                                        <>
                                            <div
                                                className="fixed inset-0 z-40"
                                                onClick={() => setImportDropdownOpen(false)}
                                            />
                                            <div className="absolute left-0 top-full mt-1.5 w-64 bg-surface-1 border border-border-subtle rounded-xl shadow-2xl p-1.5 z-50 animate-in fade-in slide-in-from-top-1 duration-150">
                                                <div className="px-2.5 py-1 text-[10px] font-bold text-tertiary uppercase tracking-wider">
                                                    Installed Browsers
                                                </div>
                                                {installedBrowsers.length > 0 ? (
                                                    installedBrowsers.map((b) => (
                                                        <button
                                                            key={b}
                                                            onClick={() => handleImportFromBrowser(b)}
                                                            className="w-full text-left px-2.5 py-1.5 text-xs rounded-lg hover:bg-surface-2 text-primary flex items-center gap-2 transition cursor-pointer"
                                                        >
                                                            <Globe size={13} className="text-accent shrink-0" />
                                                            <span className="capitalize">{b} Browser</span>
                                                        </button>
                                                    ))
                                                ) : (
                                                    <div className="px-2.5 py-1 text-xs text-tertiary">No browsers detected</div>
                                                )}
                                                <div className="my-1 border-t border-border-subtle" />
                                                <button
                                                    onClick={() => {
                                                        setImportDropdownOpen(false);
                                                        handleTriggerImport(undefined);
                                                    }}
                                                    className="w-full text-left px-2.5 py-1.5 text-xs rounded-lg hover:bg-surface-2 text-primary flex items-center gap-2 transition cursor-pointer"
                                                >
                                                    <FolderOpen size={13} className="text-secondary shrink-0" />
                                                    <span>Import from cookies.txt file...</span>
                                                </button>
                                            </div>
                                        </>
                                    )}
                                </div>
                                <span className="text-[11px] text-tertiary">Import session cookies directly from your browser or Netscape .txt file.</span>
                            </div>
                        </div>

                        <input
                            type="file"
                            ref={cookieFileInputRef}
                            accept=".txt"
                            onChange={handleCookieFileSelected}
                            className="hidden"
                        />

                        {/* Active Login Prompt Banner */}
                        {activeLoginSite && (
                            <div className="p-4 bg-accent/10 border border-accent/30 rounded-xl space-y-3 animate-in fade-in">
                                <div className="flex items-center justify-between">
                                    <div className="flex items-center gap-2 text-accent font-semibold text-caption">
                                        <Loader2 className="animate-spin" size={16} />
                                        <span>Sign-In Window Active for {activeLoginSite.toUpperCase()}</span>
                                    </div>
                                    <button
                                        onClick={() => setActiveLoginSite(null)}
                                        className="text-tertiary hover:text-primary transition"
                                    >
                                        <X size={16} />
                                    </button>
                                </div>
                                <p className="text-xs text-secondary">
                                    A dedicated login browser window is open. Complete your login there. When finished, simply close that window or click the button below to extract and encrypt your session cookies.
                                </p>
                                <div className="flex items-center gap-3 pt-1">
                                    <button
                                        disabled={isSavingSession}
                                        onClick={() => handleSaveSession(activeLoginSite)}
                                        className="flex items-center gap-2 px-4 py-1.5 rounded-lg text-xs font-semibold bg-emerald-600 hover:bg-emerald-500 text-white shadow-sm transition disabled:opacity-50"
                                    >
                                        {isSavingSession ? <Loader2 className="animate-spin" size={14} /> : <Check size={14} />}
                                        Finish &amp; Save Session
                                    </button>
                                    <button
                                        onClick={() => setActiveLoginSite(null)}
                                        className="px-3 py-1.5 rounded-lg text-xs font-medium bg-surface-3 hover:bg-surface-2 text-secondary border border-border-subtle transition"
                                    >
                                        Cancel
                                    </button>
                                </div>
                            </div>
                        )}

                        {/* Feedback Banner */}
                        {authFeedback && !activeLoginSite && (
                            <div className="p-3 bg-surface-2/80 border border-border-subtle rounded-lg flex items-center justify-between text-xs text-secondary">
                                <span>{authFeedback}</span>
                                <button onClick={() => setAuthFeedback(null)} className="text-tertiary hover:text-primary">
                                    <X size={14} />
                                </button>
                            </div>
                        )}

                        {/* Universal Site Detector for 1800+ sites */}
                        <div className="p-4 bg-surface-2/40 rounded-xl border border-border-subtle space-y-2.5">
                            <div className="flex items-center gap-2 text-sm font-semibold text-primary">
                                <Sparkles size={16} className="text-accent" />
                                <span>Universal Site Detector (Any of 1,800+ Sites)</span>
                            </div>
                            <p className="text-xs text-secondary">
                                Have a video URL from a site requiring login? Paste any link below to automatically detect the platform and launch an authenticated sign-in session:
                            </p>
                            <div className="flex items-center gap-2 pt-1">
                                <input
                                    type="url"
                                    placeholder="Paste any video or login URL (e.g. https://www.coursera.org/learn/... or https://instagram.com/...)"
                                    value={quickDetectUrl}
                                    onChange={(e) => setQuickDetectUrl(e.target.value)}
                                    onKeyDown={(e) => {
                                        if (e.key === "Enter") handleDetectAndSignIn();
                                    }}
                                    className="flex-1 bg-surface-2 border border-border-subtle rounded-lg px-3 py-1.5 text-xs font-medium outline-none text-primary focus:border-accent"
                                />
                                <button
                                    disabled={!quickDetectUrl.trim() || isDetectingUrl}
                                    onClick={handleDetectAndSignIn}
                                    className="flex items-center gap-1.5 px-4 py-1.5 rounded-lg text-xs font-semibold bg-accent hover:bg-accent-hover text-white shadow-sm transition disabled:opacity-50 cursor-pointer shrink-0"
                                >
                                    {isDetectingUrl ? <Loader2 className="animate-spin" size={13} /> : <LogIn size={13} />}
                                    Detect &amp; Sign In
                                </button>
                            </div>
                        </div>

                        {/* Filter Bar & Search */}
                        <div className="flex flex-col sm:flex-row items-stretch sm:items-center justify-between gap-3 pt-2">
                            {/* Filter Chips */}
                            <div className="flex items-center gap-1.5 overflow-x-auto pb-1 sm:pb-0">
                                {[
                                    { id: "all", label: "All Platforms" },
                                    { id: "authenticated", label: `Signed In (${sessions.filter((s) => s.is_authenticated && !s.is_expired).length})` },
                                    { id: "learning", label: "Learning" },
                                    { id: "social", label: "Social" },
                                    { id: "video", label: "Video" },
                                ].map((tab) => (
                                    <button
                                        key={tab.id}
                                        onClick={() => setPlatformCategory(tab.id as any)}
                                        className={`px-2.5 py-1 rounded-lg text-xs font-medium transition cursor-pointer whitespace-nowrap ${
                                            platformCategory === tab.id
                                                ? "bg-accent text-white font-semibold"
                                                : "bg-surface-2 hover:bg-surface-3 text-secondary border border-border-subtle"
                                        }`}
                                    >
                                        {tab.label}
                                    </button>
                                ))}
                            </div>

                            {/* Search Input */}
                            <div className="relative min-w-[200px]">
                                <Search size={14} className="absolute left-3 top-1/2 -translate-y-1/2 text-tertiary" />
                                <input
                                    type="text"
                                    placeholder="Filter platforms..."
                                    value={siteSearch}
                                    onChange={(e) => setSiteSearch(e.target.value)}
                                    className="w-full bg-surface-2 border border-border-subtle rounded-lg pl-8 pr-7 py-1 text-xs font-medium outline-none text-primary focus:border-accent"
                                />
                                {siteSearch && (
                                    <button
                                        onClick={() => setSiteSearch("")}
                                        className="absolute right-2.5 top-1/2 -translate-y-1/2 text-tertiary hover:text-primary"
                                    >
                                        <X size={12} />
                                    </button>
                                )}
                            </div>
                        </div>

                        {/* Dynamic Platform Session Cards */}
                        <div className="space-y-3 pt-1">
                            {displayedPlatforms.map((platform) => {
                                const s = sessions.find((x) => x.site === platform.key);
                                const isAuth = !!s?.is_authenticated && !s?.is_expired;
                                const isExp = !!s?.is_expired;

                                return (
                                    <div
                                        key={platform.key}
                                        className="p-4 bg-surface-2/50 rounded-xl border border-border-subtle flex flex-col sm:flex-row sm:items-center justify-between gap-4 hover:border-border-focus transition"
                                    >
                                        <div className="flex items-start gap-3.5">
                                            <div
                                                className={`w-10 h-10 rounded-xl border flex items-center justify-center shrink-0 ${
                                                    platform.badgeColor || "text-purple-400 bg-purple-500/10 border-purple-500/20"
                                                }`}
                                            >
                                                {platform.key === "youtube" ? (
                                                    <KeyRound size={20} />
                                                ) : (
                                                    <Globe size={20} />
                                                )}
                                            </div>
                                            <div className="space-y-1">
                                                <div className="flex items-center gap-2.5 flex-wrap">
                                                    <span className="font-semibold text-primary text-sm">{platform.name}</span>
                                                    {isAuth && (
                                                        <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[11px] font-medium bg-emerald-500/10 text-emerald-400 border border-emerald-500/20">
                                                            <Check size={11} /> Signed In ({s?.cookie_count} cookies)
                                                        </span>
                                                    )}
                                                    {isExp && (
                                                        <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[11px] font-medium bg-amber-500/10 text-amber-400 border border-amber-500/20">
                                                            <AlertCircle size={11} /> Session Expired
                                                        </span>
                                                    )}
                                                    {!isAuth && !isExp && (
                                                        <span className="inline-flex items-center px-2 py-0.5 rounded-full text-[11px] font-medium bg-surface-3 text-tertiary border border-border-subtle">
                                                            Not Signed In
                                                        </span>
                                                    )}
                                                </div>
                                                <p className="text-xs text-secondary">
                                                    {platform.desc}
                                                </p>
                                            </div>
                                        </div>
                                        <div className="flex items-center gap-2 self-end sm:self-center shrink-0">
                                            {activeLoginSite === platform.key ? (
                                                <button
                                                    onClick={() => handleSaveSession(platform.key)}
                                                    disabled={isSavingSession}
                                                    className="flex items-center gap-1.5 px-3.5 py-1.5 rounded-lg text-xs font-semibold bg-emerald-600 hover:bg-emerald-500 text-white shadow-sm transition cursor-pointer"
                                                >
                                                    {isSavingSession ? <Loader2 className="animate-spin" size={13} /> : <Check size={13} />}
                                                    Save Session
                                                </button>
                                            ) : isAuth ? (
                                                <>
                                                    <button
                                                        onClick={() => handleTriggerImport(platform.key)}
                                                        className="px-2.5 py-1.5 rounded-lg text-xs font-medium bg-surface-3 hover:bg-surface-2 text-secondary hover:text-primary border border-border-subtle transition flex items-center gap-1 cursor-pointer"
                                                        title="Import an updated cookies.txt for this site"
                                                    >
                                                        <Upload size={12} /> Import .txt
                                                    </button>
                                                    <button
                                                        onClick={() => handleSignIn(platform.key)}
                                                        className="px-3 py-1.5 rounded-lg text-xs font-medium bg-surface-3 hover:bg-surface-2 text-primary border border-border-subtle transition cursor-pointer"
                                                    >
                                                        Re-login
                                                    </button>
                                                    <button
                                                        onClick={() => handleClearSession(platform.key)}
                                                        className="flex items-center gap-1 px-3 py-1.5 rounded-lg text-xs font-medium bg-red-500/10 hover:bg-red-500/20 text-red-400 border border-red-500/20 transition cursor-pointer"
                                                    >
                                                        <Trash2 size={12} />
                                                        {platform.category === "custom" ? "Remove" : "Sign Out"}
                                                    </button>
                                                </>
                                            ) : (
                                                <div className="flex items-center gap-1.5">
                                                    <button
                                                        onClick={() => handleTriggerImport(platform.key)}
                                                        className="px-2.5 py-1.5 rounded-lg text-xs font-medium bg-surface-3 hover:bg-surface-2 text-secondary hover:text-primary border border-border-subtle transition flex items-center gap-1 cursor-pointer"
                                                        title="Import cookies.txt exported from Chrome, Edge, or Firefox"
                                                    >
                                                        <Upload size={12} /> Import .txt
                                                    </button>
                                                    <button
                                                        onClick={() => handleSignIn(platform.key)}
                                                        disabled={isOpeningLogin}
                                                        className="flex items-center gap-1.5 px-4 py-1.5 rounded-lg text-xs font-semibold bg-accent hover:bg-accent-hover text-white shadow-sm transition cursor-pointer"
                                                    >
                                                        <LogIn size={13} /> Sign In
                                                    </button>
                                                </div>
                                            )}
                                        </div>
                                    </div>
                                );
                            })}

                            {displayedPlatforms.length === 0 && (
                                <div className="p-8 text-center bg-surface-2/30 rounded-xl border border-dashed border-border-subtle text-secondary space-y-2">
                                    <Globe size={24} className="mx-auto text-tertiary" />
                                    <p className="text-xs font-medium">No platforms matching current filters or search.</p>
                                    <button
                                        onClick={() => {
                                            setPlatformCategory("all");
                                            setSiteSearch("");
                                        }}
                                        className="text-xs text-accent hover:underline cursor-pointer"
                                    >
                                        Reset filters
                                    </button>
                                </div>
                            )}

                            {/* Custom / Private Site Manual Form */}
                            <div className="p-4 bg-surface-2/30 rounded-xl border border-dashed border-border-subtle hover:border-border-focus transition space-y-3">
                                <div className="flex items-center justify-between">
                                    <div className="flex items-center gap-2 text-sm font-semibold text-primary">
                                        <Plus size={16} className="text-accent" />
                                        <span>Add Custom / Private Site</span>
                                    </div>
                                    <button
                                        onClick={() => setCustomSiteModalOpen(!customSiteModalOpen)}
                                        className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold bg-surface-2 hover:bg-surface-3 text-primary border border-border-subtle transition cursor-pointer"
                                    >
                                        {customSiteModalOpen ? "Close Form" : "Add Custom Site"}
                                    </button>
                                </div>
                                <p className="text-xs text-secondary">
                                    Authenticate any private corporate portal, member stream, or unlisted domain by entering its identifier and login page.
                                </p>

                                {customSiteModalOpen && (
                                    <div className="pt-3 border-t border-border-subtle space-y-3 animate-in fade-in">
                                        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                                            <div className="space-y-1">
                                                <label className="text-[11px] font-semibold text-secondary">Site Identifier (e.g. internalportal, streamhub)</label>
                                                <input
                                                    type="text"
                                                    placeholder="streamhub"
                                                    value={customSiteName}
                                                    onChange={(e) => setCustomSiteName(e.target.value)}
                                                    className="w-full bg-surface-2 border border-border-subtle rounded-md px-3 py-1.5 text-caption font-semibold outline-none text-primary"
                                                />
                                            </div>
                                            <div className="space-y-1">
                                                <label className="text-[11px] font-semibold text-secondary">Login URL (must begin with https://)</label>
                                                <input
                                                    type="url"
                                                    placeholder="https://streamhub.internal/login"
                                                    value={customSiteUrl}
                                                    onChange={(e) => setCustomSiteUrl(e.target.value)}
                                                    className="w-full bg-surface-2 border border-border-subtle rounded-md px-3 py-1.5 text-caption font-semibold outline-none text-primary"
                                                />
                                            </div>
                                        </div>
                                        <div className="flex items-center justify-end gap-2 pt-1">
                                            <button
                                                disabled={!customSiteName.trim() || !customSiteUrl.trim() || isOpeningLogin}
                                                onClick={() => {
                                                    const key = customSiteName.trim().toLowerCase();
                                                    handleSignIn(key, customSiteUrl.trim());
                                                    setCustomSiteModalOpen(false);
                                                }}
                                                className="flex items-center gap-2 px-4 py-1.5 rounded-lg text-xs font-semibold bg-accent hover:bg-accent-hover text-white shadow-sm transition disabled:opacity-50 cursor-pointer"
                                            >
                                                <LogIn size={13} />
                                                Open Login Window
                                            </button>
                                        </div>
                                    </div>
                                )}
                            </div>
                        </div>

                        {/* Security Architecture Box */}
                        <div className="p-3.5 rounded-xl bg-surface-2/40 border border-border-subtle text-caption space-y-1.5">
                            <div className="flex items-center gap-2 font-semibold text-primary">
                                <Shield size={14} className="text-emerald-400" />
                                <span>Security &amp; Encryption Guarantee</span>
                            </div>
                            <ul className="list-disc list-inside space-y-1 text-xs text-secondary pl-1">
                                <li><strong>Zero Passwords Stored:</strong> Devizee only extracts HTTP session cookies directly from WebView memory. Passwords are never seen or captured.</li>
                                <li><strong>Windows EFS Encryption:</strong> Cookie jars are written to <code className="text-primary font-mono">%LOCALAPPDATA%\Devizee\cookies\&lt;site&gt;.txt</code> and encrypted on disk using Windows Encrypted File System.</li>
                                <li><strong>User-Level Access Restriction:</strong> Strict DACL permissions restrict read/write access solely to current Windows user <code className="text-primary font-mono">%USERNAME%</code>.</li>
                                <li><strong>No Database Locking:</strong> Dedicated per-site cookie files prevent Chrome and Edge SQLite file locking errors.</li>
                            </ul>
                        </div>

                        {/* Optional Legacy Browser Session Fallback */}
                        <div className="pt-2 border-t border-border-subtle">
                            <SettingRow
                                title="Legacy Browser Session Fallback (Optional)"
                                desc="Optionally read cookies directly from an installed local browser if you prefer not to use in-app WebView authentication."
                            >
                                <select
                                    value={settings.cookiesFromBrowser || "none"}
                                    onChange={(e) => updateSetting("cookiesFromBrowser", e.target.value)}
                                    className="bg-surface-2 border border-border-subtle rounded-md px-3 py-1.5 text-caption font-semibold outline-none text-primary cursor-pointer"
                                >
                                    <option value="none">Disabled (In-App Sessions Active)</option>
                                    <option value="chrome">Google Chrome</option>
                                    <option value="edge">Microsoft Edge</option>
                                    <option value="firefox">Mozilla Firefox</option>
                                    <option value="brave">Brave Browser</option>
                                    <option value="opera">Opera</option>
                                    <option value="vivaldi">Vivaldi</option>
                                </select>
                            </SettingRow>
                        </div>
                    </SettingsSection>
                </div>
            )}

            {/* TAB 5: ADVANCED & ENGINE */}
            {activeSection === "advanced" && (
                <div className="space-y-6">
                    {/* Security & Antivirus */}
                    <SettingsSection title={t("settings_security")} icon={<Shield size={16} />}>
                        <SettingToggle
                            title={t("settings_defender")}
                            desc={t("settings_defender_desc")}
                            checked={settings.scanAntivirus}
                            onChange={(v) => updateSetting("scanAntivirus", v)}
                        />
                    </SettingsSection>

                    {/* Advanced & Engine */}
                    <SettingsSection title={t("settings_advanced")} icon={<Cpu size={16} />}>
                        <SettingRow
                            title="Cookie Authentication (via browser session)"
                            desc="Reads session cookies from your selected local browser on-demand to access age-restricted or private videos across YouTube, Instagram, TikTok, Twitter/X, and Reddit. Advisory: Platforms may flag personal accounts for automated activity if downloading frequently; consider using a secondary browser or dedicated account."
                        >
                            <select
                                value={settings.cookiesFromBrowser || "none"}
                                onChange={(e) => updateSetting("cookiesFromBrowser", e.target.value)}
                                className="bg-surface-2 border border-border-subtle rounded-md px-3 py-1.5 text-caption font-semibold outline-none text-primary cursor-pointer"
                            >
                                <option value="none">Disabled (default)</option>
                                <option value="chrome">Chrome</option>
                                <option value="edge">Edge</option>
                                <option value="firefox">Firefox</option>
                                <option value="brave">Brave</option>
                                <option value="opera">Opera</option>
                                <option value="vivaldi">Vivaldi</option>
                            </select>
                        </SettingRow>

                        <SettingToggle
                            title="Allow Insecure SSL (Corporate/School Proxies)"
                            desc="Bypasses TLS certificate validation. Only enable if you are behind an enterprise, university, or antivirus proxy that inspects SSL traffic. Disabled by default for security."
                            checked={!!settings.allowInsecureSSL}
                            onChange={(v) => updateSetting("allowInsecureSSL", v)}
                        />

                        <SettingRow title={t("settings_custom_flags")} desc={t("settings_custom_flags_desc")}>
                            <input
                                type="text"
                                placeholder="--throttled-rate 100K ..."
                                value={settings.customFlags}
                                onChange={(e) => updateSetting("customFlags", e.target.value)}
                                className="settings-input font-mono w-56"
                            />
                        </SettingRow>

                        <SettingRow
                            title="yt-dlp Engine Status"
                            desc="Active core extraction & muxing binary. YouTube changes their player frequently — keep this updated to maintain 100% download reliability."
                        >
                            <div className="flex flex-col sm:flex-row sm:items-center gap-2">
                                <span className="text-caption font-mono bg-surface-2 px-2.5 py-1 rounded-md text-primary font-bold border border-border-subtle shrink-0">
                                    {engineInfo?.current_version ? `v${engineInfo.current_version}` : "yt-dlp Core"}
                                    {engineInfo?.is_custom_updated && (
                                        <span className="ml-1.5 px-1.5 py-0.5 rounded text-[10px] bg-accent/20 text-accent uppercase font-sans">
                                            User Updated
                                        </span>
                                    )}
                                </span>

                                <div className="flex items-center gap-2 flex-wrap">
                                    <button
                                        type="button"
                                        disabled={isCheckingEngine || isUpdatingEngine}
                                        onClick={handleCheckEngineUpdate}
                                        className="px-3 py-1.5 rounded-lg bg-surface-2 hover:bg-surface-3 text-caption font-semibold flex items-center gap-1.5 text-accent border border-border-subtle cursor-pointer disabled:opacity-50 transition-colors"
                                    >
                                        <RefreshCw size={13} className={isCheckingEngine ? "animate-spin" : ""} />
                                        <span>{isCheckingEngine ? "Checking GitHub..." : "Check Engine Update"}</span>
                                    </button>

                                    {engineUpdateCheck?.update_available && (
                                        <button
                                            type="button"
                                            disabled={isUpdatingEngine}
                                            onClick={handleUpdateEngine}
                                            className="px-3 py-1.5 rounded-lg bg-accent hover:bg-accent-hover text-white text-caption font-bold flex items-center gap-1.5 cursor-pointer shadow-sm disabled:opacity-50 transition-all animate-pulse"
                                        >
                                            {isUpdatingEngine ? (
                                                <Loader2 size={13} className="animate-spin" />
                                            ) : (
                                                <Download size={13} />
                                            )}
                                            <span>
                                                {isUpdatingEngine
                                                    ? "Updating..."
                                                    : `Upgrade to v${engineUpdateCheck.latest_version}`}
                                            </span>
                                        </button>
                                    )}
                                </div>
                            </div>
                        </SettingRow>

                        {engineStatusMessage && (
                            <div className="p-3 rounded-xl bg-surface-2 border border-border-subtle text-caption flex items-center gap-2 text-secondary animate-in fade-in">
                                <Sparkles size={14} className="text-accent shrink-0" />
                                <span>{engineStatusMessage}</span>
                            </div>
                        )}
                    </SettingsSection>

                    {/* Companion Extension Security & Pairing */}
                    <SettingsSection title="Companion Extension Security & Loopback Bridge" icon={<Shield size={16} />}>
                        <SettingRow
                            title="Paired Companion Extension"
                            desc="Devizee uses Trust-On-First-Use (TOFU) pairing to ensure only your authorized browser extension can send download commands over local loopback port 42421."
                        >
                            <div className="flex items-center gap-2">
                                <span className="font-mono text-xs px-2.5 py-1 rounded bg-surface-2 text-primary border border-border-subtle truncate max-w-xs">
                                    {pairedExtension || "Auto-binding on first extension action"}
                                </span>
                                {pairedExtension && (
                                    <button
                                        type="button"
                                        onClick={handleResetPairing}
                                        className="px-2.5 py-1 text-xs font-semibold rounded bg-status-danger/10 text-status-danger hover:bg-status-danger/20 transition-colors cursor-pointer"
                                    >
                                        Reset Pairing
                                    </button>
                                )}
                            </div>
                        </SettingRow>

                        <SettingRow
                            title="Local Bridge Secret Token"
                            desc="Constant-time verified 256-bit token stored in LocalAppData for zero-config extension authentication."
                        >
                            <div className="flex items-center gap-2">
                                <span className="font-mono text-xs px-2.5 py-1 rounded bg-surface-2 text-secondary border border-border-subtle truncate max-w-xs">
                                    {bridgeToken ? `${bridgeToken.slice(0, 10)}••••••••${bridgeToken.slice(-6)}` : "Loading..."}
                                </span>
                                <button
                                    type="button"
                                    onClick={handleCopyBridgeToken}
                                    className="px-2.5 py-1 text-xs font-semibold rounded bg-surface-2 text-primary hover:bg-hover border border-border-subtle transition-colors flex items-center gap-1 cursor-pointer"
                                >
                                    {tokenCopied ? <Check size={12} className="text-status-success" /> : <Copy size={12} />}
                                    <span>{tokenCopied ? "Copied" : "Copy"}</span>
                                </button>
                            </div>
                        </SettingRow>
                    </SettingsSection>
                </div>
            )}

            {/* TAB 6: ABOUT & ROADMAP */}
            {activeSection === "about" && (
                <div className="space-y-6 animate-in fade-in duration-150">
                    {/* Hero Header */}
                    <div className="p-6 bg-surface-1 rounded-2xl border border-border-subtle shadow-sm space-y-4">
                        <div className="flex flex-wrap items-center justify-between gap-4">
                            <div className="flex items-center gap-3.5">
                                <div className="w-14 h-14 rounded-2xl bg-accent-subtle text-accent flex items-center justify-center font-black text-title shadow-xs">
                                    DV
                                </div>
                                <div>
                                    <div className="flex items-center gap-2">
                                        <h3 className="font-extrabold text-title-sm text-primary tracking-tight">Devizee Lite — Universal Video Downloader & Multimedia Companion</h3>
                                        <span className="px-2 py-0.5 rounded-full bg-accent/15 text-accent text-[11px] font-bold">
                                            v0.7.2
                                        </span>
                                    </div>
                                    <p className="text-caption text-secondary">Universal High-Performance Media Downloader • Tauri v2 & Rust Native</p>
                                </div>
                            </div>

                            <div className="flex flex-wrap items-center gap-2">
                                <a
                                    href="https://github.com/Touseeef/devizee-lite-universal-video-downloader"
                                    target="_blank"
                                    rel="noreferrer"
                                    className="px-3 py-2 rounded-xl bg-surface-2 hover:bg-surface-3 border border-border-subtle text-caption font-semibold text-primary transition-all flex items-center gap-1.5 cursor-pointer shadow-2xs hover:scale-[1.02]"
                                >
                                    <span>GitHub Repo</span>
                                    <ExternalLink size={13} />
                                </a>
                                {onOpenSupportedSites && (
                                    <button
                                        type="button"
                                        onClick={onOpenSupportedSites}
                                        className="px-3 py-2 rounded-xl bg-accent hover:bg-accent-hover text-white text-caption font-semibold transition-all flex items-center gap-1.5 cursor-pointer shadow-2xs hover:scale-[1.02]"
                                    >
                                        <Globe size={13} />
                                        <span>Supported Sites & DRM</span>
                                    </button>
                                )}
                                <a
                                    href="https://github.com/Touseeef/devizee-lite-universal-video-downloader/issues/new?template=bug.md"
                                    target="_blank"
                                    rel="noreferrer"
                                    className="px-3 py-2 rounded-xl bg-status-danger/10 hover:bg-status-danger/20 border border-status-danger/30 text-caption font-semibold text-status-danger transition-all flex items-center gap-1.5 cursor-pointer shadow-2xs hover:scale-[1.02]"
                                >
                                    <span>Report a Bug</span>
                                    <ExternalLink size={13} />
                                </a>
                                <a
                                    href="https://github.com/Touseeef/devizee-lite-universal-video-downloader/issues/new?template=feature.md"
                                    target="_blank"
                                    rel="noreferrer"
                                    className="px-3 py-2 rounded-xl bg-accent/10 hover:bg-accent/20 border border-accent/30 text-caption font-semibold text-accent transition-all flex items-center gap-1.5 cursor-pointer shadow-2xs hover:scale-[1.02]"
                                >
                                    <span>Request a Feature</span>
                                    <ExternalLink size={13} />
                                </a>
                            </div>
                        </div>

                        <p className="text-body-sm text-secondary leading-relaxed">
                            Engineered from the ground up to eliminate bloated, ad-ridden web downloaders and slow, clunky GUIs.
                            Devizee combines a sandboxed native engine with an intelligent browser companion extension, local loopback zero-cloud relay, and an integrated multimedia hub with an 8-band hardware-accelerated equalizer.
                        </p>

                        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3 pt-1">
                            <div className="p-3.5 rounded-xl bg-surface-2 border border-border-subtle/60 space-y-1">
                                <span className="text-[12px] font-bold text-primary flex items-center gap-1.5">
                                    <Shield size={13} className="text-accent" /> Zero Telemetry
                                </span>
                                <p className="text-[11px] text-tertiary">100% local processing, zero analytics, no user tracking, no cloud servers.</p>
                            </div>
                            <div className="p-3.5 rounded-xl bg-surface-2 border border-border-subtle/60 space-y-1">
                                <span className="text-[12px] font-bold text-primary flex items-center gap-1.5">
                                    <Cpu size={13} className="text-accent" /> Job Objects Sandbox
                                </span>
                                <p className="text-[11px] text-tertiary">Windows Job Objects guarantees child yt-dlp & ffmpeg processes cleanly terminate.</p>
                            </div>
                            <div className="p-3.5 rounded-xl bg-surface-2 border border-border-subtle/60 space-y-1">
                                <span className="text-[12px] font-bold text-primary flex items-center gap-1.5">
                                    <Globe size={13} className="text-accent" /> Browser-to-Desktop Relay
                                </span>
                                <p className="text-[11px] text-tertiary">Manifest V3 extension with crosshair sniffer and zero-cloud 127.0.0.1 bridge.</p>
                            </div>
                            <div className="p-3.5 rounded-xl bg-surface-2 border border-border-subtle/60 space-y-1">
                                <span className="text-[12px] font-bold text-primary flex items-center gap-1.5">
                                    <Sliders size={13} className="text-accent" /> 8-Band Equalizer Suite
                                </span>
                                <p className="text-[11px] text-tertiary">Web Audio API equalizer, custom preset manager, volume boost & live waveform.</p>
                            </div>
                        </div>
                    </div>

                    {/* F3: System Info + Copy Diagnostics */}
                    <div className="p-6 bg-surface-1 rounded-2xl border border-border-subtle shadow-sm space-y-4">
                        <div className="flex flex-wrap items-center justify-between gap-3">
                            <div className="flex items-center gap-2.5">
                                <div className="w-8 h-8 rounded-lg bg-accent-subtle text-accent flex items-center justify-center">
                                    <Cpu size={16} />
                                </div>
                                <div>
                                    <h3 className="font-bold text-body text-primary">System Information</h3>
                                    <p className="text-caption text-secondary">Useful for bug reports and support</p>
                                </div>
                            </div>
                            <button
                                type="button"
                                onClick={async () => {
                                    const match = navigator.userAgent.match(/Edg\/([\d.]+)/);
                                    const webview = match ? match[1] : "unknown";
                                    const info = [
                                        "Devizee Lite — Universal Video Downloader & Multimedia Companion v0.7.2",
                                        `Platform: ${navigator.platform}`,
                                        `User agent: ${navigator.userAgent}`,
                                        `WebView2: ${webview}`,
                                        `Language: ${navigator.language}`,
                                        `Screen: ${window.screen.width}x${window.screen.height}`,
                                        `Device pixel ratio: ${window.devicePixelRatio}`,
                                        `Timestamp: ${new Date().toISOString()}`,
                                    ].join("\n");
                                    try {
                                        await navigator.clipboard.writeText(info);
                                        setDiagCopied(true);
                                        setTimeout(() => setDiagCopied(false), 2000);
                                    } catch (e) {
                                        console.error("Clipboard failed:", e);
                                    }
                                }}
                                className={`px-3 py-2 rounded-xl text-caption font-bold transition-all flex items-center gap-1.5 cursor-pointer shadow-2xs ${diagCopied
                                    ? "bg-status-success text-white"
                                    : "bg-surface-2 hover:bg-surface-3 border border-border-subtle text-primary"
                                    }`}
                                title="Copy diagnostic info to clipboard"
                            >
                                {diagCopied ? (
                                    <>
                                        <Check size={13} />
                                        <span>Copied!</span>
                                    </>
                                ) : (
                                    <>
                                        <Copy size={13} />
                                        <span>Copy Diagnostics</span>
                                    </>
                                )}
                            </button>
                        </div>
                        <pre className="p-3 rounded-xl bg-surface-2/60 border border-border-subtle text-[11px] font-mono text-secondary leading-relaxed whitespace-pre-wrap overflow-x-auto">
                            {`Devizee Lite — Universal Video Downloader & Multimedia Companion v0.7.2 · Tauri v2 · Rust + React
Repository: github.com/Touseeef/devizee-lite-universal-video-downloader
Privacy: Zero telemetry. All processing local.`}
                        </pre>
                    </div>

                    {/* Devizee Lite vs Devizee Pro (All-In-One Suite) Roadmap Matrix */}
                    <div className="p-6 bg-surface-1 rounded-2xl border border-border-subtle shadow-sm space-y-4">
                        <div className="flex flex-wrap items-center justify-between gap-2">
                            <div>
                                <h3 className="font-bold text-body text-primary">Product Roadmap: Devizee Lite vs Devizee Pro (All-In-One Suite)</h3>
                                <p className="text-caption text-secondary">Architectural comparison and phased evolution from Lite to Pro</p>
                            </div>
                            <span className="px-2.5 py-1 rounded-full bg-accent/15 text-accent text-[11px] font-bold border border-accent/20">
                                Phase 1 & 2 Shipped
                            </span>
                        </div>

                        <div className="overflow-x-auto rounded-xl border border-border-subtle/80">
                            <table className="w-full text-left border-collapse text-caption">
                                <thead>
                                    <tr className="bg-surface-2/80 border-b border-border-subtle text-secondary font-bold">
                                        <th className="p-3">Capability / Dimension</th>
                                        <th className="p-3">Devizee Lite (Current · v0.7.2)</th>
                                        <th className="p-3 text-accent">Devizee Pro (All-In-One Suite)</th>
                                    </tr>
                                </thead>
                                <tbody className="divide-y divide-border-subtle/60 text-secondary">
                                    <tr className="hover:bg-surface-2/40 transition-colors">
                                        <td className="p-3 font-semibold text-primary">Core Purpose</td>
                                        <td className="p-3 font-medium text-status-success">Universal Video, Audio & Playlist Downloader + Multimedia Companion</td>
                                        <td className="p-3 font-semibold text-accent">Full-Spectrum Multi-Protocol Download Manager (IDM-Class + Torrents)</td>
                                    </tr>
                                    <tr className="hover:bg-surface-2/40 transition-colors">
                                        <td className="p-3 font-semibold text-primary">Media & File Sources</td>
                                        <td className="p-3">1,000+ streaming sites (YouTube up to 8K, TikTok, IG, X, FB, Twitch, Reddit, SoundCloud, Bilibili)</td>
                                        <td className="p-3 font-semibold text-accent">Streaming sites + Direct file downloads (ISO, ZIP, EXE, PDF) + BitTorrent / Magnets</td>
                                    </tr>
                                    <tr className="hover:bg-surface-2/40 transition-colors">
                                        <td className="p-3 font-semibold text-primary">Multi-Segment Acceleration</td>
                                        <td className="p-3 text-tertiary">Direct Stream (Single Pipe) with .part file automatic resumption</td>
                                        <td className="p-3 font-semibold text-accent">16–32 Simultaneous HTTP Range Chunks with dynamic connection splitting</td>
                                    </tr>
                                    <tr className="hover:bg-surface-2/40 transition-colors">
                                        <td className="p-3 font-semibold text-primary">Browser Companion Extension</td>
                                        <td className="p-3 font-medium text-status-success">Shipped: Manifest V3 with Crosshair Sniffer, Multi-Media Radar & "Now Playing" Radar</td>
                                        <td className="p-3 font-semibold text-accent">Deep DOM webpage link grabber, batch file sniffer & automatic download interception</td>
                                    </tr>
                                    <tr className="hover:bg-surface-2/40 transition-colors">
                                        <td className="p-3 font-semibold text-primary">Visual Trimming & Subtitles</td>
                                        <td className="p-3 font-medium text-status-success">Interactive Range Trimmer (start/end sliders, 30s/60s/5m presets) + Subtitle Downloader</td>
                                        <td className="p-3 font-semibold text-accent">Multi-segment clip batcher, lossy/lossless transcode presets & chapter splitter</td>
                                    </tr>
                                    <tr className="hover:bg-surface-2/40 transition-colors">
                                        <td className="p-3 font-semibold text-primary">Sound & Equalizer Engine</td>
                                        <td className="p-3 font-medium text-status-success">8-Band Hardware EQ, Custom Preset Saving, Volume Booster & Live Waveform</td>
                                        <td className="p-3 font-semibold text-accent">AcoustID audio fingerprinting, automatic ID3 tagger & album art grabber</td>
                                    </tr>
                                    <tr className="hover:bg-surface-2/40 transition-colors">
                                        <td className="p-3 font-semibold text-primary">Automated Scheduling & Routing</td>
                                        <td className="p-3 text-tertiary">Multi-item queue with bulk pause/resume/delete + Speed Limiter toggle</td>
                                        <td className="p-3 font-semibold text-accent">Quiet-hours scheduler (off-peak overnight downloads), auto-shutdown & smart folder router</td>
                                    </tr>
                                    <tr className="hover:bg-surface-2/40 transition-colors">
                                        <td className="p-3 font-semibold text-primary">Privacy & Sandboxing</td>
                                        <td className="p-3 font-medium text-status-success">100% Local, Windows Job Objects isolation, zero telemetry, zero tracking</td>
                                        <td className="p-3 font-medium text-status-success">100% Local, Job Objects isolation, optional private cloud auto-sync (Drive/NAS)</td>
                                    </tr>
                                </tbody>
                            </table>
                        </div>
                    </div>

                    {/* Phased Strategic Roadmap */}
                    <div className="p-6 bg-surface-1 rounded-2xl border border-border-subtle shadow-sm space-y-4">
                        <div>
                            <h3 className="font-bold text-body text-primary">Strategic Release Roadmap</h3>
                            <p className="text-caption text-secondary">Current delivery status and active engineering milestones</p>
                        </div>

                        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                            {/* Phase 1 */}
                            <div className="p-4 rounded-xl bg-surface-2/70 border border-status-success/30 space-y-2">
                                <div className="flex items-center justify-between">
                                    <span className="text-caption font-bold text-status-success flex items-center gap-1.5">
                                        <Check size={14} className="text-status-success" /> Phase 1: Devizee Lite Core
                                    </span>
                                    <span className="px-2 py-0.5 rounded text-[10px] font-bold bg-status-success/15 text-status-success uppercase">
                                        Shipped · v0.7.2
                                    </span>
                                </div>
                                <p className="text-[12px] text-secondary">
                                    Tauri v2 + Rust native core with Windows Job Objects process isolation. Universal media extraction across 1,000+ streaming sites up to 8K 60fps HDR, studio audio extraction (FLAC, MP3 320k, WAV, Opus), visual range trimmer, multi-language subtitle download, built-in multimedia player with 8-band hardware-accelerated equalizer, custom user preset saving, volume booster, and in-app one-click yt-dlp core updates.
                                </p>
                            </div>

                            {/* Phase 2 */}
                            <div className="p-4 rounded-xl bg-surface-2/70 border border-status-success/30 space-y-2">
                                <div className="flex items-center justify-between">
                                    <span className="text-caption font-bold text-status-success flex items-center gap-1.5">
                                        <Check size={14} className="text-status-success" /> Phase 2: Companion Browser Extension
                                    </span>
                                    <span className="px-2 py-0.5 rounded text-[10px] font-bold bg-status-success/15 text-status-success uppercase">
                                        Shipped · v1.1
                                    </span>
                                </div>
                                <p className="text-[12px] text-secondary">
                                    Full Manifest V3 extension across Chrome, Edge, Brave, Opera, and Vivaldi. Features the interactive Crosshair Element Sniffer with on-hover targeting, page Multi-Media Radar with live "Now Playing" playback detection, floating video grabber pill with vector SVG icons, zero-cloud local loopback HTTP relay (127.0.0.1:42421), custom devizee:// protocol handler, and 4 synchronized UI themes.
                                </p>
                            </div>

                            {/* Phase 3 */}
                            <div className="p-4 rounded-xl bg-surface-2/70 border border-accent/40 space-y-2">
                                <div className="flex items-center justify-between">
                                    <span className="text-caption font-bold text-accent flex items-center gap-1.5">
                                        <RefreshCw size={14} className="text-accent animate-spin" /> Phase 3: Pro Multi-Segment Engine
                                    </span>
                                    <span className="px-2 py-0.5 rounded text-[10px] font-bold bg-accent/20 text-accent uppercase">
                                        In Development
                                    </span>
                                </div>
                                <p className="text-[12px] text-secondary">
                                    High-throughput 16–32 parallel HTTP range chunk multi-segment download engine. Generic direct file downloading (ZIP, ISO, EXE, PDF, DMG) with dynamic connection splitting, intelligent socket pooling, per-task bandwidth shaping, and direct IDM replacement capabilities.
                                </p>
                            </div>

                            {/* Phase 4 */}
                            <div className="p-4 rounded-xl bg-surface-2/70 border border-border-subtle/80 space-y-2">
                                <div className="flex items-center justify-between">
                                    <span className="text-caption font-bold text-tertiary flex items-center gap-1.5">
                                        <Clock size={14} /> Phase 4: BitTorrent & Cloud Ecosystem
                                    </span>
                                    <span className="px-2 py-0.5 rounded text-[10px] font-bold bg-surface-3 text-secondary uppercase">
                                        Planned
                                    </span>
                                </div>
                                <p className="text-[12px] text-secondary">
                                    Rust-native BitTorrent / Magnet protocol client (rqbit sidecar engine), automated off-peak overnight download scheduling with post-task system sleep/shutdown, AcoustID automatic audio metadata & album art tagger, and automated background sync to private cloud storage (Google Drive, OneDrive, Nextcloud, local NAS).
                                </p>
                            </div>
                        </div>
                    </div>
                </div>
            )}
        </div>
    );
}