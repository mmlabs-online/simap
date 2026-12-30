/**
 * The ask flow as a whole (SIM-298): the real write queue, own-character store, scene controller and answer routing,
 * wired as the page wires them, against a fake server. Every order of member actions and server answers must end with
 * the map and the server agreeing, and a newer action of the member must win.
 */
import { describe, expect, it } from "vitest";
import { ownForeign } from "@/lib/realtime/own-entry";
import type { PositionWrite } from "@/lib/realtime/position-queue";
import type { RoomPositionsResponse } from "@/lib/realtime/positions";
import { registrySpecs } from "@/lib/sprites/item-spec";
import type { RoomLayout } from "@/lib/sprites/layout";
import type { MoveHandle } from "@/lib/sprites/move-input";
import { walkGrid, type Tile } from "@/lib/sprites/walk-path";
import { createOwnMove } from "../roomlayout/ownMove";
import { createSceneMove } from "../roomlayout/sceneMove";
import { positionAnswers } from "./position-answers";
import type { PositionsApi, PositionsResult } from "./positions-api";
import { createPositionsSync } from "./usePositions";

// A lobby with the Tết corner: its places are (3,4), (4,4) and (5,4).
const layout: RoomLayout = {
  w: 10,
  h: 8,
  floors: [],
  seats: [],
  fixtures: [{ id: "t", sprite: "scene.tet", x: 3, y: 3, rotation: 0 }],
};
const grid = walkGrid(layout, registrySpecs);
const SCENE = "3,3";
// The same lobby with a tug-of-war machine (GAM-21) on (7,6) and (8,6).
const withMachine = walkGrid(
  {
    ...layout,
    fixtures: [...layout.fixtures, { id: "m", sprite: "machine.tug", x: 7, y: 6, rotation: 0 }],
  },
  registrySpecs,
);

/** `lost`: the server applied the write but the answer never arrived. */
const ANSWERS = ["ok", "refused", "429", "failed", "lost"] as const;
type Answer = (typeof ANSWERS)[number];
/** `home`: check-out and check-in again, or another seat. */
const ACTIONS = ["ask", "askRight", "walk", "seat", "step", "home", "answer"] as const;
type Action = (typeof ACTIONS)[number];

type Dest = { x: number; y: number; sit: boolean } | null;
type Sent = { w: PositionWrite; resolve: (r: PositionsResult<unknown>) => void };

const tick = async () => {
  for (let i = 0; i < 4; i++) await null;
};

