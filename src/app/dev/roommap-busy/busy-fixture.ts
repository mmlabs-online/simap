import type { Card } from "@/lib/xidach/rules";
import type { XidachScene } from "@/lib/xidach/scene";
import type { SpectatorBattle } from "@/lib/pet-battle/view";
import { ARENA_KEY } from "@/lib/sprites/arena";
import { XIDACH_TABLE_KEY } from "@/lib/sprites/xidach";
import { TUG_MACHINE_KEY } from "@/lib/sprites/tug";
import { tugMapScene, type TugMapScene } from "@/lib/tug/map-scene";
import { TUG_MATCH_MS } from "@/lib/tug/play";
import { TUG_OPPONENTS } from "@/lib/tug/rules";
import type { Placement, RoomLayout, SeatDevice, SeatView } from "@/lib/sprites/layout";
import { PET_IDS } from "@/lib/sprites/wardrobe";

/** A large generated room (64 x 48 tiles, the validator's grid cap is 64): 105 desks, a wall run, sofas, mugs and plants. */
export const BUSY_W = 64;
export const BUSY_H = 48;
/** `?battle=1`: the pet arena's tile, clear of the desks. */
export const BUSY_ARENA = { x: 61, y: 20 };
/** `?xidach=1`: the table's tile, in the aisle between two desk rows, in view without scrolling. */
export const BUSY_TABLE = { x: 7, y: 8 };

/** `?tug=1`: ten machines side by side in the aisle under the first desk row, in view at 2x. */
export const BUSY_TUG = Array.from({ length: 10 }, (_, i) => ({ x: 2 + 2 * i, y: 9 }));

const DESK_COLS = 15;
const DESK_ROWS = 7;

const seatId = (row: number, col: number) => `seat-${row}-${col}`;

/** Desk columns every 4 tiles, desk rows every 6; odd rows face the other way, so characters sit on both sides. */
export function busyLayout(battle = false, xidach = false, tug = false): RoomLayout {
  const seats: RoomLayout["seats"] = [];
  const fixtures: Placement[] = [];
  for (let x = 0; x < BUSY_W; x++) {
    fixtures.push({ id: `wall-${x}`, sprite: "wall.top", x, y: 0, rotation: 0 });
  }
  for (let k = 0; k < 10; k++) {
    fixtures.push({ id: `sofa-${k}`, sprite: "sofa", x: 2 + 6 * k, y: 2, rotation: 0 });
  }
  for (let row = 0; row < DESK_ROWS; row++) {
    const y = 5 + 6 * row;
    fixtures.push({ id: `plant-${row}`, sprite: "plant.large", x: 0, y, rotation: 0 });
    for (let col = 0; col < DESK_COLS; col++) {
      const x = 2 + 4 * col;
      seats.push({
        id: seatId(row, col),
        code: `${String.fromCharCode(65 + row)}${col + 1}`,
        sprite: "desk.single",
        x,
        y,
        rotation: row % 2 === 0 ? 0 : 180,
      });
      if (col % 3 === 0) {
        fixtures.push({ id: `mug-${row}-${col}`, sprite: "prop.mug", x: x + 2, y, rotation: 0 });
      }
    }
  }
  if (battle) fixtures.push({ id: "arena", sprite: ARENA_KEY, ...BUSY_ARENA, rotation: 0 });
  if (xidach) {
    fixtures.push({ id: "xidach", sprite: XIDACH_TABLE_KEY, ...BUSY_TABLE, rotation: 0 });
  }
  if (tug) {
    for (const [i, tile] of BUSY_TUG.entries()) {
      fixtures.push({ id: `tug-${i}`, sprite: TUG_MACHINE_KEY, ...tile, rotation: 0 });
    }
  }
  return {
    w: BUSY_W,
    h: BUSY_H,
    floors: [{ sprite: "floor.wood", x: 0, y: 0, w: BUSY_W, h: BUSY_H }],
    seats,
    fixtures,
  };
}

