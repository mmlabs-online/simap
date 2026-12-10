import "server-only";
import { createHash } from "node:crypto";

/**
 * The track id of a lounge upload that carries a browser request id (D168): a version-8 style uuid derived from
 * org, sub and request id, so a re-send maps to the same `music_tracks` row without a migration. Org and sub are part
 * of the hash, so one member's request id says nothing about another's.
 */
export function uploadTrackId(orgId: string, sub: string, requestId: string): string {
  const b = createHash("sha256")
    .update(`simap.music.upload:${orgId}:${sub}:${requestId}`)
    .digest()
    .subarray(0, 16);
  b[6] = (b[6]! & 0x0f) | 0x80;
  b[8] = (b[8]! & 0x3f) | 0x80;
  const h = b.toString("hex");
  return `${h.slice(0, 8)}-${h.slice(8, 12)}-${h.slice(12, 16)}-${h.slice(16, 20)}-${h.slice(20)}`;
}
