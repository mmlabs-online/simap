import { validatePickBody } from "@/lib/validate/music";
import { controlRoute } from "../control";

export const dynamic = "force-dynamic";

export const POST = controlRoute((body) => {
  const v = validatePickBody(body);
  return v.ok ? { kind: "pick", ...v.value } : null;
}, true);
