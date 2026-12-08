// Music library shapes and limits shared by route handlers and UI types (SIM-153, PRE-13, PRE-14, D173, D174).
// The database checks in db/migrations/20261208170000_music.sql equal these values (src/server/music/sql-sync.test.ts).

export const MUSIC_FORMATS = ["mp3", "mp4"] as const;
export type MusicFormat = (typeof MUSIC_FORMATS)[number];

/** Title and artist are counted in code points; a room playlist holds at most `playlistMax` tracks. */
export const MUSIC_LIMITS = {
  title: 100,
  artist: 100,
  playlistMax: 100,
  /** Per file: 10 MB. */
  fileBytes: 10 * 1024 * 1024,
  /** Per file: 10 minutes. */
  durationMs: 600_000,
  /** Per org, hidden tracks included: 1 GB. */
  libraryBytes: 1024 ** 3,
} as const;

export type MusicTrackDto = {
  id: string;
  title: string;
  artist: string | null;
  format: MusicFormat;
  durationMs: number;
  sizeBytes: number;
  uploadedBy: string;
  /** ISO 8601 instant. */
  uploadedAt: string;
  hidden: boolean;
};

export type MusicLibraryDto = { tracks: MusicTrackDto[]; usedBytes: number; limitBytes: number };
