import { compareIds } from "./ids";

/** Read marking is throttled to one call per 3 s (PRE-08). */
export const MARK_READ_MIN_MS = 3000;

/** The member's own identity: unknown until `GET /api/me` answered. A super-admin has no read state and must never call `/read`. */
export type ChatAccess = "member" | "super_admin" | null;

export function shouldMarkRead(s: {
  chatOpen: boolean;
  visible: boolean;
  atBottom: boolean;
  access: ChatAccess;
  newestId: string | null;
  lastReadId: string | null;
  unread: number;
}): boolean {
  if (!s.chatOpen || !s.visible || !s.atBottom) return false;
  if (s.access !== "member") return false;
  if (s.newestId === null || s.unread <= 0) return false;
  return s.lastReadId === null || compareIds(s.newestId, s.lastReadId) > 0;
}

/** Milliseconds to wait before the next `/read` call; 0 = send now. */
export function markReadWait(lastSentAt: number | null, now: number): number {
  if (lastSentAt === null) return 0;
  return Math.max(0, MARK_READ_MIN_MS - (now - lastSentAt));
}
