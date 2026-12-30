"use client";

import { useEffect, useRef, useState, type RefObject } from "react";
import type { PositionWrite } from "@/lib/realtime/position-queue";
import type { RoomPositionDto } from "@/lib/realtime/positions";
import type { MoveHandle } from "@/lib/sprites/move-input";
import { chairTile, lostChair, type OwnChair } from "@/lib/xidach/chairs";
import { movementCopy } from "../copy/movement";

/**
 * The member's xì dách chair between the round and the map (GAM-16 *Sitting at the table*): the walk after an accepted
 * open or bet, **Back to my chair**, the arrival line of an open sheet and the message after standing up for a newer
 * player. Nothing here touches the round.
 */
export function useXidachChair(o: {
  map: RefObject<MoveHandle | null>;
  /** The shown room. */
  roomId: string | null;
  /** The member is checked in to the shown room. */
  steer: boolean;
  /** The table of the shown room. */
  table: { key: string; tileX: number; tileY: number } | null;
  /** The chair of the member's round, anywhere. */
  chair: OwnChair | null;
  sheetOpen: boolean;
}) {
  const here = (c: OwnChair) =>
    o.steer && c.roomId === o.roomId ? chairTile(o.table, c.index) : null;
  const tile = o.chair ? here(o.chair) : null;
  const [away, setAway] = useState(false);
  /** The write of the own chair got no answer or was refused: the character may sit where the server has nobody. */
  const [unsent, setUnsent] = useState(false);
  const [arrival, setArrival] = useState("");
  const key = tile && `${tile.x},${tile.y}`;
  useEffect(() => setUnsent(false), [key]);
  useEffect(() => {
    if (!o.sheetOpen) setArrival("");
  }, [o.sheetOpen]);
  const sheetOpen = useRef(o.sheetOpen);
  sheetOpen.current = o.sheetOpen;

  return {
    /** This tab's open or bet was accepted: walk. Nothing is kept for later; the button is there. */
    accepted(c: OwnChair) {
      const to = here(c);
      if (!to) return;
      setUnsent(false);
      o.map.current?.toChair(to);
    },
    refused(_code: string, w: PositionWrite) {
      if (tile && w.kind === "move" && w.sit && w.x === tile.x && w.y === tile.y) setUnsent(true);
    },
    written: () => setUnsent(false),
    /** Another entry of this member is about to be adopted: say why when a newer player has the chair. */
    adopted(i: {
      ack: PositionWrite | null;
      entry: PositionWrite;
      positions: readonly RoomPositionDto[];
      ownMemberId: string;
    }) {
      if (lostChair({ table: o.table, ...i })) o.map.current?.displaced();
    },
    /** For the map's `move` props. */
    move: {
      ownChair: tile,
      onChairAway: (next: boolean) => {
        setAway(next);
        // The panel leaves the map usable: coming back to the chair is said again (the same text would not be heard).
        if (next) setArrival("");
      },
      onChairArrival: () => {
        if (!sheetOpen.current) return false;
        setArrival(movementCopy.youAreAtTable);
        return true;
      },
    },
    showBack: tile !== null && (away || unsent),
    back: () => {
      if (tile) o.map.current?.toChair(tile);
    },
    arrival,
  };
}

export type XidachChair = ReturnType<typeof useXidachChair>;
