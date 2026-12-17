/** Identifies one check-in; a stored position only stays valid while its stamp matches the active check-in (PRE-16). */
export type PresenceStamp = {
  id: string;
  roomId: string;
  seatId: string | null;
  checkedInAt: string;
};

export function samePresence(a: PresenceStamp, b: PresenceStamp): boolean {
  return (
    a.id === b.id &&
    a.roomId === b.roomId &&
    a.seatId === b.seatId &&
    a.checkedInAt === b.checkedInAt
  );
}
