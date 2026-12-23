"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { ATTACK_STYLES, attackStyle } from "@/lib/pet-battle/attack-style";
import { roundDamage, type BySide, type PetMove } from "@/lib/pet-battle/rules";
import type { BattleView, RoomBattleState, SpectatorBattle } from "@/lib/pet-battle/view";
import { ARENA_KEY } from "@/lib/sprites/arena";
import type { RoomLayout, SeatView } from "@/lib/sprites/layout";
import { PET_IDS, uploadedItemKey } from "@/lib/sprites/wardrobe";
import { wardrobeTemplate } from "@/lib/sprites/wardrobe-template";
import { ApiFetchProvider } from "@/ui/auth/api-fetch-context";
import type { BattleApi } from "@/ui/pet-battle/battle-api";
import * as fx from "@/ui/pet-battle/battle-fixtures";
import { useRoomBattle } from "@/ui/pet-battle/useRoomBattle";
import { RoomMap } from "@/ui/roomlayout/RoomMap";

export type MapDemoParams = {
  pets: string;
  moves: string;
  end: string;
  zoom: number;
  /** The arena at the top edge of the room, so the board goes below it. */
  top: boolean;
  /** `map-fight`: the resolved round is read this many ms late. */
  late: number;
  /** `map-fight`: the attack style, or `all` to step through them; without it the match id decides. */
  style?: string;
};

const UPLOADS = ["00000000-0000-4000-8000-0000000000c1", "00000000-0000-4000-8000-0000000000c2"];
const PETS: Record<string, [string, string, string, string]> = {
  small: ["pet.cat_black", "Black cat", "pet.shiba", "Shiba"],
  large: ["pet.chibi_girl", "Chibi girl", "pet.magician", "Magician"],
  butterfly: ["pet.butterfly", "Butterfly", "pet.snowman", "Snowman"],
  upload: [
    `pet.${uploadedItemKey(UPLOADS[0]!, 1)}`,
    "Bánh mì",
    `pet.${uploadedItemKey(UPLOADS[1]!, 1)}`,
    "Đậu phộng",
  ],
};

/** The sheet of an uploaded pet, drawn here: the demo answers the sheet read itself, so no request is made. */
async function demoSheet(input: unknown): Promise<Response> {
  const n = UPLOADS.findIndex((id) => String(input).includes(id));
  if (n < 0) throw new Error("demo");
  const t = wardrobeTemplate("pet");
  const canvas = document.createElement("canvas");
  canvas.width = t.width;
  canvas.height = t.height;
  const ctx = canvas.getContext("2d")!;
  for (const { suffix, rect } of t.cells) {
    const [x, y] = rect;
    ctx.fillStyle = n === 0 ? "peru" : "rebeccapurple";
    if (suffix === "sleep") ctx.fillRect(x + 1, y + 10, 14, 6);
    else {
      ctx.fillRect(x + 3, y + 5, 10, 11);
      ctx.fillRect(x + 4, y + 2, 2, 3);
      ctx.fillRect(x + 10, y + 2, 2, 3);
      ctx.fillStyle = "black";
      ctx.fillRect(x + (suffix.includes(".e") ? 10 : 6), y + 8, 2, 2);
    }
  }
  const blob = await new Promise<Blob>((ok) => canvas.toBlob((b) => ok(b!), "image/png"));
  return new Response(blob, { headers: { "Content-Type": "image/png" } });
}

function layoutOf(top: boolean, large: boolean): RoomLayout {
  const desk = (id: string, code: string, x: number, y: number) => ({
    id,
    code,
    sprite: "desk.single",
    x,
    y,
    rotation: 0 as const,
  });
  const w = large ? 20 : 10;
  const h = large ? 16 : 9;
  const x = large ? 5 : 0;
  const y = large ? 4 : 0;
  return {
    w,
    h,
    floors: [{ sprite: "floor.wood", x: 0, y: 0, w, h }],
    seats: [
      desk("s-lan", "A1", x, y + 7),
      desk("s-minh", "A2", x + 7, y + 7),
      desk("s-ha", "A3", large ? 15 : 8, top ? 2 : y + 5),
    ],
    fixtures: [
      { id: "arena", sprite: ARENA_KEY, x: x + 3, y: top ? 0 : y + 4, rotation: 0 },
      { id: "plant", sprite: "plant.tall", x: 0, y: 2, rotation: 0 },
    ],
  };
}

const seatView = (memberId: string, name: string, pet: string): SeatView => ({
  state: "occupied",
  avatarSeed: memberId,
  name,
  look: null,
  pet,
});

const at = (ms: number) => new Date(ms).toISOString();
const NOW = Date.parse(fx.FIXTURE_NOW);
/** A still state keeps its next change an hour ahead. */
const HOUR = 3_600_000;

