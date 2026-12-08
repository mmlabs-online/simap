import { playlistRoute } from "../edit";

export const dynamic = "force-dynamic";

export const DELETE = playlistRoute({
  needsBody: false,
  trackParam: true,
  parse: (_body, trackId) => (trackId ? { kind: "remove", trackId } : null),
});
