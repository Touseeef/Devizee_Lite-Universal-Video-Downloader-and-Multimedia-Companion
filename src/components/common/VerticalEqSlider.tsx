import React, { useRef, useState, useCallback } from "react";

interface Props {
    value: number;
    min?: number;
    max?: number;
    onChange: (v: number) => void;
}

export function VerticalEqSlider({ value, min = -12, max = 12, onChange }: Props) {
    const trackRef = useRef<HTMLDivElement>(null);
    const [dragging, setDragging] = useState(false);
    const draggingRef = useRef(false);

    const pctFromValue = (v: number) => ((v - min) / (max - min)) * 100;

    const updateFromPointer = useCallback(
        (clientY: number) => {
            const el = trackRef.current;
            if (!el) return;
            const rect = el.getBoundingClientRect();
            const y = clientY - rect.top;
            const pct = 1 - Math.max(0, Math.min(1, y / rect.height));
            const calculated = Math.round(min + pct * (max - min));
            onChange(calculated);
        },
        [min, max, onChange]
    );

    const handlePointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
        e.preventDefault();
        draggingRef.current = true;
        setDragging(true);
        updateFromPointer(e.clientY);

        const onPointerMove = (ev: PointerEvent) => {
            if (draggingRef.current) {
                updateFromPointer(ev.clientY);
            }
        };

        const onPointerUp = () => {
            draggingRef.current = false;
            setDragging(false);
            window.removeEventListener("pointermove", onPointerMove);
            window.removeEventListener("pointerup", onPointerUp);
            window.removeEventListener("pointercancel", onPointerUp);
        };

        window.addEventListener("pointermove", onPointerMove);
        window.addEventListener("pointerup", onPointerUp);
        window.addEventListener("pointercancel", onPointerUp);
    };

    const handleWheel = (e: React.WheelEvent<HTMLDivElement>) => {
        e.preventDefault();
        const delta = e.deltaY < 0 ? 1 : -1;
        const next = Math.max(min, Math.min(max, value + delta));
        onChange(next);
    };

    const handleDoubleClick = (e: React.MouseEvent) => {
        e.stopPropagation();
        onChange(0);
    };

    const handleKeyDown = (e: React.KeyboardEvent) => {
        if (e.key === "ArrowUp") {
            e.preventDefault();
            onChange(Math.min(max, value + 1));
        } else if (e.key === "ArrowDown") {
            e.preventDefault();
            onChange(Math.max(min, value - 1));
        } else if (e.key === "Home") {
            e.preventDefault();
            onChange(max);
        } else if (e.key === "End") {
            e.preventDefault();
            onChange(min);
        } else if (e.key === "0" || e.key === "Backspace") {
            e.preventDefault();
            onChange(0);
        }
    };

    const pct = pctFromValue(value);
    const thumbTop = 100 - pct;
    const isCenter = value === 0;
    const isPositive = value > 0;
    const fillTop = Math.min(50, thumbTop);
    const fillHeight = Math.abs(50 - thumbTop);

    return (
        <div className="flex flex-col items-center gap-2 select-none">
            <div
                ref={trackRef}
                tabIndex={0}
                role="slider"
                aria-valuenow={value}
                aria-valuemin={min}
                aria-valuemax={max}
                onPointerDown={handlePointerDown}
                onWheel={handleWheel}
                onDoubleClick={handleDoubleClick}
                onKeyDown={handleKeyDown}
                className="relative w-10 h-44 cursor-pointer focus:outline-none group/slider"
                style={{ touchAction: "none" }}
                title="Drag or scroll to adjust gain. Double-click to reset to 0dB."
            >
                {/* Track Line */}
                <div className="absolute left-1/2 -translate-x-1/2 top-0 bottom-0 w-1.5 rounded-full bg-surface-3 border border-border-subtle/60 group-hover/slider:border-accent/40 transition-colors" />

                {/* Fill Range from Center (0dB) */}
                <div
                    className={`absolute left-1/2 -translate-x-1/2 rounded-full pointer-events-none transition-all duration-75 ${
                        isCenter ? "" : isPositive ? "bg-accent/70 shadow-xs shadow-accent/40" : "bg-status-warning/70"
                    }`}
                    style={{ top: `${fillTop}%`, height: `${fillHeight}%`, width: 6 }}
                />

                {/* 0 dB Center Mark */}
                <div className="absolute left-0 right-0 h-px bg-border-strong pointer-events-none" style={{ top: "50%" }} />

                {/* Draggable Slider Thumb */}
                <div
                    className={`absolute left-1/2 w-6 h-6 rounded-full bg-white shadow-md pointer-events-none flex items-center justify-center transition-transform ${
                        dragging ? "scale-125 shadow-lg" : "group-hover/slider:scale-110"
                    }`}
                    style={{
                        top: `${thumbTop}%`,
                        transform: "translate(-50%, -50%)",
                        border: isPositive
                            ? "2px solid var(--color-accent, #14b8a6)"
                            : isCenter
                                ? "2px solid var(--color-border-strong, #999)"
                                : "2px solid var(--color-status-warning, #f59e0b)",
                    }}
                >
                    <div
                        className={`w-2 h-2 rounded-full ${
                            isPositive
                                ? "bg-accent"
                                : isCenter
                                    ? "bg-border-strong"
                                    : "bg-status-warning"
                        }`}
                    />
                </div>
            </div>
        </div>
    );
}
