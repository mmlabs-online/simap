import { ROOM_IMPORT_FILENAME, canImportRooms, roomImportTemplate } from "@/lib/rooms/import";
import { apiError } from "@/server/http/respond";
import { withAuth } from "@/server/http/with-auth";

export const dynamic = "force-dynamic";

/** Admin only (ROO-04). Other tiers pass the wrapper and get a domain refusal (R7). */
export const GET = withAuth(
  async (_req, ctx) => {
    if (!canImportRooms(ctx.tier)) return apiError(422, "not_allowed");
    return new Response(roomImportTemplate(), {
      headers: {
        "Content-Type": "text/csv; charset=utf-8",
        "Cache-Control": "no-store",
        "Content-Disposition": `attachment; filename="${ROOM_IMPORT_FILENAME}"`,
        "X-Content-Type-Options": "nosniff",
      },
    });
  },
  { tier: "user" },
);
