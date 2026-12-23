// Music library shapes and limits shared by route handlers and UI types (SIM-153, PRE-13, PRE-14, D173, D174).
// The database checks in db/migrations/20261208170000_music.sql equal these values (src/server/music/sql-sync.test.ts).

export const MUSIC_FORMATS = ["mp3", "mp4"] as const;
export type MusicFormat = (typeof MUSIC_FORMATS)[number];

/** Who added a track: `admin` = Admin library upload, `lounge` = member upload in a Music Lounge (SIM-185). Equals the DB check. */
export const MUSIC_TRACK_SOURCES = ["admin", "lounge"] as const;
export type MusicTrackSource = (typeof MUSIC_TRACK_SOURCES)[number];

/** Title and artist are counted in code points; a room playlist holds at most `playlistMax` tracks. */
export const MUSIC_LIMITS = {
  title: 100,
  artist: 100,
  playlistMax: 100,
  /** Lounge queue (PRE-15): pending items in all, and per member. */
  loungeQueueMax: 50,
  loungePerMember: 10,
  /** Per file: 15 MB. */
  fileBytes: 15 * 1024 * 1024,
  /** Per file: 10 minutes. */
  durationMs: 600_000,
  /** Per org, hidden tracks included: 2 GB (raised from 1 GB by D239). */
  libraryBytes: 2 * 1024 ** 3,
  /** Per member: 500 MB of the member's own live lounge uploads, hidden included (OQ-179, raised from 100 MB by D206). */
  memberBytes: 500 * 1024 * 1024,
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
  /** Which route added the track; SIM-186 filters on it. */
  source: MusicTrackSource;
};

/** A track in the library list: the uploader's display name (null when no member row exists) is resolved by the server. */
export type MusicLibraryTrackDto = MusicTrackDto & {
  uploadedByName: string | null;
  /** The uploader's member row is deactivated (the name is still returned); false when there is no member row. */
  uploadedByDeactivated: boolean;
  /** The caller uploaded this track (the server compares `uploaded_by` with the token's sub). A display gate only: the delete route decides. */
  mine?: boolean;
};

export type MusicLibraryDto = {
  tracks: MusicLibraryTrackDto[];
  usedBytes: number;
  limitBytes: number;
  /** The caller's own live lounge uploads, hidden included, against the per-member limit (OQ-179). */
  memberQuota?: { usedBytes: number; limitBytes: number };
};

/** Response of the lounge member upload: the new library track and the lounge state (null: see the route). */
export type LoungeUploadDto = { track: MusicLibraryTrackDto; state: MusicStateDto | null };

/** A track in a room's jukebox playlist (PRE-14): shown tracks only. */
export type JukeboxTrackDto = {
  id: string;
  title: string;
  artist: string | null;
  durationMs: number;
};

/** A pending item of a lounge queue; the adder's name is resolved by the server. */
export type LoungeItemDto = {
  id: string;
  track: JukeboxTrackDto;
  addedBy: { memberId: string; name: string };
  /** Who uploaded the track (name null when no member row exists) and when (ISO 8601), resolved by the server. */
  uploadedBy?: { name: string | null; deactivated: boolean };
  uploadedAt?: string;
};

/**
 * A room's music state (PRE-13, PRE-14). Times are epoch milliseconds on the server's clock: `startedAtMs` is the
 * server time at which offset 0 of the current track played (playing only), `serverTimeMs` is the server's now.
 */
export type MusicStateDto = {
  roomId: string;
  source: "jukebox" | "lounge";
  /** A `jukebox` fixture is placed in the room. */
  hasJukebox: boolean;
  status: "stopped" | "playing" | "paused";
  /** Null when stopped. */
  track: JukeboxTrackDto | null;
  startedAtMs: number | null;
  pausedOffsetMs: number | null;
  serverTimeMs: number;
  /** In position order, shown tracks only. */
  playlist: JukeboxTrackDto[];
  /** Lounge only (PRE-15), else empty: pending items, head first. `queue[0]` is the playing item and equals `track`. */
  queue: LoungeItemDto[];
};
