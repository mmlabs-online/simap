import { withAuth } from "@/server/http/with-auth";
import { getPushConfig } from "@/server/push/config";

export const dynamic = "force-dynamic";

const NO_STORE = { "Cache-Control": "no-store" };

export const GET = withAuth(
  async () => {
    const cfg = getPushConfig();
    const body =
      cfg.mode === "on"
        ? { enabled: true, publicKey: cfg.publicKey }
        : { enabled: false, publicKey: null };
    return Response.json(body, { headers: NO_STORE });
  },
  { tier: "user" },
);
