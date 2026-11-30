import type { MemberSyncMode } from "@/lib/members/types";
import { getPool } from "@/server/db/pool";
import {
  IdentityConfigError,
  loadIdentityConfig,
  loadOrgMembersCredential,
} from "@/server/identity/config";
import { getSyncState, runMemberSync } from "@/server/identity/sync";
import { apiError } from "@/server/http/respond";
import { withAuth } from "@/server/http/with-auth";

export const dynamic = "force-dynamic";

const log = (entry: Record<string, unknown>) => console.error(JSON.stringify(entry));
let configLogged = false;

/** The key and issuer, read at call time. `null` = sync off (unset); a malformed value logs once, without the value. */
function config(): { off: true } | { off: false; issuer: string; credential: string } | "invalid" {
  try {
    const credential = loadOrgMembersCredential(process.env);
    if (credential === null) return { off: true };
    return { off: false, issuer: loadIdentityConfig(process.env).issuer, credential };
  } catch (err) {
    if (!(err instanceof IdentityConfigError)) throw err;
    if (!configLogged) {
      configLogged = true;
      log({ event: "member_sync_config_invalid" });
    }
    return "invalid";
  }
}

const noStore = { "Cache-Control": "no-store" };

export const GET = withAuth(
  async (_req, ctx) => {
    const cfg = config();
    if (cfg === "invalid") return apiError(503, "unavailable");
    const pool = getPool();
    if (!pool) return apiError(503, "unavailable");
    return Response.json(await getSyncState(pool, ctx.scope, !cfg.off), { headers: noStore });
  },
  { tier: "manager" },
);

export const POST = withAuth(
  async (req, ctx) => {
    let body: unknown;
    try {
      body = await req.json();
    } catch {
      return apiError(400, "invalid_request");
    }
    const mode =
      typeof body === "object" &&
      body !== null &&
      !Array.isArray(body) &&
      Object.keys(body).join() === "mode"
        ? (body as { mode?: unknown }).mode
        : undefined;
    if (mode !== "auto" && mode !== "now") return apiError(400, "invalid_request");

    const cfg = config();
    if (cfg === "invalid") return apiError(503, "unavailable");
    if (cfg.off) return apiError(409, "sync_disabled");
    const pool = getPool();
    if (!pool) return apiError(503, "unavailable");

    const out = await runMemberSync(pool, ctx.scope, ctx.sub, mode as MemberSyncMode, {
      issuer: cfg.issuer,
      credential: cfg.credential,
      log,
    });
    if (out.ok) {
      log({ event: "member_sync", result: "ok", ran: out.value.ran });
      return Response.json(out.value, { headers: noStore });
    }
    log({ event: "member_sync", result: out.kind });
    switch (out.kind) {
      case "sync_in_progress":
      case "identity_org_unavailable":
        return apiError(409, out.kind);
      case "rate_limited": {
        const res = apiError(429, "rate_limited");
        res.headers.set("Retry-After", String(out.retryAfterS ?? 60));
        return res;
      }
      default:
        return apiError(502, "identity_unavailable");
    }
  },
  { tier: "manager" },
);
