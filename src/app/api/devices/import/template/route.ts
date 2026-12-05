import { DEVICE_IMPORT_FILENAME, deviceImportTemplate } from "@/lib/devices/import";
import { canCreate } from "@/lib/devices/rules";
import { apiError } from "@/server/http/respond";
import { withAuth } from "@/server/http/with-auth";

export const dynamic = "force-dynamic";

/** Admin only (DEV-13). Other tiers pass the wrapper and get a domain refusal (R7). */
export const GET = withAuth(
  async (_req, ctx) => {
    if (!canCreate(ctx.tier)) return apiError(422, "not_allowed");
    return new Response(deviceImportTemplate(), {
      headers: {
        "Content-Type": "text/csv; charset=utf-8",
        "Cache-Control": "no-store",
        "Content-Disposition": `attachment; filename="${DEVICE_IMPORT_FILENAME}"`,
        "X-Content-Type-Options": "nosniff",
      },
    });
  },
  { tier: "user" },
);
