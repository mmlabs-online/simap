import { readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { MUSIC_FORMATS, MUSIC_LIMITS, MUSIC_TRACK_SOURCES } from "@/lib/music/types";
import { DRIVE_ID_RE } from "@/server/drive/config";

const sql = readFileSync(
  path.resolve(process.cwd(), "db/migrations/20261208170000_music.sql"),
  "utf8",
);

describe("music migration equals the TS constants", () => {
  it("music migration checks equal MUSIC_LIMITS, MUSIC_FORMATS, DRIVE_ID_RE and the playlist cap (between 0 and playlistMax - 1)", () => {
    expect(sql).toContain(`char_length(title) between 1 and ${MUSIC_LIMITS.title}`);
    expect(sql).toContain(`char_length(artist) between 1 and ${MUSIC_LIMITS.artist}`);
    expect(sql).toContain(`format in (${MUSIC_FORMATS.map((f) => `'${f}'`).join(", ")})`);
    expect(sql).toContain(`position between 0 and ${MUSIC_LIMITS.playlistMax - 1}`);
    expect(sql).toContain(`drive_file_id ~ '${DRIVE_ID_RE.source}'`);
  });
});

describe("tombstone migration equals the TS constants", () => {
  it("tombstone migration's source check equals MUSIC_TRACK_SOURCES", () => {
    const tomb = readFileSync(
      path.resolve(process.cwd(), "db/migrations/20261210120000_music_track_tombstone.sql"),
      "utf8",
    );
    expect(tomb).toContain(`source in (${MUSIC_TRACK_SOURCES.map((f) => `'${f}'`).join(", ")})`);
  });
});
