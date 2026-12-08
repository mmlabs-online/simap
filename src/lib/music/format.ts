// Pure display and file-name helpers for the Music page (SIM-155, PRE-13). No DOM, no Date.now.
import { formatBytes } from "@/lib/report/images";
import { MUSIC_LIMITS } from "./types";

/** Content type to send for an audio file name; null for an extension the library does not accept. */
export function contentTypeFor(fileName: string): "audio/mpeg" | "audio/mp4" | null {
  const dot = fileName.lastIndexOf(".");
  if (dot < 0) return null;
  const ext = fileName.slice(dot + 1).toLowerCase();
  if (ext === "mp3") return "audio/mpeg";
  if (ext === "mp4" || ext === "m4a") return "audio/mp4";
  return null;
}

/** Default title: the file name without its last extension, NFC, trimmed, at most 100 code points; "" if nothing is left. */
export function titleFromFileName(fileName: string): string {
  const dot = fileName.lastIndexOf(".");
  const base = (dot < 0 ? fileName : fileName.slice(0, dot)).normalize("NFC").trim();
  return [...base].slice(0, MUSIC_LIMITS.title).join("").trim();
}

/** `m:ss` for a track length. */
export function formatDuration(ms: number): string {
  const total = Math.max(0, Math.floor(ms / 1000));
  const s = total % 60;
  return `${Math.floor(total / 60)}:${s < 10 ? "0" : ""}${s}`;
}

/** Spoken length: "3 minutes 45 seconds". */
export function durationLabel(ms: number): string {
  const total = Math.max(0, Math.floor(ms / 1000));
  const m = Math.floor(total / 60);
  const s = total % 60;
  const part = (n: number, unit: string) => `${n} ${unit}${n === 1 ? "" : "s"}`;
  if (m === 0) return part(s, "second");
  return s === 0 ? part(m, "minute") : `${part(m, "minute")} ${part(s, "second")}`;
}

export const formatTrackSize = formatBytes;

/** Used space in MB (binary, one decimal) and the limit as "1 GB" (or MB below 1 GB). */
export function formatUsage(used: number, limit: number): { usedMb: string; limit: string } {
  const gb = limit / 1024 ** 3;
  return {
    usedMb: (used / 1024 ** 2).toFixed(1),
    limit:
      gb >= 1
        ? `${Number.isInteger(gb) ? gb : gb.toFixed(1)} GB`
        : `${Math.round(limit / 1024 ** 2)} MB`,
  };
}

/** 0-100, clamped; a limit of 0 reads as full. */
export function usedPercent(used: number, limit: number): number {
  if (limit <= 0) return 100;
  return Math.min(100, Math.max(0, (used / limit) * 100));
}

const AT = new Intl.DateTimeFormat("en-GB", {
  timeZone: "Asia/Ho_Chi_Minh",
  day: "2-digit",
  month: "short",
  year: "numeric",
  hour: "2-digit",
  minute: "2-digit",
  hourCycle: "h23",
});

/** An ISO instant in the office's time zone (UTC+7, D35), e.g. `06 Mar 2026, 00:30`. */
export function formatUploadedAt(iso: string): string {
  const p = Object.fromEntries(AT.formatToParts(new Date(iso)).map((x) => [x.type, x.value]));
  return `${p.day} ${p.month} ${p.year}, ${p.hour}:${p.minute}`;
}