/** `<a>,<b>`: two bundled pet ids, each of which may be `upload`. */
function pairOf(pets: string): [string, string, string, string] | null {
  const of = (id: string | undefined, n: number): [string, string] | null => {
    if (id === "upload") return [PETS.upload![n * 2]!, PETS.upload![n * 2 + 1]!];
    const known = PET_IDS.find((p) => p === id);
    return known ? [`pet.${known}`, known] : null;
  };
  const [a, b] = pets.split(",");
  const left = of(a, 0);
  const right = of(b, 1);
  return left && right ? [...left, ...right] : null;
}

/** The first made-up match id whose round 1 has the style asked for. */
function fightId(loop: number, style: string | undefined): string {
  const wanted = style === "all" ? ATTACK_STYLES[loop % ATTACK_STYLES.length] : style;
  if (!ATTACK_STYLES.some((s) => s === wanted)) return `fight-${loop}`;
  let k = 0;
  while (attackStyle(`fight-${loop}-${k}`, 1) !== wanted) k++;
  return `fight-${loop}-${k}`;
}

type Fighters = Pick<SpectatorBattle, "challenger" | "opponent">;

function fightersOf(pets: string): Fighters {
  const [a, aName, b, bName] = PETS[pets] ?? pairOf(pets) ?? PETS.small!;
  return {
    challenger: { memberId: "m-lan", name: "Lan", pet: { key: a, name: aName }, hp: 3 },
    opponent: { memberId: "m-minh", name: "Minh", pet: { key: b, name: bName }, hp: 3 },
  };
}

function hurt(f: Fighters, challenger: number, opponent: number): Fighters {
  return {
    challenger: { ...f.challenger, hp: challenger },
    opponent: { ...f.opponent!, hp: opponent },
  };
}

const round = (no: number, moves: BySide<PetMove | null>, resolvedMs: number) => ({
  no,
  moves,
  damage: roundDamage(moves),
  resolvedAt: at(resolvedMs),
});

function movesOf(text: string): BySide<PetMove | null> {
  const [a, b] = text.split("-").map((m) => (m === "none" || !m ? null : (m as PetMove)));
  return { challenger: a ?? null, opponent: b ?? null };
}

const opening = (f: Fighters, expiresMs: number): SpectatorBattle =>
  fx.spectatorBattle({
    status: "open",
    stake: 10,
    challenger: f.challenger,
    opponent: null,
    expiresAt: at(expiresMs),
    round: null,
  });

const running = (
  f: Fighters,
  no: number,
  opensMs: number,
  past: SpectatorBattle["past"],
  deadlineMs: number = opensMs + 8000,
): SpectatorBattle =>
  fx.spectatorBattle({
    ...f,
    past,
    round: { no, opensAt: at(opensMs), deadlineAt: at(deadlineMs) },
  });

const finished = (
  f: Fighters,
  end: string,
  endedMs: number,
  past: SpectatorBattle["past"],
): SpectatorBattle => {
  const outcome = end === "forfeit" || end === "draw" || end === "void" ? end : "win";
  const winner = outcome === "win" || outcome === "forfeit" ? "challenger" : null;
  return fx.spectatorBattle({
    ...f,
    status: "finished",
    round: null,
    past,
    result: { outcome, winner, endedAt: at(endedMs) },
  });
};

const R1: BySide<PetMove | null> = { challenger: "attack", opponent: "special" };

/** A still state, as its room read answers it at `fx.FIXTURE_NOW`. */
function stillState(state: string, p: MapDemoParams): BattleView | null {
  const f = fightersOf(p.pets);
  const first = round(1, R1, NOW - 10_000);
  switch (state) {
    case "map-open":
      return opening(f, NOW + HOUR);
    case "map-ready":
      return running(f, 1, NOW + HOUR, []);
    case "map-reveal": {
      const moves = movesOf(p.moves);
      const d = roundDamage(moves);
      return running(hurt(f, 3 - d.challenger, 2 - d.opponent), 3, NOW + HOUR, [
        first,
        round(2, moves, NOW),
      ]);
    }
    case "map-result": {
      const won = p.end === "win" || p.end === "forfeit";
      const last = movesOf(won ? "special-guard" : "guard-guard");
      return finished(hurt(f, 2, won ? 0 : 2), p.end, NOW + HOUR, [
        first,
        round(2, last, NOW - 6000),
        round(3, last, NOW - 1000),
      ]);
    }
    default:
      // Choosing: the round opened and its deadline is far away.
      return running(hurt(f, 3, 2), 2, NOW - 2000, [first], NOW + HOUR);
  }
}

/** `map-play`: one match in a loop, on a made-up server clock that runs. Times in ms from the start of the loop. */
const PLAY = { ready: 2500, r1: 5000, r2: 11_000, r3: 17_000, gone: 25_000, end: 27_000 };

function playState(t: number, base: number, pets: string): BattleView | null {
  const f = fightersOf(pets);
  const one = round(1, R1, base + PLAY.r1 + 2500);
  const hit = { challenger: "special", opponent: "guard" } as const;
  const two = round(2, hit, base + PLAY.r2);
  const three = round(3, hit, base + PLAY.r3);
  if (t < PLAY.ready) return opening(f, base + PLAY.end);
  if (t < PLAY.r1 + 2500) return running(f, 1, base + PLAY.r1, []);
  if (t < PLAY.r2) return running(hurt(f, 3, 2), 2, base + PLAY.r1 + 4500, [one]);
  if (t < PLAY.r3) return running(hurt(f, 3, 1), 3, base + PLAY.r2 + 2000, [one, two]);
  if (t < PLAY.gone) return finished(hurt(f, 3, 0), "win", base + PLAY.r3, [one, two, three]);
  return null;
}

