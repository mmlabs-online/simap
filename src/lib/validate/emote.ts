import { isEmote, type Emote } from "@/lib/realtime/emotes";

export type EmoteSendParse =
  | { ok: true; value: Emote }
  | { ok: false; code: "invalid_request" | "invalid_emote" };

/** Shape of POST /api/rooms/[id]/emote (PRE-11): exactly `{ emote }`, one of the palette. No member id (no aiming). */
export function parseEmoteSend(json: unknown): EmoteSendParse {
  if (typeof json !== "object" || json === null || Array.isArray(json)) {
    return { ok: false, code: "invalid_request" };
  }
  const o = json as Record<string, unknown>;
  if (Object.keys(o).some((k) => k !== "emote")) return { ok: false, code: "invalid_request" };
  return isEmote(o.emote) ? { ok: true, value: o.emote } : { ok: false, code: "invalid_emote" };
}
