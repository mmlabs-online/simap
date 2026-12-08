import { describe, expect, it } from "vitest";
import {
  contentTypeFor,
  durationLabel,
  formatDuration,
  formatUploadedAt,
  formatUsage,
  titleFromFileName,
  usedPercent,
} from "./format";

describe("contentTypeFor", () => {
  it("maps the accepted extensions, case-insensitively", () => {
    expect(contentTypeFor("a.mp3")).toBe("audio/mpeg");
    expect(contentTypeFor("A.MP3")).toBe("audio/mpeg");
    expect(contentTypeFor("a.mp4")).toBe("audio/mp4");
    expect(contentTypeFor("a.M4A")).toBe("audio/mp4");
  });
  it("refuses other types and names without an extension", () => {
    expect(contentTypeFor("a.wav")).toBeNull();
    expect(contentTypeFor("mp3")).toBeNull();
    expect(contentTypeFor("")).toBeNull();
  });
});

describe("titleFromFileName", () => {
  it("strips the last extension and trims", () => {
    expect(titleFromFileName("  My song.v2.mp3 ")).toBe("My song.v2");
    expect(titleFromFileName("noext")).toBe("noext");
  });
  it("normalises to NFC", () => {
    const decomposed = "Ánh.mp3";
    expect(titleFromFileName(decomposed)).toBe("Ánh");
    expect(titleFromFileName(decomposed)).toHaveLength(3);
  });
  it("caps at 100 code points, counting an emoji once", () => {
    const t = titleFromFileName(`${"😀".repeat(120)}.mp3`);
    expect([...t]).toHaveLength(100);
  });
  it("returns an empty string when nothing is left", () => {
    expect(titleFromFileName(".mp3")).toBe("");
  });
});

describe("durations", () => {
  it("formatDuration", () => {
    expect(formatDuration(0)).toBe("0:00");
    expect(formatDuration(59_999)).toBe("0:59");
    expect(formatDuration(225_000)).toBe("3:45");
    expect(formatDuration(600_000)).toBe("10:00");
  });
  it("durationLabel singular and plural", () => {
    expect(durationLabel(225_000)).toBe("3 minutes 45 seconds");
    expect(durationLabel(61_000)).toBe("1 minute 1 second");
    expect(durationLabel(120_000)).toBe("2 minutes");
    expect(durationLabel(1000)).toBe("1 second");
  });
});

describe("usage", () => {
  const GB = 1024 ** 3;
  it("formatUsage", () => {
    expect(formatUsage(0, GB)).toEqual({ usedMb: "0.0", limit: "1 GB" });
    expect(formatUsage(327_155_712, GB)).toEqual({ usedMb: "312.0", limit: "1 GB" });
  });
  it("usedPercent clamps and treats limit 0 as full", () => {
    expect(usedPercent(0, GB)).toBe(0);
    expect(usedPercent(GB, GB)).toBe(100);
    expect(usedPercent(GB * 2, GB)).toBe(100);
    expect(usedPercent(5, 0)).toBe(100);
  });
});

describe("formatUploadedAt", () => {
  it("uses UTC+7 and rolls the day over", () => {
    expect(formatUploadedAt("2026-03-05T17:30:00Z")).toBe("06 Mar 2026, 00:30");
  });
});
