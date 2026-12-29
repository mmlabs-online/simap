import type { PositionWrite } from "@/lib/realtime/position-queue";
import type { MoveHandle } from "@/lib/sprites/move-input";

type Battle = {
  moved: (w: PositionWrite, accepted?: boolean) => void;
  written: (w: PositionWrite) => void;
  refused: (w: PositionWrite) => void;
};

type Chair = {
  refused: (code: string, w: PositionWrite) => void;
  written: () => void;
};

/** Where the server's answers to the own position writes go: the map and the walk to the pet arena. */
export function positionAnswers(o: {
  map: () => MoveHandle | null;
  battle: () => Battle | null;
  chair?: () => Chair | null;
}) {
  return {
    // A superseded refusal is not the map's business: the member has done something newer.
    onRefused(code: string, w: PositionWrite, superseded: boolean) {
      if (!superseded && w.kind === "move") {
        if (w.ask) o.map()?.sceneRefused({ x: w.x, y: w.y }, w.ask === "any", code);
        else if (code === "spot_taken") o.map()?.spotTaken({ x: w.x, y: w.y });
        else if (code === "not_your_chair") o.map()?.chairRefused({ x: w.x, y: w.y });
      }
      if (!superseded) o.chair?.()?.refused(code, w);
      o.battle()?.refused(w);
    },
    onWritten: (w: PositionWrite) => {
      o.chair?.()?.written();
      o.battle()?.written(w);
    },
    onAccepted(at: PositionWrite) {
      if (at.kind !== "move") return;
      o.map()?.sceneAccepted({ x: at.x, y: at.y });
      o.battle()?.moved(at, true);
    },
  };
}