/** Every seat is occupied and present, with a monitor, so idle typing and screen pulses run everywhere. */
export function busyViews(layout: RoomLayout): {
  views: Record<string, SeatView>;
  presence: Record<string, "present">;
  devices: Record<string, SeatDevice[]>;
} {
  const views: Record<string, SeatView> = {};
  const presence: Record<string, "present"> = {};
  const devices: Record<string, SeatDevice[]> = {};
  layout.seats.forEach((s, i) => {
    views[s.id] = {
      state: "occupied",
      avatarSeed: `sub-${s.id}`,
      name: s.code,
      look: null,
      pet: `pet.${PET_IDS[i % PET_IDS.length]}`,
    };
    presence[s.id] = "present";
    devices[s.id] = [{ type: "Monitor" }];
  });
  return { views, presence, devices };
}

export const WINDOW_MS = 10_000;
/** The VIS-05 bar used by the readout: a frame over this many ms counts as slow. */
export const BAR_MS = 20;

export type Stats = { frames: number; p50: number; p95: number; over: number };

/** Median, 95th percentile and the share of frames over `BAR_MS`, from rAF intervals in ms. */
export function frameStats(intervals: number[]): Stats {
  const sorted = [...intervals].sort((a, b) => a - b);
  const at = (q: number) => sorted[Math.min(sorted.length - 1, Math.floor(q * sorted.length))] ?? 0;
  const over = sorted.filter((d) => d > BAR_MS).length;
  return { frames: sorted.length, p50: at(0.5), p95: at(0.95), over: over / (sorted.length || 1) };
}

/** Drops the samples older than the window ending at `now`. */
export function pruneWindow(seen: { t: number }[], now: number): void {
  while (seen.length > 0 && seen[0].t < now - WINDOW_MS) seen.shift();
}

/**
 * The looping match of `?battle=1` as a spectator's read at server time `now`: every other step reveals a round (the
 * effects travel), the steps between are choosing. A Butterfly fights, so wings move all the time.
 */
export function busyBattle(step: number, now: number): SpectatorBattle {
  const at = (ms: number) => new Date(now + ms).toISOString();
  const reveal = step % 2 === 0;
  const fighter = (memberId: string, name: string, key: string, hp: number) => ({
    memberId,
    name,
    pet: { key, name },
    hp,
  });
  return {
    // Its own id per reveal, so each one is animated again.
    id: `busy-${Math.floor(step / 2)}`,
    roomId: "busy",
    status: "running",
    you: "spectator",
    stake: null,
    challenger: fighter("walker-0", "Lan", "pet.butterfly", 3),
    opponent: fighter("walker-1", "Minh", "pet.magician", 2),
    expiresAt: null,
    round: { no: 2, opensAt: at(reveal ? 1900 : -100), deadlineAt: at(8000) },
    past: [
      {
        no: 1,
        moves: { challenger: "attack", opponent: "special" },
        damage: { challenger: 0, opponent: 1 },
        resolvedAt: at(reveal ? 0 : -2100),
      },
    ],
    result: null,
  };
}

/** A read with all ten machines in use. */
export function busyTug(now: number): TugMapScene {
  return tugMapScene(
    {
      serverNow: new Date(now).toISOString(),
      enabled: true,
      pointsOn: true,
      eventRunning: false,
      machines: BUSY_TUG.map((tile, i) => ({
        ...tile,
        player: {
          memberId: `walker-${i}`,
          name: `Player ${i + 1}`,
          opponent: TUG_OPPONENTS[i % TUG_OPPONENTS.length]!.id,
          until: new Date(now + TUG_MATCH_MS).toISOString(),
        },
      })),
      wins: [],
    },
    now,
  );
}

/** A finished round with six players and seven five-card hands: the most cards the table can hold. */
export function busyXidach(): XidachScene {
  const hand: Card[] = ["10H", "QC", "KD", "AS", "8D"];
  const person = (name: string) => ({ name, cardCount: hand.length, cards: hand });
  return {
    key: "busy",
    roomId: "busy",
    roundId: "busy",
    phase: "finished",
    you: "spectator",
    until: null,
    banker: person("Lan"),
    players: [1, 2, 3, 4, 5, 6].map((seat) => ({
      seat,
      ...person(`P${seat}`),
      result: seat % 2 ? "win" : "lose",
    })),
  };
}
