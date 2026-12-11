import { validatePlaylistAddBody } from "@/lib/validate/music";
import { playlistRoute } from "./edit";

export const dynamic = "force-dynamic";

export const POST = playlistRoute({
  needsBody: true,
  parse(body) {
    const v = validatePlaylistAddBody(body);
    return v.ok ? { kind: "add", trackId: v.value.trackId } : null;
  },
});
