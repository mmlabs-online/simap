import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import {
  TUG_OPPONENTS,
  TUG_RULES_VERSION,
  tugRules,
  type TugEventKind,
  type TugOpponentId,
} from "@/lib/tug/rules";
import { tugCue, tugSchedule } from "@/lib/tug/schedule";
import { REGISTRY } from "@/lib/sprites/registry";
import {
  TUG_MACHINE_KEY,
  TUG_POSES,
  TUG_SHEET_URL,
  TUG_SHEET_VERSION,
  tugMachineBusyKey,
  tugPose,
  tugPoseRect,
} from "@/lib/sprites/tug";

const IDS = TUG_OPPONENTS.map((o) => o.id);

describe("tug poses", () => {
  it("every cue of every opponent has a frame, with and without reduced motion", () => {
    for (const id of IDS) {
      for (let seed = 0; seed < 50; seed++) {
        const schedule = tugSchedule(TUG_RULES_VERSION, id, seed);
        for (let tick = 0; tick < 300; tick++) {
          const cue = tugCue(schedule, tick);
          for (const reduced of [false, true]) {
            const pose = tugPose(id, cue, tick, reduced);
            expect(tugPoseRect(id, pose), `${id} ${pose}`).not.toBeNull();
            if (cue?.stage === "warn") expect(pose).toBe(`warn.${cue.kind}`);
          }
        }
      }
    }
  });

  it("every act kind of the rules has its warning pose, and a nap act its nap pose", () => {
    const rules = tugRules(TUG_RULES_VERSION)!;
    for (const id of IDS) {
      const tuning = rules.opponents[id];
      const kinds: TugEventKind[] =
        "steps" in tuning ? ["heavier"] : tuning.acts.map((a) => a.kind);
      for (const kind of kinds) {
        expect(TUG_POSES[id], id).toContain(`warn.${kind}`);
        if (kind === "nap") expect(TUG_POSES[id], id).toContain("nap");
      }
    }
  });

  it("no cue changes every 10 ticks, an act every 4; a warning and a nap are still", () => {
    const run = (id: TugOpponentId, cue: Parameters<typeof tugPose>[1], reduced = false) =>
      Array.from({ length: 21 }, (_, tick) => tugPose(id, cue, tick, reduced));
    const calm = run("cat", null);
    expect([calm[0], calm[9], calm[10], calm[19], calm[20]]).toEqual([
      "pull.0",
      "pull.0",
      "pull.1",
      "pull.1",
      "pull.0",
    ]);
    const act = run("buffalo", { kind: "yank", stage: "act", ticksLeft: 5 });
    expect([act[0], act[3], act[4], act[7], act[8]]).toEqual([
      "pull.0",
      "pull.0",
      "pull.1",
      "pull.1",
      "pull.0",
    ]);
    expect(new Set(run("monkey", { kind: "burst", stage: "warn", ticksLeft: 5 }))).toEqual(
      new Set(["warn.burst"]),
    );
    expect(new Set(run("dragon", { kind: "nap", stage: "act", ticksLeft: 5 }))).toEqual(
      new Set(["nap"]),
    );
    expect(new Set(run("cat", null, true))).toEqual(new Set(["pull.0"]));
    expect(new Set(run("elephant", { kind: "heavier", stage: "act", ticksLeft: 5 }, true))).toEqual(
      new Set(["pull.0"]),
    );
  });

  it("a kind the opponent has no frame for gives pull.0", () => {
    for (const stage of ["warn", "act"] as const) {
      for (let tick = 0; tick < 20; tick++) {
        expect(tugPose("cat", { kind: "yank", stage, ticksLeft: 1 }, tick)).toBe("pull.0");
        expect(tugPose("buffalo", { kind: "nap", stage, ticksLeft: 1 }, tick)).toBe("pull.0");
      }
    }
  });
});

describe("tug sheet and machine keys", () => {
  it("the rectangles are inside 512 x 320 and do not overlap; an unknown pose is null", () => {
    const seen = new Set<string>();
    for (const id of IDS) {
      for (const pose of TUG_POSES[id]) {
        const r = tugPoseRect(id, pose)!;
        expect(r.x % 64 === 0 && r.y % 64 === 0 && r.x + r.w <= 512 && r.y + r.h <= 320).toBe(true);
        seen.add(`${r.x},${r.y}`);
      }
      expect(tugPoseRect(id, "warn.sneeze")).toBeNull();
    }
    expect(seen.size).toBe(29);
    expect(Object.keys(TUG_POSES)).toEqual(IDS);
  });

  it("the sheet version is the hash of the committed sheet", () => {
    const sha = createHash("sha256").update(readFileSync("public/sprites/tug.png")).digest("hex");
    expect(TUG_SHEET_VERSION).toBe(sha.slice(0, 12));
    expect(TUG_SHEET_URL).toBe(`/sprites/tug.png?v=${TUG_SHEET_VERSION}`);
  });

  it("every busy key is a variant of the machine in the registry", () => {
    for (const id of IDS) {
      expect(REGISTRY[tugMachineBusyKey(id)]?.variantOf, id).toBe(TUG_MACHINE_KEY);
    }
  });
});
