import type { PositionWrite } from "@/lib/realtime/position-queue";
import type { MoveHandle } from "@/lib/sprites/move-input";

type Battle = {
  moved: (w: PositionWrite, accepted?: boolean) => void;
  written: (w: PositionWrite) => void;
  refused: (w: PositionWrite) => void;
};

/** Where the server's answers to the own position writes go: the map and the walk to the pet arena. */
export function positionAnswers(o: { map: () => MoveHandle | null; battle: () => Battle | null }) {
  return {
    // A superseded refusal is not the map's business: the member has done something newer.
    onRefused(code: string, w: PositionWrite, superseded: boolean) {
      if (!superseded && w.kind === "move") {
        if (w.ask) o.map()?.sceneRefused({ x: w.x, y: w.y }, w.ask === "any", code);
        else if (code === "spot_taken") o.map()?.spotTaken({ x: w.x, y: w.y });
      }
      o.battle()?.refused(w);
    },
    onWritten: (w: PositionWrite) => o.battle()?.written(w),
    onAccepted(at: PositionWrite) {
      if (at.kind !== "move") return;
      o.map()?.sceneAccepted({ x: at.x, y: at.y });
      o.battle()?.moved(at, true);
    },
  };
}
