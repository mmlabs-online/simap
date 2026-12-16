import "server-only";

export const KIOSK_UNIQUE_INDEX = "layout_fixtures_org_kiosk_lottery_key";

/** DB backstop: a second placed SiLoteri kiosk in the org (LAY-07, OQ-270). */
export function kioskConflict(err: unknown): boolean {
  const e = err as { code?: unknown; constraint?: unknown } | null;
  return e?.code === "23505" && e.constraint === KIOSK_UNIQUE_INDEX;
}