function world(answers: readonly Answer[], on = grid) {
  let now = 0;
  let entry: Dest = null;
  const pending: Sent[] = [];
  const log: { w: PositionWrite; answer: Answer }[] = [];
  const cues: Tile[] = [];
  const said: string[] = [];
  const snapshot = (): RoomPositionsResponse => ({
    roomId: "r1",
    workDate: "2026-12-29",
    layoutVersion: 1,
    positions: entry ? [{ memberId: "me", ...entry }] : [],
  });
  const api = {
    read: () => Promise.resolve({ ok: true as const, value: snapshot() }),
    write: (_room: string, w: PositionWrite) =>
      new Promise<PositionsResult<unknown>>((resolve) => pending.push({ w, resolve })),
  } as unknown as PositionsApi;

  // The write queue's 429 timer runs on this clock.
  const timers: (() => void)[] = [];
  const realSet = globalThis.setTimeout;
  const holdTimer = (f: () => void) => {
    timers.push(f);
    return 0 as unknown as ReturnType<typeof setTimeout>;
  };

  let handle: MoveHandle | null = null;
  const sync = createPositionsSync({
    api,
    now: () => now,
    isVisible: () => true,
    onSnapshot: (s, meta) => {
      if (!s || !meta) return;
      const w = ownForeign({
        entry: s.positions[0] ?? null,
        ack: meta.ack,
        stable: meta.stable,
      });
      if (!w) return;
      store.adoptRemote(w);
      sync.adopt(w);
    },
    ...positionAnswers({ map: () => handle, battle: () => null }),
  });
  const store = createOwnMove({
    now: () => now,
    onAway: () => {},
    onDestination: (w) => sync.write(w),
    onStay: (w) => sync.stay(w),
  });
  store.sync({
    roomId: "r1",
    ownSeatId: null,
    ownMemberId: "me",
    lobbyWho: { seed: "me", look: null },
    views: {},
    presence: {},
    grid: on,
    reduced: true,
    transition: false,
    codes: {},
  });
  const scene = createSceneMove({
    read: () => ({
      grid: on,
      canMove: true,
      ownSeatId: null,
      onAsk: (t, any) => sync.write({ kind: "move", ...t, sit: true, ask: any ? "any" : "spot" }),
      onStay: sync.stay,
      textOf: () => ({ full: "full", checkIn: "check in" }),
    }),
    store,
    now: () => now,
    cue: (t) => cues.push(t),
    say: (_scene, t) => said.push(t),
  });
  handle = {
    intent: store.intent,
    toChair: store.toChair,
    chairRefused: scene.chairRefused,
    displaced: () => {},
    goNear: () => ({ ok: false, reason: "not_ready" }),
    spotTaken: scene.spotTaken,
    sceneAccepted: scene.sceneAccepted,
    sceneRefused: scene.sceneRefused,
  };
  sync.open("r1");

  const dest = (): Dest => {
    const r = store.get().motion!.rest;
    return r.kind === "seat" ? null : { ...r.tile, sit: r.kind === "sit" };
  };
  /** The server answers the oldest write; a held write is released by its timer. */
  const answer = async () => {
    if (pending.length === 0 && timers.length > 0) {
      now += 1000;
      timers.shift()!();
      await tick();
    }
    const p = pending.shift();
    if (!p) return false;
    let a: Answer = answers[log.length] ?? "ok";
    const { w } = p;
    // The server never refuses a floor tile or a reset as taken.
    if (a === "refused" && !(w.kind === "move" && w.sit)) a = "ok";
    log.push({ w, answer: a });
    const apply = () => {
      entry = w.kind === "reset" ? null : { x: w.x, y: w.y, sit: w.sit };
      return { ok: true as const, value: w.kind === "reset" ? null : { x: w.x, y: w.y } };
    };
    globalThis.setTimeout = holdTimer as unknown as typeof setTimeout;
    try {
      p.resolve(
        a === "ok"
          ? apply()
          : a === "refused"
            ? { ok: false, code: "spot_taken" }
            : a === "429"
              ? { ok: false, code: "too_many_moves", retryAfterS: 1 }
              : (a === "lost" && apply(), { ok: false, code: "unavailable" }),
      );
      await tick();
    } finally {
      globalThis.setTimeout = realSet;
    }
    return true;
  };

  let walks = 0;
  const act = async (a: Action) => {
    if (a === "ask") scene.activate(SCENE, null);
    else if (a === "askRight") scene.activate(SCENE, { x: 5, y: 4 });
    else if (a === "walk") store.intent({ kind: "goto", tile: { x: walks++ % 2, y: 7 } });
    else if (a === "seat") store.intent({ kind: "seat" });
    else if (a === "step") {
      store.intent({ kind: "step", dir: "w" });
      store.release();
    } else if (a === "home") {
      entry = null;
      store.adoptRemote({ kind: "reset" });
      sync.interrupt();
      // The page re-reads the positions when the presence changes.
      sync.refresh();
    } else await answer();
    await tick();
  };
  const drain = async () => {
    for (let i = 0; i < 40; i++) if (!(await answer())) return;
    throw new Error("the writes never end");
  };
  return { act, answer, drain, dest, server: () => entry, log, pending, store, scene, cues, said };
}

const same = (a: Dest, b: Dest) => JSON.stringify(a) === JSON.stringify(b);

/**
 * One order of actions. Returns what is wrong with its end, or null. When a walk failed (or its answer was lost) and
 * the server still holds nothing, or a place the map has shown, that is the older, unchanged behaviour of every walk
 * (GAME-035) and is not judged. A place the map never showed is always judged.
 */
