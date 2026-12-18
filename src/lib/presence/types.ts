import type { CharacterLook } from "@/lib/sprites/character";
import type { PresenceStatus } from "./status";

export type PresenceSource = "self" | "provider";

export type MyPresenceDto = {
  roomId: string;
  roomCode: string;
  /** Null for a lobby check-in (PRE-16). */
  seatId: string | null;
  seatCode: string | null;
  checkedInAt: string;
  source: PresenceSource;
  /** PRE-10: the member's status while checked in; null = none. */
  status: PresenceStatus | null;
};

export type MyPresenceResponse = {
  workDate: string;
  presence: MyPresenceDto | null;
  recent: { roomId: string; roomCode: string; lastCheckedInAt: string }[];
};

export type RoomPresenceMember = {
  memberId: string;
  displayName: string;
  /** Null for a lobby check-in (PRE-16). */
  seatId: string | null;
  seatCode: string | null;
  checkedInAt: string;
  source: PresenceSource;
  status: PresenceStatus | null;
  /** Seatless (lobby) rows only: the look to draw the character with; absent in older answers (SIM-229.3). */
  character?: CharacterLook;
  /** The member has a profile photo (POR-05); the Online list shows it before the pixel head (D227). Absent in older answers. */
  hasPhoto?: boolean;
  photoVersion?: number;
  /** Seatless (lobby) rows only: the pet draw key (`pet.<key>`); absent = no pet or an older answer (SIM-248). */
  pet?: string;
};

/** A room presence member with a seat; a lobby member has none (PRE-16). */
export type SeatedMember = RoomPresenceMember & { seatId: string; seatCode: string };

export const isSeated = (m: RoomPresenceMember): m is SeatedMember => m.seatId !== null;

export type RoomPresenceResponse = {
  roomId: string;
  workDate: string;
  members: RoomPresenceMember[];
};
