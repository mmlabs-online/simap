import type { Tier } from "@/lib/auth/tier";
import type { RoomDto } from "@/lib/rooms/types";

/** A disabled room is hidden from Users; Manager and Admin still see it (ROO-03, D96). */
export function canSeeRoom(tier: Tier, disabled: boolean): boolean {
  return !disabled || tier !== "user";
}

/** Rooms to offer in pickers and the check-in switcher: disabled rooms are left out, order kept. */
export function offeredRooms<T extends Pick<RoomDto, "disabled">>(rooms: readonly T[]): T[] {
  return rooms.filter((r) => !r.disabled);
}

/** True when the member has an assigned seat in the room with this code (PRE-03); false for a null code. */
export function hasSeatInRoom(
  seats: readonly { roomCode: string }[],
  roomCode: string | null,
): boolean {
  return roomCode !== null && seats.some((s) => s.roomCode === roomCode);
}

/** PRE-16, D216: the org's default lobby, the first open lobby by room code; null when there is none. */
export function defaultLobby<T extends { code: string; lobby?: boolean; disabled?: boolean }>(
  rooms: readonly T[],
): T | null {
  const open = rooms.filter((r) => r.lobby === true && r.disabled !== true);
  return open.sort((a, b) => a.code.localeCompare(b.code))[0] ?? null;
}
