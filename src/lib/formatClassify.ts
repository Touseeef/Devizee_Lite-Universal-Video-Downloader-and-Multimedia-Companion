// src/lib/formatClassify.ts

export const isVideoFormat = (fmt: string): boolean => {
  if (!fmt) return true;
  const f = fmt.toLowerCase();
  if (f.startsWith("audio (") || f === "bestaudio/best" || f.includes("audio_only"))
    return false;
  return (
    f.includes("video") ||
    f.includes("height<=") ||
    f.includes("4320p") ||
    f.includes("2160p") ||
    f.includes("1440p") ||
    f.includes("1080p") ||
    f.includes("720p") ||
    f.includes("480p") ||
    f.includes("360p") ||
    f.includes("240p") ||
    f.includes("144p") ||
    f.includes("8k") ||
    f.includes("4k") ||
    f.includes("2k") ||
    f.includes("mp4") ||
    f.includes("mkv") ||
    f.includes("webm") ||
    f.includes("avi") ||
    f.includes("mov")
  );
};

export const isAudioFormat = (fmt: string): boolean => {
  if (!fmt) return false;
  const f = fmt.toLowerCase();
  if (isVideoFormat(fmt)) return false;
  return (
    f.includes("audio") ||
    f.includes("mp3") ||
    f.includes("m4a") ||
    f.includes("flac") ||
    f.includes("wav") ||
    f.includes("opus") ||
    f.includes("aac") ||
    f.includes("ogg")
  );
};

export const formatDisplayBadge = (fmt: string): string => {
  if (!fmt) return "Media";
  const f = fmt.trim();

  const clipMatch = f.match(/(\[Clip [^\]]+\])/i);
  const clipSuffix = clipMatch ? ` ${clipMatch[1]}` : "";
  let cleanFmt = f.replace(/\[Clip [^\]]+\]/i, "").trim();

  // Strip verbose notes from badges (e.g. "4K (2160p Ultra HD) — Note: ...")
  if (cleanFmt.includes(" — Note:")) {
    cleanFmt = cleanFmt.split(" — Note:")[0].trim();
  }

  // If already a clean badge (e.g. "4K (VP9)", "1080p (H.264)", "Audio (AAC)"),
  // return it directly with clipSuffix preserved.
  if (!cleanFmt.includes("+") && !cleanFmt.includes("/") && !cleanFmt.startsWith("best")) {
    return `${cleanFmt}${clipSuffix}`;
  }

  if (isAudioFormat(cleanFmt)) {
    const extMatch =
      cleanFmt.match(/\(([A-Z0-9]+)\)/i) ||
      cleanFmt.match(/(mp3|m4a|flac|wav|opus|aac|ogg)/i);
    const ext = extMatch ? extMatch[1].toUpperCase() : "AUDIO";
    return `Audio (${ext})${clipSuffix}`;
  }

  if (cleanFmt.includes("2160") || cleanFmt.includes("4k")) return `4K (2160p)${clipSuffix}`;
  if (cleanFmt.includes("1440") || cleanFmt.includes("2k")) return `2K (1440p)${clipSuffix}`;
  if (cleanFmt.includes("1080")) return `1080p Video${clipSuffix}`;
  if (cleanFmt.includes("720")) return `720p Video${clipSuffix}`;
  if (cleanFmt.includes("480")) return `480p Video${clipSuffix}`;
  if (cleanFmt.includes("360")) return `360p Video${clipSuffix}`;

  const extMatch = cleanFmt.match(/(mp4|mkv|webm|avi|mov)/i);
  if (extMatch) return `${extMatch[1].toUpperCase()} Video${clipSuffix}`;

  return `Video${clipSuffix}`;
};