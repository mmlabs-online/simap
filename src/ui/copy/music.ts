import { MUSIC_LIMITS } from "@/lib/music/types";

const MB = MUSIC_LIMITS.fileBytes / 1024 ** 2;
const MINUTES = MUSIC_LIMITS.durationMs / 60_000;

/** English strings of the jukebox and the Music page in Configurations (D36, PRE-13). */
export const musicCopy = {
  jukebox: {
    label: "Jukebox. Open music",
    playingLabel: "Jukebox, playing",
  },
  /** The listening client on the check-in map (PRE-13). */
  listen: {
    button: "Music",
    clickToListen: "Click to listen",
    titleOn: "Music is on. Click to turn it off.",
    titleOff: "Music is off. Click to turn it on.",
    unavailable: "Music unavailable",
    nowPlaying: (title: string, artist: string | null, status: "playing" | "paused") =>
      `Now playing: ${artist ? `${title} \u2013 ${artist}` : title} (${status === "playing" ? "playing" : "paused"})`,
  },
  eyebrow: "Configurations",
  title: "Music",
  subtitle: "Upload and manage the tracks your office can play.",
  noAccess: "Only an Admin can manage the music library.",
  loading: "Loading the music library",
  retry: "Retry",
  storage: {
    label: "Library space",
    used: (usedMb: string, limit: string) => `${usedMb} MB of ${limit} used`,
    near: "The library is almost full. Hidden tracks count too.",
    full: "The library is full. Hidden tracks count too, so hiding does not free space.",
  },
  tabs: {
    label: "Library filter",
    shown: "Shown",
    hidden: "Hidden",
    count: (n: number) => `${n} ${n === 1 ? "track" : "tracks"}`,
  },
  list: {
    emptyShown: "No tracks yet. Upload the first one.",
    emptyHidden: "No hidden tracks.",
    hiddenBadge: "Hidden",
    uploadedBy: (name: string, at: string) => `Uploaded by ${name} on ${at}`,
    unknownUploader: "a former member",
    noArtist: "No artist",
    formatBadge: { mp3: "MP3", mp4: "MP4" },
    length: "Length",
    size: "Size",
  },
  rows: {
    rename: "Rename",
    hide: "Hide",
    show: "Show",
    renameLabel: (title: string) => `Rename ${title}`,
    hideLabel: (title: string) => `Hide ${title}`,
    showLabel: (title: string) => `Show ${title}`,
    renamed: "Track renamed.",
    hidden: "Track hidden.",
    shown: "Track shown.",
    hiddenCaption:
      "Hidden tracks leave playlists and queues and do not return to them. They still count toward the library size.",
  },
  rename: {
    title: "Rename track",
    titleLabel: "Title",
    artistLabel: "Artist (optional)",
    submit: "Save",
    submitting: "Saving",
    unchanged: "Change the title or the artist to save.",
    emptyTitle: "Enter a title of 1 to 100 characters.",
    artistTooLong: "The artist is at most 100 characters.",
  },
  upload: {
    open: "Upload track",
    title: "Upload a track",
    fileLabel: "Audio file (MP3, MP4 or M4A)",
    noFile: "No file chosen.",
    titleLabel: "Title",
    artistLabel: "Artist (optional)",
    licence: "I confirm I have the right to play this track in our office.",
    licenceHelp: `Up to ${MB} MB and ${MINUTES} minutes per file.`,
    submit: "Upload",
    submitting: "Uploading",
    uploading: (name: string) => `Uploading ${name}`,
    cancelUpload: "Cancel upload",
    cancelled: "Upload cancelled.",
    uploaded: "Track uploaded.",
    blocked: {
      busy: "Another upload is running.",
      noFile: "Choose an audio file to upload.",
      badType: "Choose an MP3, MP4 or M4A file.",
      tooLarge: `The file is larger than ${MB} MB.`,
      full: "The file does not fit in the space left in the library.",
      title: "Enter a title of 1 to 100 characters.",
      licence: "Confirm the licence to upload.",
    },
  },
  errors: {
    not_found: "This track no longer exists. The list was refreshed.",
    invalid_request: "The change could not be read. Reload the page and try again.",
    licence_not_confirmed: "Confirm that you have the right to play this track.",
    library_full:
      "The 1 GB library is full. Hidden tracks still count, so hiding does not free space.",
    invalid_option: "Check the title and the artist. Each is at most 100 characters.",
    not_allowed: "Only an Admin can change the music library.",
    drive_error: "The track could not be saved to storage. Try again later.",
    audio_invalid: "This is not a valid MP3 or MP4 audio file.",
    audio_too_large: `This file is larger than ${MB} MB.`,
    audio_too_long: `This track is longer than ${MINUTES} minutes.`,
  } as Record<string, string>,
} as const;
