import { validateSkipBody } from "@/lib/validate/music";
import { controlRoute } from "../control";

export const dynamic = "force-dynamic";

export const POST = controlRoute((body) => {
  const v = validateSkipBody(body);
  return v.ok ? { kind: "skip", trackId: v.value.trackId } : null;
}, true);
