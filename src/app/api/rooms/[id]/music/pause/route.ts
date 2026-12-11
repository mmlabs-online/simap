import { controlRoute } from "../control";

export const dynamic = "force-dynamic";

export const POST = controlRoute(() => ({ kind: "pause" }), false);
