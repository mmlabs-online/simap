import { MUSIC_LIMITS } from "@/lib/music/types";
import {
  EXPECTED_PRICE_MAX_ADD,
  EXPECTED_PRICE_MAX_SKIP,
  EXPECTED_PRICE_MAX_UPLOAD,
} from "@/lib/points/music-charge";
import { text } from "./map-item";
import { isCanonicalUuid } from "./uuid";

/** Content types accepted for an audio upload; the byte sniff alone decides the real format (PRE-13). */
export const UPLOAD_CONTENT_TYPES = [
  "audio/mpeg",
  "audio/mp3",
  "audio/mp4",
  "audio/x-m4a",
  "audio/m4a",
  "video/mp4",
  "application/octet-stream",
] as const;

export type UploadQueryValue = { title: string; artist: string | null };

export type UploadQueryResult =
  | { ok: true; value: UploadQueryValue }
  | { ok: false; status: 400; code: "invalid_request" }
  | { ok: false; status: 422; code: "invalid_option" | "licence_not_confirmed" };

const KEYS = ["title", "artist", "licence"];
const bad = { ok: false, status: 400, code: "invalid_request" } as const;
const badOption = { ok: false, status: 422, code: "invalid_option" } as const;

/** Artist: absent or empty → null, else a valid artist string; undefined when the value is invalid. */
const artistOf = (v: string | null): string | null | undefined =>
  v === null || v === "" ? null : (text(v, MUSIC_LIMITS.artist) ?? undefined);

/** Content types of a member upload: MP3 only (an MP4 type is refused before the body is read). */
export const MEMBER_UPLOAD_CONTENT_TYPES = [
  "audio/mpeg",
  "audio/mp3",
  "application/octet-stream",
] as const;

/** Query shape: known keys, each once, `title` present (400). Values are not judged here. */
export function parseUploadQuery(
  params: URLSearchParams,
):
  | { ok: true; value: { title: string; artist: string | null; licence: string | null } }
  | { ok: false; status: 400; code: "invalid_request" } {
  const keys = [...params.keys()];
  if (keys.some((k) => !KEYS.includes(k)) || new Set(keys).size !== keys.length) return bad;
  const title = params.get("title");
  if (title === null) return bad;
  return {
    ok: true,
    value: { title, artist: params.get("artist"), licence: params.get("licence") },
  };
}

/**
 * Query shape of the lounge member upload: as `parseUploadQuery` plus the optional `requestId` (uuid) and
 * `expectedPrice` (integer 0..2000, upload + queue), each once (400).
 */
export function parseLoungeUploadQuery(params: URLSearchParams):
  | {
      ok: true;
      value: {
        title: string;
        artist: string | null;
        licence: string | null;
        requestId: string | null;
        expectedPrice: number | null;
      };
    }
  | { ok: false; status: 400; code: "invalid_request" } {
  const keys = [...params.keys()];
  if (
    keys.some((k) => ![...KEYS, "requestId", "expectedPrice"].includes(k)) ||
    new Set(keys).size !== keys.length
  )
    return bad;
  const title = params.get("title");
  if (title === null) return bad;
  const requestId = params.get("requestId");
  if (requestId !== null && !isCanonicalUuid(requestId)) return bad;
  const price = params.get("expectedPrice");
  if (
    price !== null &&
    !(/^(0|[1-9][0-9]{0,3})$/.test(price) && Number(price) <= EXPECTED_PRICE_MAX_UPLOAD)
  )
    return bad;
  return {
    ok: true,
    value: {
      title,
      artist: params.get("artist"),
      licence: params.get("licence"),
      requestId,
      expectedPrice: price === null ? null : Number(price),
    },
  };
}

/** Licence confirmation: only `confirmed` passes. */
export function uploadLicence(
  raw: string | null,
): { ok: true } | { ok: false; status: 422; code: "licence_not_confirmed" } {
  return raw === "confirmed"
    ? { ok: true }
    : { ok: false, status: 422, code: "licence_not_confirmed" };
}

/** Title (required) and artist (absent or empty is null) rules: 422 `invalid_option`. */
export function uploadFields(raw: {
  title: string;
  artist: string | null;
}): { ok: true; value: UploadQueryValue } | { ok: false; status: 422; code: "invalid_option" } {
  const title = text(raw.title, MUSIC_LIMITS.title);
  if (title === null) return badOption;
  const artist = artistOf(raw.artist);
  if (artist === undefined) return badOption;
  return { ok: true, value: { title, artist } };
}

/**
 * Query of `POST /api/music/tracks` (PRE-13): strict (known keys, each once). Value errors are 422 `invalid_option`;
 * the licence is checked last, only when the rest is valid.
 */
export function validateUploadQuery(params: URLSearchParams): UploadQueryResult {
  const p = parseUploadQuery(params);
  if (!p.ok) return p;
  const f = uploadFields(p.value);
  if (!f.ok) return f;
  const l = uploadLicence(p.value.licence);
  if (!l.ok) return l;
  return f;
}

export type TrackPatchValue = { title?: string; artist?: string | null };

export type TrackPatchResult =
  | { ok: true; value: TrackPatchValue }
  | { ok: false; status: 400; code: "invalid_request" }
  | { ok: false; status: 422; code: "invalid_option" };

const isPlainObject = (v: unknown): v is Record<string, unknown> =>
  typeof v === "object" && v !== null && !Array.isArray(v);

