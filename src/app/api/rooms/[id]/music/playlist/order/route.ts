import { validatePlaylistOrderBody } from "@/lib/validate/music";
import { playlistRoute } from "../edit";

export const dynamic = "force-dynamic";

export const PUT = playlistRoute({
  needsBody: true,
  parse(body) {
    const v = validatePlaylistOrderBody(body);
    return v.ok ? { kind: "reorder", trackIds: v.value.trackIds } : null;
  },
});
