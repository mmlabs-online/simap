import type { RoomBattleState } from "@/lib/pet-battle/view";
import type { PositionWrite } from "@/lib/realtime/position-queue";

/** What the walk to the arena says; `gone`: the challenge ended on the way. */
export type ApproachNotice = "walking" | "gone" | "no_spot" | "failed";

/** What the page shows now, as far as a walk to the arena depends on it. */
export type ApproachWorld = {
  roomId: string | null;
  /** Checked in to the shown room. */
  here: boolean;
  seatId: string | null;
  /** The version of the shown room's map; null while it is not loaded. */
  layoutKey: number | null;
  /** The shown map has an arena. */
  arena: boolean;
  /** The own character's drawn tile. */
  tile: { roomId: string | null; x: number; y: number } | null;
  /** The room read of the shown room; null while unknown. */
  room: RoomBattleState | null;
  /** The number of the read `room` comes from; null while unknown. */
  readNo: number | null;
  /** The member has a waiting challenge or a running match. */
  ownLive: boolean;
  /** A pet battle sheet is open. */
  sheetOpen: boolean;
};

type Tile = { x: number; y: number };
type Intent = { roomId: string; matchId: string; tile: Tile };
/** `freshNo`: the first room read sent after the arrival; null on the way. */
type Walk = Intent & { freshNo: number | null };

const isAt = (w: PositionWrite, t: Tile) =>
  w.kind === "move" && !w.sit && w.x === t.x && w.y === t.y;

const sameWrite = (a: PositionWrite, b: PositionWrite) =>
  a.kind === "move" && b.kind === "move"
    ? a.x === b.x && a.y === b.y && a.sit === b.sit
    : a.kind === b.kind;

/**
 * **Accept** from across the room (GAM-09, D245), without React. After a press the character walks. Once it is drawn on
 * the tile and the server has accepted that position, one room read is asked for, and the accept sheet opens when a
 * read sent after that moment still shows the challenge. Another destination, or a change of room, seat or sheet, drops
 * it; the end of the challenge or a failed write drops it with a message. No timers, and nothing is staked here.
 */
export function createApproach(o: {
  send: (w: PositionWrite) => void;
  onOpen: (roomId: string, matchId: string) => void;
  /** Reads the room again; returns the number of the first read sent from now on. */
  refresh: () => number;
  onChange: (notice: ApproachNotice | null) => void;
}) {
  let world: ApproachWorld | null = null;
  let intent: Walk | null = null;
  /** The last destination of the own character, and what the server said about it. */
  let last: { write: PositionWrite; state: "sent" | "accepted" | "failed" } | null = null;
  let notice: ApproachNotice | null = null;

  const say = (next: ApproachNotice | null) => {
    if (next === notice) return;
    notice = next;
    o.onChange(next);
  };
  const end = (next: ApproachNotice | null) => {
    intent = null;
    say(next);
  };

  const check = () => {
    if (!intent || !world) return;
    if (world.sheetOpen || world.ownLive) return end(null);
    const { room, tile } = world;
    if (room) {
      const b = room.battle;
      if (!room.arena || !room.enabled || !b || b.id !== intent.matchId) return end("gone");
      // Accepted by this member elsewhere: their own battle, not a challenge that is gone.
      if (b.status !== "open") return end(b.you === "spectator" ? "gone" : null);
    }
    if (last?.state !== "accepted" || !isAt(last.write, intent.tile)) return;
    if (tile?.roomId !== intent.roomId || tile.x !== intent.tile.x || tile.y !== intent.tile.y) {
      return;
    }
    // A read sent before the arrival can miss a cancel, and without the signal stream the page hears of none.
    if (intent.freshNo === null) {
      intent.freshNo = o.refresh();
      return;
    }
    if (!room || world.readNo === null || world.readNo < intent.freshNo) return;
    const { roomId, matchId } = intent;
    end(null);
    o.onOpen(roomId, matchId);
  };

  return {
    update(next: ApproachWorld) {
      const prev = world;
      world = next;
      if (!prev) return;
      if (prev.roomId !== next.roomId || prev.seatId !== next.seatId || prev.here !== next.here) {
        last = null;
        end(null);
      } else if (
        prev.layoutKey !== null &&
        next.layoutKey !== null &&
        prev.layoutKey !== next.layoutKey
      ) {
        // The server drops a position of another map version.
        last = null;
        if (intent) end(next.arena ? "failed" : "gone");
      } else {
        // A reload of the map passes through null: keep the version it had.
        if (next.layoutKey === null) world = { ...next, layoutKey: prev.layoutKey };
        if (next.sheetOpen) say(null);
      }
      check();
    },
    /** The character walks to the arena for this challenge. Call it after the walk has started. */
    start(next: Intent) {
      intent = { ...next, freshNo: null };
      // The walk writes its destination when it starts; with none written (already heading there) or a failed one, send.
      if (!last || !isAt(last.write, next.tile) || last.state === "failed") {
        const write: PositionWrite = { kind: "move", ...next.tile, sit: false };
        last = { write, state: "sent" };
        o.send(write);
      }
      say("walking");
      check();
    },
    /** A destination of the own character: a walk of this tab, or an accepted one of another tab. */
    moved(write: PositionWrite, accepted = false) {
      last = { write, state: accepted ? "accepted" : "sent" };
      if (!intent) say(null);
      else if (!isAt(write, intent.tile)) end(null);
      else check();
    },
    written(write: PositionWrite) {
      if (!last || !sameWrite(last.write, write)) return;
      last = { write, state: "accepted" };
      check();
    },
    refused(write: PositionWrite) {
      if (!last || !sameWrite(last.write, write)) return;
      last = { write, state: "failed" };
      if (intent) end("failed");
    },
    fail(reason: "no_spot" | "failed") {
      end(reason);
    },
    /** The page is hidden. */
    drop() {
      if (intent) end(null);
    },
    active: () => intent !== null,
    /** The last destination did not reach the server. */
    failed: () => last?.state === "failed",
  };
}