/** Body of `PATCH /api/music/tracks/[id]`: a non-empty partial of `title` and `artist` (null or "" clears the artist). */
export function validateTrackPatch(body: unknown): TrackPatchResult {
  if (!isPlainObject(body)) return bad;
  const keys = Object.keys(body);
  if (keys.length === 0 || keys.some((k) => k !== "title" && k !== "artist")) return bad;
  const value: TrackPatchValue = {};
  if ("title" in body) {
    const t = text(body.title, MUSIC_LIMITS.title);
    if (t === null) return badOption;
    value.title = t;
  }
  if ("artist" in body) {
    if (body.artist === null || body.artist === "") value.artist = null;
    else {
      const a = text(body.artist, MUSIC_LIMITS.artist);
      if (a === null) return badOption;
      value.artist = a;
    }
  }
  return { ok: true, value };
}

/** Body of `PUT /api/music/tracks/[id]/hidden`: exactly `{ hidden: boolean }`. */
export function validateHiddenBody(
  body: unknown,
): { ok: true; value: boolean } | { ok: false; status: 400; code: "invalid_request" } {
  if (!isPlainObject(body)) return bad;
  const keys = Object.keys(body);
  if (keys.length !== 1 || keys[0] !== "hidden" || typeof body.hidden !== "boolean") return bad;
  return { ok: true, value: body.hidden };
}

type BodyResult<T> = { ok: true; value: T } | { ok: false; status: 400; code: "invalid_request" };

/** Body of `POST /api/rooms/[id]/music/skip`: exactly `{ trackId }`, the track the Admin saw as current. */
export function validateSkipBody(body: unknown): BodyResult<{ trackId: string }> {
  if (!isPlainObject(body)) return bad;
  const keys = Object.keys(body);
  if (keys.length !== 1 || keys[0] !== "trackId" || !isCanonicalUuid(body.trackId)) return bad;
  return { ok: true, value: { trackId: body.trackId } };
}

/** Body of `POST /api/rooms/[id]/music/pick`: exactly `{ currentTrackId: uuid | null, trackId: uuid }`. */
export function validatePickBody(
  body: unknown,
): BodyResult<{ currentTrackId: string | null; trackId: string }> {
  if (!isPlainObject(body)) return bad;
  const keys = Object.keys(body);
  if (keys.length !== 2 || !("currentTrackId" in body) || !("trackId" in body)) return bad;
  const { currentTrackId, trackId } = body;
  if (!isCanonicalUuid(trackId)) return bad;
  if (currentTrackId !== null && !isCanonicalUuid(currentTrackId)) return bad;
  return { ok: true, value: { currentTrackId, trackId } };
}

/** Body of `POST /api/rooms/[id]/music/playlist`: exactly `{ trackId }`. */
export function validatePlaylistAddBody(body: unknown): BodyResult<{ trackId: string }> {
  return validateSkipBody(body);
}

/**
 * Body of `POST /api/rooms/[id]/music/queue`: `{ trackId, requestId?, expectedPrice? }` (PTS-12). `requestId` is the
 * browser request id (D168), `expectedPrice` the queue price the member saw.
 */
export function validateLoungeAddBody(
  body: unknown,
): BodyResult<{ trackId: string; requestId: string | null; expectedPrice: number | null }> {
  if (!isPlainObject(body)) return bad;
  const keys = Object.keys(body);
  if (keys.some((k) => k !== "trackId" && k !== "requestId" && k !== "expectedPrice")) return bad;
  const { trackId, requestId, expectedPrice } = body;
  if (!isCanonicalUuid(trackId)) return bad;
  if (requestId !== undefined && !isCanonicalUuid(requestId)) return bad;
  if (
    expectedPrice !== undefined &&
    !(
      Number.isInteger(expectedPrice) &&
      (expectedPrice as number) >= 0 &&
      (expectedPrice as number) <= EXPECTED_PRICE_MAX_ADD
    )
  )
    return bad;
  return {
    ok: true,
    value: {
      trackId,
      requestId: (requestId as string | undefined) ?? null,
      expectedPrice: (expectedPrice as number | undefined) ?? null,
    },
  };
}

/** Body of `POST /api/rooms/[id]/music/queue/[itemId]/skip`: `{ expectedPrice? }`, the skip price the member saw. */
export function validateLoungeSkipBody(
  body: unknown,
): BodyResult<{ expectedPrice: number | null }> {
  if (!isPlainObject(body)) return bad;
  if (Object.keys(body).some((k) => k !== "expectedPrice")) return bad;
  const { expectedPrice } = body;
  if (
    expectedPrice !== undefined &&
    !(
      Number.isInteger(expectedPrice) &&
      (expectedPrice as number) >= 0 &&
      (expectedPrice as number) <= EXPECTED_PRICE_MAX_SKIP
    )
  )
    return bad;
  return { ok: true, value: { expectedPrice: (expectedPrice as number | undefined) ?? null } };
}

/** Body of `PUT /api/rooms/[id]/music/playlist/order`: exactly `{ trackIds }`, 0-100 distinct canonical uuids. */
export function validatePlaylistOrderBody(body: unknown): BodyResult<{ trackIds: string[] }> {
  if (!isPlainObject(body)) return bad;
  const keys = Object.keys(body);
  if (keys.length !== 1 || keys[0] !== "trackIds") return bad;
  const ids = body.trackIds;
  if (!Array.isArray(ids) || ids.length > MUSIC_LIMITS.playlistMax) return bad;
  if (!ids.every(isCanonicalUuid) || new Set(ids).size !== ids.length) return bad;
  return { ok: true, value: { trackIds: ids as string[] } };
}
