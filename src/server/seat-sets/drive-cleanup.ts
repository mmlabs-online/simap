import "server-only";
import type { OrgDrive } from "@/server/drive/drive";

/** Best-effort delete of Drive files after the DB decided. Never throws; a failure leaves an orphan (logged, set id only). */
export async function discardSeatSetFiles(
  drive: () => OrgDrive | null,
  fileIds: readonly string[],
  setId: string,
): Promise<void> {
  for (const id of fileIds) {
    try {
      const d = drive();
      if (!d) throw new Error("drive is off");
      await d.deleteFile(id);
    } catch {
      console.error(JSON.stringify({ event: "seat_set_drive_orphan", setId }));
    }
  }
}
