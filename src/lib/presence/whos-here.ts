import type { SeatView } from "@/lib/sprites/layout";
import { characterOfView } from "@/lib/character-look/resolve";
import type { CharacterLook } from "@/lib/sprites/character";
import type { PresenceStatus } from "./status";
import type { PresenceSource, RoomPresenceMember } from "./types";

export type WhosHereRow = {
  memberId: string;
  name: string;
  /** True when the member has no display name (the view shows the "unnamed" text). */
  unnamed: boolean;
  /** Null for a lobby member (PRE-16): the view shows "Lobby" in its place. */
  seatCode: string | null;
  /** The member is checked in to a lobby (no seat). */
  lobby: boolean;
  checkedInAt: string;
  time: string;
  source: PresenceSource;
  status: PresenceStatus | null;
  character: CharacterLook;
  /** Profile photo state (D227); the view shows the photo before the pixel head. */
  hasPhoto: boolean;
  photoVersion: number;
  /** The seat (or, in a lobby, the character) is drawn on the map, so selecting the row can focus it. */
  focusable: boolean;
};

const TIME = new Intl.DateTimeFormat("en-GB", {
  timeZone: "Asia/Ho_Chi_Minh",
  hour: "2-digit",
  minute: "2-digit",
  hourCycle: "h23",
});

/** The check-in time as HH:mm in UTC+7 (D35); an unparseable value is returned as is. */
export function checkinTime(iso: string): string {
  const t = Date.parse(iso);
  return Number.isNaN(t) ? iso : TIME.format(new Date(t));
}

/** One row per checked-in member, in API order (every member the API returns, PRE-06). */
export function whosHereRows({
  members,
  seatViews,
  placedCodes,
  lobbyShown,
}: {
  members: readonly RoomPresenceMember[];
  seatViews: Readonly<Record<string, SeatView>>;
  placedCodes: ReadonlySet<string>;
  /** The lobby map is shown, so a lobby row can focus its character (PRE-16). */
  lobbyShown: boolean;
}): WhosHereRow[] {
  return members.map((m) => {
    const view = m.seatId === null ? undefined : seatViews[m.seatId];
    return {
      memberId: m.memberId,
      name: m.displayName,
      unnamed: m.displayName.trim() === "",
      seatCode: m.seatCode,
      lobby: m.seatId === null,
      checkedInAt: m.checkedInAt,
      time: checkinTime(m.checkedInAt),
      source: m.source,
      status: m.status,
      character: characterOfView(
        view && view.avatarSeed === m.memberId ? view : { look: null },
        m.memberId,
      ),
      hasPhoto: m.hasPhoto ?? false,
      photoVersion: m.photoVersion ?? 0,
      focusable: m.seatCode === null ? lobbyShown : placedCodes.has(m.seatCode),
    };
  });
}

/**
 * The Online tab's count: every member checked in to the shown room, lobby (seatless) members included (PRE-16), so it
 * matches the list. Undefined while the room's presence is unknown.
 */
export function presentCount(members: readonly RoomPresenceMember[] | null): number | undefined {
  return members === null ? undefined : members.length;
}
