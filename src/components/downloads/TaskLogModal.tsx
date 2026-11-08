// src/components/downloads/TaskLogModal.tsx
import React, { useState, useEffect, useRef } from "react";
import { invoke } from "@tauri-apps/api/core";
import { X, Copy, Check, Terminal, RefreshCw, Shield } from "lucide-react";

interface TaskLogModalProps {
    taskId: string;
    title: string;
    isOpen: boolean;
    onClose: () => void;
    isActive?: boolean;
}

export const TaskLogModal: React.FC<TaskLogModalProps> = ({
    taskId,
    title,
    isOpen,
    onClose,
    isActive = false,
}) => {
    const [logContent, setLogContent] = useState<string>("Loading terminal log...");
    const [loading, setLoading] = useState<boolean>(true);
    const [copied, setCopied] = useState<boolean>(false);
    const bottomRef = useRef<HTMLDivElement>(null);

    const fetchLog = async () => {
        try {
            const result = await invoke<string>("get_task_log", { taskId });
            setLogContent(result || "No log entries recorded for this task.");
        } catch (err) {
            setLogContent(`Failed to read task log: ${String(err)}`);
        } finally {
            setLoading(false);
        }
    };

    useEffect(() => {
        if (!isOpen) return;
        setLoading(true);
        fetchLog();

        if (isActive) {
            const interval = setInterval(fetchLog, 1500);
            return () => clearInterval(interval);
        }
    }, [isOpen, taskId, isActive]);

    const handleCopy = async () => {
        try {
            await navigator.clipboard.writeText(logContent);
            setCopied(true);
            setTimeout(() => setCopied(false), 2000);
        } catch {
            // ignore
        }
    };

    if (!isOpen) return null;

    return (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/60 backdrop-blur-sm animate-fade-in">
            <div
                className="w-full max-w-3xl max-h-[85vh] flex flex-col rounded-xl border border-border-card bg-surface shadow-2xl overflow-hidden animate-scale-up"
                onClick={(e) => e.stopPropagation()}
            >
                {/* Header */}
                <div className="flex items-center justify-between px-5 py-3.5 border-b border-border-card bg-surface-header">
                    <div className="flex items-center gap-2.5 overflow-hidden">
                        <Terminal size={18} className="text-primary shrink-0" />
                        <div className="truncate">
                            <h3 className="text-sm font-semibold text-primary truncate">
                                Task Terminal Log
                            </h3>
                            <p className="text-[11px] text-tertiary truncate">
                                {title || taskId}
                            </p>
                        </div>
                    </div>
                    <div className="flex items-center gap-2 shrink-0">
                        <button
                            type="button"
                            onClick={fetchLog}
                            className="p-1.5 rounded-lg text-tertiary hover:text-primary hover:bg-hover transition-colors"
                            title="Refresh Log"
                        >
                            <RefreshCw size={15} className={loading ? "animate-spin" : ""} />
                        </button>
                        <button
                            type="button"
                            onClick={handleCopy}
                            className="flex items-center gap-1.5 px-2.5 py-1 text-xs font-medium rounded-lg text-tertiary hover:text-primary hover:bg-hover border border-border-card transition-colors"
                            title="Copy Sanitized Log"
                        >
                            {copied ? <Check size={13} className="text-status-success" /> : <Copy size={13} />}
                            <span>{copied ? "Copied" : "Copy"}</span>
                        </button>
                        <button
                            type="button"
                            onClick={onClose}
                            className="p-1.5 rounded-lg text-tertiary hover:text-primary hover:bg-hover transition-colors"
                        >
                            <X size={16} />
                        </button>
                    </div>
                </div>

                {/* Privacy Badge */}
                <div className="flex items-center gap-2 px-5 py-2 bg-surface-alt/50 border-b border-border-card text-[11px] text-tertiary">
                    <Shield size={13} className="text-primary shrink-0" />
                    <span>User paths (%USERPROFILE%), auth tokens, and session cookies are automatically sanitized.</span>
                </div>

                {/* Console Log Area */}
                <div className="flex-1 p-4 overflow-y-auto font-mono text-[11px] leading-relaxed bg-[#0d1117] text-[#c9d1d9] select-text">
                    {logContent.split("\n").map((line, idx) => {
                        let colorClass = "text-[#c9d1d9]";
                        if (line.startsWith("[INIT]") || line.startsWith("[COMPLETE]") || line.startsWith("[DONE]")) {
                            colorClass = "text-emerald-400 font-semibold";
                        } else if (line.startsWith("[ERROR]") || line.includes("ERROR:") || line.includes("Error:")) {
                            colorClass = "text-rose-400 font-semibold";
                        } else if (line.startsWith("[STDERR]") || line.includes("WARNING:") || line.includes("Warning:")) {
                            colorClass = "text-amber-400";
                        } else if (line.startsWith("[download]")) {
                            colorClass = "text-sky-300";
                        } else if (line.startsWith("[Merger]") || line.startsWith("[ExtractAudio]")) {
                            colorClass = "text-purple-300";
                        }

                        return (
                            <div key={idx} className={`${colorClass} hover:bg-white/5 px-1 rounded transition-colors break-all whitespace-pre-wrap`}>
                                {line}
                            </div>
                        );
                    })}
                    <div ref={bottomRef} />
                </div>

                {/* Footer */}
                <div className="flex items-center justify-between px-5 py-2.5 border-t border-border-card bg-surface-header text-[11px] text-tertiary">
                    <div className="flex items-center gap-1.5">
                        <span className={`w-2 h-2 rounded-full ${isActive ? "bg-emerald-500 animate-pulse" : "bg-zinc-500"}`} />
                        <span>{isActive ? "Engine Active (Streaming Live)" : "Task Finished"}</span>
                    </div>
                    <button
                        type="button"
                        onClick={onClose}
                        className="px-3 py-1 rounded-md bg-hover text-primary font-medium hover:bg-hover-strong transition-colors"
                    >
                        Close
                    </button>
                </div>
            </div>
        </div>
    );
};