async function run(actions: readonly Action[], answers: readonly Answer[]): Promise<string | null> {
  const w = world(answers);
  await tick();
  let wanted: { dest: Dest } | null = null;
  const shown: Dest[] = [null];
  for (const a of actions) {
    const before = w.dest();
    await w.act(a);
    shown.push(w.dest());
    if (a === "walk" || a === "seat" || a === "step") {
      if (a !== "step" || !same(before, w.dest())) wanted = { dest: w.dest() };
    } else if (a === "home") wanted = { dest: null };
    else if (a !== "answer") wanted = null;
  }
  for (let i = 0; i < 40 && (await w.answer()); i++) shown.push(w.dest());
  if (w.pending.length > 0) return "the writes never end";
  const map = w.dest();
  const server = w.server();
  const isAskWrite = (p: PositionWrite) => p.kind === "move" && p.ask !== undefined;
  const failed = (l: { answer: Answer }) => l.answer === "failed" || l.answer === "lost";
  const walkFailed = w.log.some((l) => failed(l) && !isAskWrite(l.w));
  const older = walkFailed && shown.some((d) => same(d, server));
  if (!same(map, server) && !older) {
    return `map ${JSON.stringify(map)} server ${JSON.stringify(server)}`;
  }
  // A step onto a place that turns out to be held is taken back by the refusal: not the member's last word.
  const refusedStep = w.log.some((l) => l.answer === "refused" && !isAskWrite(l.w));
  if (wanted && !refusedStep && !walkFailed && !same(map, wanted.dest)) {
    return `map ${JSON.stringify(map)}, the member last chose ${JSON.stringify(wanted.dest)}`;
  }
  return null;
}

function* product<T>(values: readonly T[], length: number): Generator<T[]> {
  if (length === 0) return void (yield []);
  for (const v of values) for (const rest of product(values, length - 1)) yield [v, ...rest];
}

async function check(
  first: Answer,
  moves: Iterable<Action[]>,
  answers: Iterable<Answer[]>,
  start: readonly Action[],
) {
  const rest = [...answers];
  const wrong: string[] = [];
  for (const m of moves) {
    for (const a of rest) {
      const all = [first, ...a];
      const bad = await run([...start, ...m], all);
      if (bad) wrong.push(`${[...start, ...m].join(",")} [${all.join(",")}]: ${bad}`);
    }
  }
  expect(wrong.slice(0, 8), `${wrong.length} orders are wrong`).toEqual([]);
}

const TIMEOUT = 60_000;

describe("every order of actions and answers (SIM-298)", () => {
  it.each(ANSWERS)(
    "an ask, two more actions; first answer %s",
    async (first) => {
      await check(first, product(ACTIONS, 2), product(ANSWERS, 2), ["ask"]);
    },
    TIMEOUT,
  );

  it.each(ANSWERS)(
    "a walk, an ask, two more actions; first answer %s",
    async (first) => {
      await check(first, product(ACTIONS, 2), product(ANSWERS, 2), ["walk", "ask"]);
    },
    TIMEOUT,
  );

  it.each(ANSWERS)(
    "an ask, three more actions; first answer %s",
    async (first) => {
      await check(first, product(ACTIONS, 3), product(ANSWERS, 1), ["ask"]);
    },
    TIMEOUT,
  );

  it.each(ANSWERS)(
    "an ask, a walk, a second ask, one more action; first answer %s",
    async (first) => {
      await check(first, product(ACTIONS, 1), product(ANSWERS, 3), ["ask", "walk", "ask"]);
    },
    TIMEOUT,
  );

  it("an arrow step onto a place held after all steps back and asks for the next one", async () => {
    // The walk to (6,4) is accepted, the step onto the place (5,4) refused.
    const w = world(["ok", "refused"]);
    w.store.intent({ kind: "goto", tile: { x: 6, y: 4 } });
    await w.answer();
    w.store.intent({ kind: "step", dir: "w" });
    await w.answer();
    // Beside the refused place, and nowhere near the next one until the server answers.
    expect(w.dest()).toEqual({ x: 5, y: 5, sit: false });
    await w.drain();
    expect(w.log.slice(2).map((l) => l.w)).toEqual([
      { kind: "move", x: 5, y: 5, sit: false },
      { kind: "move", x: 4, y: 4, sit: true, ask: "any" },
    ]);
    expect(w.dest()).toEqual({ x: 4, y: 4, sit: true });
    expect(w.server()).toEqual(w.dest());
  });
});

