import React, { useRef, useCallback } from "react";
import { formatSecondsToTime } from "../../lib/format";

interface DualRangeSliderProps {
    min: number;
    max: number;
    startValue: number;
    endValue: number;
    onChange: (newStart: number, newEnd: number) => void;
    showHours?: boolean;
}

export const DualRangeSlider: React.FC<DualRangeSliderProps> = ({
    min,
    max,
    startValue,
    endValue,
    onChange,
    showHours = false,
}) => {
    const trackRef = useRef<HTMLDivElement>(null);
    const draggingRef = useRef<"start" | "end" | null>(null);

    const safeMin = Math.max(0, min);
    const safeMax = Math.max(safeMin + 1, max);
    const safeStart = Math.min(Math.max(safeMin, startValue), safeMax - 1);
    const safeEnd = Math.max(Math.min(safeMax, endValue), safeStart + 1);

    const range = safeMax - safeMin;
    const startPercent = Math.max(0, Math.min(100, ((safeStart - safeMin) / range) * 100));
    const endPercent = Math.max(0, Math.min(100, ((safeEnd - safeMin) / range) * 100));

    const handlePointerDown = (handle: "start" | "end", e: React.PointerEvent) => {
        e.preventDefault();
        e.stopPropagation();
        draggingRef.current = handle;
        (e.target as HTMLElement).setPointerCapture(e.pointerId);
    };

    const handlePointerMove = useCallback(
        (e: React.PointerEvent) => {
            if (!draggingRef.current || !trackRef.current) return;
            const rect = trackRef.current.getBoundingClientRect();
            const posX = Math.max(0, Math.min(rect.width, e.clientX - rect.left));
            const ratio = posX / rect.width;
            const targetSec = Math.round(safeMin + ratio * range);

            if (draggingRef.current === "start") {
                const nextStart = Math.min(targetSec, safeEnd - 1);
                onChange(Math.max(safeMin, nextStart), safeEnd);
            } else if (draggingRef.current === "end") {
                const nextEnd = Math.max(targetSec, safeStart + 1);
                onChange(safeStart, Math.min(safeMax, nextEnd));
            }
        },
        [safeMin, safeMax, safeStart, safeEnd, range, onChange]
    );

    const handlePointerUp = (e: React.PointerEvent) => {
        if (draggingRef.current) {
            try {
                (e.target as HTMLElement).releasePointerCapture(e.pointerId);
            } catch (_) {}
            draggingRef.current = null;
        }
    };

    return (
        <div className="w-full py-4 select-none">
            <div
                ref={trackRef}
                onPointerMove={handlePointerMove}
                onPointerUp={handlePointerUp}
                className="relative h-2 w-full bg-surface-3 rounded-full cursor-pointer touch-none"
                onClick={(e) => {
                    if (draggingRef.current || !trackRef.current) return;
                    const rect = trackRef.current.getBoundingClientRect();
                    const ratio = Math.max(0, Math.min(1, (e.clientX - rect.left) / rect.width));
                    const clickSec = Math.round(safeMin + ratio * range);
                    const distToStart = Math.abs(clickSec - safeStart);
                    const distToEnd = Math.abs(clickSec - safeEnd);
                    if (distToStart < distToEnd) {
                        onChange(Math.min(clickSec, safeEnd - 1), safeEnd);
                    } else {
                        onChange(safeStart, Math.max(clickSec, safeStart + 1));
                    }
                }}
            >
                {/* Active Highlighted Range */}
                <div
                    className="absolute top-0 bottom-0 bg-accent rounded-full transition-all duration-75 shadow-xs"
                    style={{
                        left: `${startPercent}%`,
                        width: `${Math.max(0, endPercent - startPercent)}%`,
                    }}
                />

                {/* Start Drag Handle */}
                <div
                    role="slider"
                    aria-label="Trim Start Handle"
                    aria-valuenow={safeStart}
                    aria-valuemin={safeMin}
                    aria-valuemax={safeEnd - 1}
                    tabIndex={0}
                    onPointerDown={(e) => handlePointerDown("start", e)}
                    onPointerMove={handlePointerMove}
                    onPointerUp={handlePointerUp}
                    onKeyDown={(e) => {
                        if (e.key === "ArrowLeft" || e.key === "ArrowDown") {
                            e.preventDefault();
                            onChange(Math.max(safeMin, safeStart - 1), safeEnd);
                        } else if (e.key === "ArrowRight" || e.key === "ArrowUp") {
                            e.preventDefault();
                            onChange(Math.min(safeEnd - 1, safeStart + 1), safeEnd);
                        }
                    }}
                    className="absolute top-1/2 -translate-y-1/2 -translate-x-1/2 w-4.5 h-4.5 bg-white border-2 border-accent rounded-full shadow-md cursor-ew-resize hover:scale-115 active:scale-95 transition-transform flex items-center justify-center z-10 focus:outline-none focus:ring-2 focus:ring-accent/50"
                    style={{ left: `${startPercent}%` }}
                >
                    <div className="w-1.5 h-1.5 bg-accent rounded-full" />
                    {/* Floating Start Tooltip */}
                    <div className="absolute bottom-full mb-1.5 px-1.5 py-0.5 rounded bg-surface-1 border border-border-subtle shadow-sm text-[10px] font-mono font-bold text-accent whitespace-nowrap pointer-events-none">
                        {formatSecondsToTime(safeStart, showHours)}
                    </div>
                </div>

                {/* End Drag Handle */}
                <div
                    role="slider"
                    aria-label="Trim End Handle"
                    aria-valuenow={safeEnd}
                    aria-valuemin={safeStart + 1}
                    aria-valuemax={safeMax}
                    tabIndex={0}
                    onPointerDown={(e) => handlePointerDown("end", e)}
                    onPointerMove={handlePointerMove}
                    onPointerUp={handlePointerUp}
                    onKeyDown={(e) => {
                        if (e.key === "ArrowLeft" || e.key === "ArrowDown") {
                            e.preventDefault();
                            onChange(safeStart, Math.max(safeStart + 1, safeEnd - 1));
                        } else if (e.key === "ArrowRight" || e.key === "ArrowUp") {
                            e.preventDefault();
                            onChange(safeStart, Math.min(safeMax, safeEnd + 1));
                        }
                    }}
                    className="absolute top-1/2 -translate-y-1/2 -translate-x-1/2 w-4.5 h-4.5 bg-white border-2 border-accent rounded-full shadow-md cursor-ew-resize hover:scale-115 active:scale-95 transition-transform flex items-center justify-center z-10 focus:outline-none focus:ring-2 focus:ring-accent/50"
                    style={{ left: `${endPercent}%` }}
                >
                    <div className="w-1.5 h-1.5 bg-accent rounded-full" />
                    {/* Floating End Tooltip */}
                    <div className="absolute bottom-full mb-1.5 px-1.5 py-0.5 rounded bg-surface-1 border border-border-subtle shadow-sm text-[10px] font-mono font-bold text-accent whitespace-nowrap pointer-events-none">
                        {formatSecondsToTime(safeEnd, showHours)}
                    </div>
                </div>
            </div>

            {/* Total Duration Readout Bar */}
            <div className="flex items-center justify-between text-[10px] font-mono text-tertiary mt-2 px-0.5">
                <span>{formatSecondsToTime(safeMin, showHours)}</span>
                <span className="font-semibold text-accent">
                    Duration: {formatSecondsToTime(Math.max(0, safeEnd - safeStart), showHours)}
                </span>
                <span>{formatSecondsToTime(safeMax, showHours)}</span>
            </div>
        </div>
    );
};