/** `map-fight`: one revealed round in a loop: 750 ms choosing, 2 s of reveal, 750 ms choosing. */
const FIGHT = { resolved: 750, opens: 2750, end: 3500 };
const HANDS = ["attack", "guard", "special"] as const;
/** What `moves=all` steps through: the nine pairs, then the missed choices. */
const ALL_MOVES = [
  ...HANDS.flatMap((a) => HANDS.map((b) => `${a}-${b}`)),
  "none-attack",
  "none-guard",
  "none-special",
  "none-none",
];

function fightState(t: number, base: number, loop: number, p: MapDemoParams): BattleView {
  const f = fightersOf(p.pets);
  const moves = movesOf(p.moves === "all" ? ALL_MOVES[loop % ALL_MOVES.length]! : p.moves);
  const d = roundDamage(moves);
  const state =
    t < FIGHT.resolved + p.late
      ? running(f, 1, base, [], base + HOUR)
      : running(
          hurt(f, 3 - d.challenger, 3 - d.opponent),
          2,
          base + FIGHT.opens,
          [round(1, moves, base + FIGHT.resolved)],
          base + HOUR,
        );
  return { ...state, id: fightId(loop, p.style) };
}

/** The map as a member watching sees it, on the real room read hook. */
function Room({ state, ...p }: MapDemoParams & { state: string }) {
  const [start] = useState(() => performance.now());
  const [removed, setRemoved] = useState(false);
  const removedRef = useRef(removed);
  removedRef.current = removed;
  const api = useMemo(() => {
    const room = async () => {
      const now = performance.now();
      const t = now - start;
      const length =
        state === "map-play" ? PLAY.end : state === "map-fight" ? FIGHT.end : undefined;
      const serverNow = length ? NOW + t : NOW;
      const loop = length ? Math.floor(t / length) : 0;
      const from = loop * (length ?? 0);
      const match = (): BattleView | null => {
        if (state === "map-fight") return fightState(t - from, NOW + from, loop, p);
        if (state !== "map-play") return stillState(state, p);
        const played = playState(t - from, NOW + from, p.pets);
        // Its own id per loop, so each loop's rounds are animated again.
        return played && { ...played, id: `play-${loop}` };
      };
      const value: RoomBattleState = {
        serverNow: at(serverNow),
        arena: !removedRef.current,
        enabled: true,
        battle: removedRef.current ? null : match(),
      };
      return { ok: true as const, value: { value, sentAtPerf: now, receivedAtPerf: now } };
    };
    return { room } as unknown as BattleApi;
    // The demo's parameters come from the address and do not change.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [state, start]);
  const battle = useRoomBattle(api, fx.FIXTURE_ROOM_ID, { active: true, live: true });
  // In place of the `battle` signals.
  const { refresh } = battle;
  useEffect(() => {
    if (state !== "map-play" && state !== "map-fight") return;
    const id = setInterval(refresh, state === "map-fight" ? 50 : 250);
    return () => clearInterval(id);
  }, [state, refresh]);
  useEffect(() => {
    if (state !== "arena-removed") return;
    const id = setTimeout(() => {
      setRemoved(true);
      removedRef.current = true;
      refresh();
    }, 3000);
    return () => clearTimeout(id);
  }, [state, refresh]);

  const layout = useMemo(() => layoutOf(p.top, p.zoom < 1), [p.top, p.zoom]);
  const views = useMemo(() => {
    const f = fightersOf(p.pets);
    return {
      "s-lan": seatView("m-lan", "Lan", f.challenger.pet.key),
      "s-minh": seatView("m-minh", "Minh", f.opponent!.pet.key),
      "s-ha": seatView("m-ha", "Nguyễn Thu Hà", "pet.corgi"),
    };
  }, [p.pets]);
  return (
    <RoomMap
      layout={layout}
      seatViews={views}
      items={[]}
      zoom={p.zoom}
      minZoom={0.4}
      presenceView={{
        roomId: fx.FIXTURE_ROOM_ID,
        presence: { "s-lan": "present", "s-minh": "present", "s-ha": "present" },
        openTags: [],
        onOpenTag: () => {},
        busy: false,
        focusSeat: null,
        bubbles: { "s-ha": { text: "Cố!", image: false } },
        arena: {
          button: state === "map-open" ? "accept" : null,
          onPress: () => {},
          snapshot: battle.snapshot,
        },
      }}
    />
  );
}

export function MapDemo(props: MapDemoParams & { state: string }) {
  return (
    <ApiFetchProvider value={demoSheet}>
      <Room {...props} />
    </ApiFetchProvider>
  );
}
