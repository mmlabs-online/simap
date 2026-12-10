export type TrackDeleteDecision = "delete" | "repeat" | "not_found" | "not_allowed";

/**
 * PRE-13 Delete: who may delete which row. An Admin or the uploader deletes a live track and gets a harmless repeat
 * on a deleted one; anyone else gets 422 for a live track and 404 for a deleted one (reveals nothing). `null` is an
 * unknown or another org's track.
 */
export function trackDeleteDecision(
  row: { deleted: boolean; uploadedBy: string } | null,
  actor: { sub: string; isAdmin: boolean },
): TrackDeleteDecision {
  if (!row) return "not_found";
  if (actor.isAdmin || row.uploadedBy === actor.sub) return row.deleted ? "repeat" : "delete";
  return row.deleted ? "not_found" : "not_allowed";
}
