// src/components/media/PlayerScrubber.tsx
import React, { useEffect, useRef, useState, useCallback, useMemo } from "react";

interface PlayerScrubberProps {
    mediaRef: React.RefObject<HTMLMediaElement | null>;
    isPlaying: boolean;
    formatSeconds: (secs: number) => string;
    onCommitSeek: (time: number) => void;
    variant?: "fullscreen" | "theater" | "standard";
    className?: string;
}

interface BufferedRange {
    start: number;
    end: number;
}

export const PlayerScrubber = React.memo(function PlayerScrubber({
    mediaRef,
    isPlaying,
    formatSeconds,
    onCommitSeek,
    variant = "standard",
    className = "",
}: PlayerScrubberProps) {
    const trackRef = useRef<HTMLDivElement | null>(null);
    const [currentTime, setCurrentTime] = useState(0);
    const [duration, setDuration] = useState(0);
    const [buffered, setBuffered] = useState<BufferedRange[]>([]);
    const [isDragging, setIsDragging] = useState(false);
    const [dragValue, setDragValue] = useState(0);

    // Hover tooltip state
    const [hoverTime, setHoverTime] = useState<number | null>(null);
    const [hoverPos, setHoverPos] = useState<number>(0);

    // Sync buffered ranges from media element
    const updateBuffered = useCallback(() => {
        const el = mediaRef.current;
        if (!el || !el.buffered) return;
        const ranges: BufferedRange[] = [];
        for (let i = 0; i < el.buffered.length; i++) {
            ranges.push({
                start: el.buffered.start(i),
                end: el.buffered.end(i),
            });
        }
        setBuffered(ranges);
    }, [mediaRef]);

    // rAF loop while playing for butter-smooth scrubber ticks without parent re-renders
    useEffect(() => {
        let animId: number;

        const updateTick = () => {
            const el = mediaRef.current;
            if (el) {
                if (!isDragging) {
                    setCurrentTime(el.currentTime || 0);
                }
                const d = el.duration;
                if (Number.isFinite(d) && d > 0 && d !== duration) {
                    setDuration(d);
                }
            }
            if (isPlaying) {
                animId = requestAnimationFrame(updateTick);
            }
        };

        if (isPlaying) {
            animId = requestAnimationFrame(updateTick);
        } else {
            // Static single update when paused
            const el = mediaRef.current;
            if (el) {
                if (!isDragging) setCurrentTime(el.currentTime || 0);
                if (Number.isFinite(el.duration) && el.duration > 0) setDuration(el.duration);
                updateBuffered();
            }
        }

        return () => {
            if (animId) cancelAnimationFrame(animId);
        };
    }, [isPlaying, isDragging, duration, mediaRef, updateBuffered]);

    // Listen to media element events (timeupdate, loadedmetadata, durationchange, progress)
    useEffect(() => {
        const el = mediaRef.current;
        if (!el) return;

        const onTimeUpdate = () => {
            if (!isDragging) {
                setCurrentTime(el.currentTime || 0);
            }
        };

        const onDurationChange = () => {
            if (Number.isFinite(el.duration) && el.duration > 0) {
                setDuration(el.duration);
            }
        };

        const onProgress = () => {
            updateBuffered();
        };

        el.addEventListener("timeupdate", onTimeUpdate);
        el.addEventListener("durationchange", onDurationChange);
        el.addEventListener("loadedmetadata", onDurationChange);
        el.addEventListener("progress", onProgress);

        // Initial setup
        if (Number.isFinite(el.duration) && el.duration > 0) {
            setDuration(el.duration);
        }
        setCurrentTime(el.currentTime || 0);
        updateBuffered();

        return () => {
            el.removeEventListener("timeupdate", onTimeUpdate);
            el.removeEventListener("durationchange", onDurationChange);
            el.removeEventListener("loadedmetadata", onDurationChange);
            el.removeEventListener("progress", onProgress);
        };
    }, [mediaRef, isDragging, updateBuffered]);

    const activeDisplayTime = isDragging ? dragValue : currentTime;
    const progressPercent = duration > 0 ? Math.min(100, Math.max(0, (activeDisplayTime / duration) * 100)) : 0;

    const getTimeFromPointer = useCallback((clientX: number): number => {
        if (!trackRef.current) return 0;
        const rect = trackRef.current.getBoundingClientRect();
        if (rect.width <= 0) return 0;
        const ratio = Math.max(0, Math.min(1, (clientX - rect.left) / rect.width));
        return ratio * (duration || 0);
    }, [duration]);

    const handlePointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
        e.preventDefault();
        (e.target as HTMLElement).setPointerCapture?.(e.pointerId);
        const targetTime = getTimeFromPointer(e.clientX);
        setIsDragging(true);
        setDragValue(targetTime);
    };

    const handlePointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
        if (!trackRef.current) return;
        const rect = trackRef.current.getBoundingClientRect();
        const clientX = e.clientX;
        const ratio = Math.max(0, Math.min(1, (clientX - rect.left) / rect.width));
        setHoverPos(ratio * 100);
        setHoverTime(ratio * (duration || 0));

        if (isDragging) {
            const targetTime = ratio * (duration || 0);
            setDragValue(targetTime);
        }
    };

    const handlePointerUp = (e: React.PointerEvent<HTMLDivElement>) => {
        if (isDragging) {
            try {
                (e.target as HTMLElement).releasePointerCapture?.(e.pointerId);
            } catch { }
            const finalTime = getTimeFromPointer(e.clientX);
            setIsDragging(false);
            setCurrentTime(finalTime);
            onCommitSeek(finalTime);
        }
    };

    const handlePointerLeave = () => {
        setHoverTime(null);
    };

    // Calculate buffered segments as percentage width styles
    const bufferedElements = useMemo(() => {
        if (duration <= 0) return null;
        return buffered.map((b, i) => {
            const startPct = Math.max(0, Math.min(100, (b.start / duration) * 100));
            const endPct = Math.max(0, Math.min(100, (b.end / duration) * 100));
            const widthPct = Math.max(0, endPct - startPct);
            return (
                <div
                    key={i}
                    className="absolute top-0 bottom-0 bg-slate-400/50 dark:bg-white/25 rounded-full pointer-events-none"
                    style={{ left: `${startPct}%`, width: `${widthPct}%` }}
                />
            );
        });
    }, [buffered, duration]);

    if (variant === "fullscreen") {
        return (
            <div className={`flex items-center gap-3 w-full select-none ${className}`}>
                <span className="text-[11px] font-mono text-white/70 w-12 text-left tabular-nums shrink-0">
                    {formatSeconds(activeDisplayTime)}
                </span>

                <div
                    ref={trackRef}
                    onPointerDown={handlePointerDown}
                    onPointerMove={handlePointerMove}
                    onPointerUp={handlePointerUp}
                    onPointerCancel={handlePointerUp}
                    onPointerLeave={handlePointerLeave}
                    className="group relative flex-1 h-6 flex items-center cursor-pointer touch-none"
                >
                    {/* Track Background */}
                    <div className="relative w-full h-1.5 group-hover:h-2 bg-white/20 rounded-full overflow-hidden transition-all duration-150">
                        {/* Buffered Ranges */}
                        {bufferedElements}
                        {/* Played Progress Bar */}
                        <div
                            className="absolute top-0 bottom-0 left-0 bg-accent rounded-full transition-none"
                            style={{ width: `${progressPercent}%` }}
                        />
                    </div>

                    {/* Thumb Scrubber Indicator */}
                    <div
                        className="absolute w-3.5 h-3.5 -ml-1.75 rounded-full bg-white shadow-md border border-black/20 opacity-0 group-hover:opacity-100 transition-opacity duration-150 pointer-events-none"
                        style={{ left: `${progressPercent}%` }}
                    />

                    {/* Hover Timestamp Tooltip */}
                    {hoverTime !== null && (
                        <div
                            className="absolute bottom-6 -translate-x-1/2 px-2 py-0.5 rounded bg-black/85 text-white text-[10px] font-mono font-medium pointer-events-none shadow-md border border-white/10 z-50 whitespace-nowrap"
                            style={{ left: `${hoverPos}%` }}
                        >
                            {formatSeconds(hoverTime)}
                        </div>
                    )}
                </div>

                <span className="text-[11px] font-mono text-white/70 w-12 text-right tabular-nums shrink-0">
                    {formatSeconds(duration || 0)}
                </span>
            </div>
        );
    }

    // Theater and Standard variants
    return (
        <div className={`space-y-1 select-none ${className}`}>
            <div className="flex items-center justify-between text-[11px] font-mono text-tertiary">
                <span className="tabular-nums">{formatSeconds(activeDisplayTime)}</span>
                <span className="tabular-nums">{formatSeconds(duration || 0)}</span>
            </div>

            <div
                ref={trackRef}
                onPointerDown={handlePointerDown}
                onPointerMove={handlePointerMove}
                onPointerUp={handlePointerUp}
                onPointerCancel={handlePointerUp}
                onPointerLeave={handlePointerLeave}
                className="group relative w-full h-5 flex items-center cursor-pointer touch-none"
            >
                {/* Track Bar Background */}
                <div className="relative w-full h-2 group-hover:h-2.5 bg-slate-300 dark:bg-surface-3 rounded-full overflow-hidden transition-all duration-150 border border-slate-400/60 dark:border-border-subtle shadow-inner">
                    {/* Buffered Ranges */}
                    {bufferedElements}
                    {/* Played Progress Bar */}
                    <div
                        className="absolute top-0 bottom-0 left-0 bg-accent rounded-full transition-none shadow-xs"
                        style={{ width: `${progressPercent}%` }}
                    />
                </div>

                {/* Scrubber Thumb — Always clearly visible, scales slightly on hover */}
                <div
                    className="absolute w-3.5 h-3.5 -ml-1.75 rounded-full bg-accent shadow-md ring-2 ring-surface-1 group-hover:scale-125 transition-transform duration-150 pointer-events-none"
                    style={{ left: `${progressPercent}%` }}
                />

                {/* Hover Time Tooltip */}
                {hoverTime !== null && (
                    <div
                        className="absolute bottom-5 -translate-x-1/2 px-2 py-0.5 rounded bg-surface-1 border border-border-subtle text-primary text-[10px] font-mono font-semibold pointer-events-none shadow-md z-50 whitespace-nowrap"
                        style={{ left: `${hoverPos}%` }}
                    >
                        {formatSeconds(hoverTime)}
                    </div>
                )}
            </div>
        </div>
    );
});