// Walking to a machine is an ordinary walk of the member, so it is a newer action for a scene ask.
describe("walking to the tug-of-war machine while a scene place is asked for (SIM-295, SIM-298)", () => {
  const atMachine = { kind: "goto", tile: { x: 7, y: 7 } } as const;
  const there = { x: 7, y: 7, sit: false };
  const asks = (w: ReturnType<typeof world>) =>
    w.log.filter((l) => l.w.kind === "move" && l.w.ask !== undefined);

  it("drops an ask still waiting to be sent", async () => {
    const w = world([], withMachine);
    await tick();
    w.store.intent({ kind: "goto", tile: { x: 0, y: 7 } });
    w.scene.activate(SCENE, null);
    expect(w.store.intent(atMachine).ok).toBe(true);
    await w.drain();
    expect(asks(w)).toEqual([]);
    expect(w.dest()).toEqual(there);
    expect(w.server()).toEqual(there);
  });

  it.each(ANSWERS)("is not pulled away by the answer (%s) of an ask already sent", async (a) => {
    const w = world([a], withMachine);
    await tick();
    w.scene.activate(SCENE, null);
    w.store.intent(atMachine);
    await w.drain();
    expect(w.dest()).toEqual(there);
    expect(w.server()).toEqual(there);
    expect(w.said).toEqual([]);
    expect(w.cues).toEqual([]);
  });

  it("a click on the tile already stood on at the machine drops a waiting ask too", async () => {
    const w = world([], withMachine);
    await tick();
    w.store.intent(atMachine);
    w.scene.activate(SCENE, null);
    w.store.intent(atMachine);
    await w.drain();
    expect(asks(w)).toEqual([]);
    expect(w.dest()).toEqual(there);
    expect(w.server()).toEqual(there);
  });
});

describe("two scenes (SIM-308)", () => {
  // A: places on (0..2,4). B: places on (6..8,4).
  const A = "0,3";
  const B = "6,3";
  const two = walkGrid(
    {
      ...layout,
      fixtures: [
        { id: "a", sprite: "scene.tet", x: 0, y: 3, rotation: 0 },
        { id: "b", sprite: "scene.tet", x: 6, y: 3, rotation: 0 },
      ],
    },
    registrySpecs,
  );
  const inA = (d: Dest) => d !== null && d.sit && d.y === 4 && d.x <= 2;
  async function onA(answers: readonly Answer[]) {
    const w = world(["ok", ...answers], two);
    await tick();
    w.scene.activate(A, null);
    await w.drain();
    expect(inA(w.dest())).toBe(true);
    return w;
  }

  it.each(ANSWERS)("from A to B, first answer %s: map and server agree", async (first) => {
    for (const second of ANSWERS) {
      const w = await onA([first, second]);
      w.scene.activate(B, null);
      await w.drain();
      expect(w.server(), second).toEqual(w.dest());
      if (first === "ok") expect(w.dest()!.x).toBeGreaterThanOrEqual(6);
    }
  });

  it.each(ANSWERS)("on A, ask B, back to A, first answer %s: both stay on A", async (first) => {
    for (const second of ANSWERS) {
      const w = await onA([first, second]);
      w.scene.activate(B, null);
      w.scene.activate(A, null);
      await w.drain();
      expect(w.server(), second).toEqual(w.dest());
      // The server moved to B unheard and then never got "stay": the map follows it, as after any such pair.
      if (first === "lost" && second === "failed") {
        expect(w.dest()!.x, second).toBeGreaterThanOrEqual(6);
        continue;
      }
      expect(inA(w.dest()), second).toBe(true);
    }
  });
});
