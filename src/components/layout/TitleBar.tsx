import { useEffect, useState } from "react";
import { getCurrentWindow } from "@tauri-apps/api/window";
import { invoke } from "@tauri-apps/api/core";
import { Copy, Minus, Square, X } from "lucide-react";
import logo from "../../assets/devizee-logo.png";

export function TitleBar({
    minimizeToTray = true,
    onCloseClick,
}: {
    minimizeToTray?: boolean;
    onCloseClick?: () => void;
}) {
    const [isMaximized, setIsMaximized] = useState(false);
    const appWindow = getCurrentWindow();

    useEffect(() => {
        let mounted = true;

        const checkMaximized = async () => {
            try {
                const max = await appWindow.isMaximized();
                if (mounted) setIsMaximized(max);
            } catch { }
        };

        checkMaximized();

        // Listen for window resize / maximize changes
        let unlistenResize: (() => void) | null = null;
        appWindow.onResized(() => {
            checkMaximized();
        }).then((f) => {
            unlistenResize = f;
        });

        return () => {
            mounted = false;
            if (unlistenResize) unlistenResize();
        };
    }, []);

    const handleStartDrag = (e: React.MouseEvent) => {
        if (e.button === 0 && !(e.target as HTMLElement).closest("button")) {
            appWindow.startDragging().catch((err) => {
                console.error("Failed to start dragging:", err);
            });
        }
    };

    const handleMinimize = async (e: React.MouseEvent) => {
        e.stopPropagation();
        try {
            await appWindow.minimize();
        } catch (e) {
            console.error("Failed to minimize window:", e);
        }
    };

    const handleToggleMaximize = async (e: React.MouseEvent) => {
        e.stopPropagation();
        try {
            await appWindow.toggleMaximize();
            const max = await appWindow.isMaximized();
            setIsMaximized(max);
        } catch (e) {
            console.error("Failed to toggle maximize:", e);
        }
    };

    const handleClose = async (e: React.MouseEvent) => {
        e.stopPropagation();
        if (onCloseClick) {
            onCloseClick();
            return;
        }
        try {
            if (minimizeToTray) {
                await appWindow.hide();
            } else {
                await invoke("exit_app");
            }
        } catch (e) {
            console.error("Failed to close/hide window:", e);
            try {
                await appWindow.close();
            } catch { }
        }
    };

    return (
        <div
            data-tauri-drag-region
            onMouseDown={handleStartDrag}
            onDoubleClick={handleToggleMaximize}
            className="h-[52px] w-full bg-surface-1/90 backdrop-blur-md flex items-center justify-between select-none shrink-0 z-50 text-secondary border-b border-border-subtle"
        >
            {/* Left: Branding (Logo + Devizee Lite + Universal Downloader & Multimedia Companion) */}
            <div
                data-tauri-drag-region
                className="flex items-center gap-3 px-4 h-full pointer-events-none select-none shrink-0"
            >
                <img
                    src={logo}
                    alt="Devizee"
                    className="w-8 h-8 object-contain shrink-0"
                    draggable={false}
                />
                <div className="flex flex-col justify-center min-w-0">
                    <span className="font-bold text-[14px] leading-tight tracking-tight text-primary truncate">
                        Devizee Lite
                    </span>
                    <span className="text-[10px] font-medium text-tertiary leading-tight mt-0.5 whitespace-nowrap">
                        Universal Downloader &amp; Multimedia Companion
                    </span>
                </div>
            </div>

            {/* Draggable Title Bar Area */}
            <div
                data-tauri-drag-region
                onMouseDown={handleStartDrag}
                className="flex-1 h-full cursor-default"
            />

            {/* Right: Window Controls (Minimize, Maximize/Restore, Close) */}
            <div
                className="flex items-center h-full"
                onMouseDown={(e) => e.stopPropagation()}
            >
                <button
                    type="button"
                    onClick={handleMinimize}
                    className="h-full px-3.5 flex items-center justify-center text-secondary hover:text-primary hover:bg-surface-2 transition-colors cursor-pointer"
                    title="Minimize"
                >
                    <Minus size={13} strokeWidth={2} />
                </button>

                <button
                    type="button"
                    onClick={handleToggleMaximize}
                    className="h-full px-3.5 flex items-center justify-center text-secondary hover:text-primary hover:bg-surface-2 transition-colors cursor-pointer"
                    title={isMaximized ? "Restore Down" : "Maximize"}
                >
                    {isMaximized ? (
                        <Copy size={11} strokeWidth={2} className="rotate-90" />
                    ) : (
                        <Square size={11} strokeWidth={2} />
                    )}
                </button>

                <button
                    type="button"
                    onClick={handleClose}
                    className="h-full px-4 flex items-center justify-center text-secondary hover:text-white hover:bg-[#e81123] transition-colors cursor-pointer"
                    title={minimizeToTray ? "Minimize to Tray" : "Close"}
                >
                    <X size={13} strokeWidth={2} />
                </button>
            </div>
        </div>
    );
}
