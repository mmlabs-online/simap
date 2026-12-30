import { characterOfView } from "@/lib/character-look/resolve";
import { deskTop, underRect, type Box } from "./desk-top";
import { placeDevices, resolveDeviceArt } from "./device-slots";
import { facingView, fnv1a } from "./avatar";
import { characterOps, restPose, toFrameOps, type CharacterLook, type Pose } from "./character";
import { ROTATION_TO_DIR, resolveFrameKey } from "./frame-key";
import { chairFor, seatParts } from "./seat-parts";
import {
  coveringOps,
  keepOrder,
  type Ordered,
  placeSitters,
  splitStanding,
  type StandingOp,
  type StaticSitter,
} from "./seated-cover";
import { STANDARD_SEAT_SHAPE, type SeatShape } from "@/lib/seat-sets/shape";
import {
  itemArtDir,
  itemBox,
  resolveItemArt,
  setArtImage,
  type ItemArt,
  type ItemImageSize,
  type SeatArtRef,
} from "./item-art";
import { JUKEBOX_KEY } from "./jukebox";
import { ARENA_KEY } from "./arena";
import { KIOSK_KEY } from "./kiosk";
import { TUG_MACHINE_KEY, tugMachineBusyKey } from "./tug";
import type { TugOpponentId } from "@/lib/tug/rules";
import {
  catalogSpecs,
  footprintOfSpec,
  registrySpecs,
  type ItemSpec,
  type ItemSpecLookup,
} from "./item-spec";
import { sitSpotsOf } from "./sit-spots";
import { XIDACH_LARGE_KEY, XIDACH_LARGE_PARTS } from "./xidach";
import type {
  LayoutItem,
  RoomLayout,
  Rotation,
  SeatDevice,
  SeatDeviceType,
  SeatView,
} from "./layout";
import type { SeatPresence } from "@/lib/presence/seat-presence";
import type { Occluder } from "./depth";
import { restTiles, type PetRest, type RestAnchor } from "./pet";
import { staticPetOps } from "./pet-fly";
import { walkGrid, type WalkGrid } from "./walk-path";
import { overlayFor } from "./overlay";
import { REGISTRY } from "./registry";
import { wavingPose } from "./wave";
import type { Direction, Layer, SpriteFrame, SpriteManifest } from "./types";

/** What the static layer draws per seat: a present member whose character is off-seat is `vacant` (empty chair, monitor on). */
export type DrawnPresence = SeatPresence | "vacant";

export const TILE = 32;

export { ROTATION_TO_DIR, chairFor, resolveFrameKey };

export type { PetRest };

export type Rect = { x: number; y: number; w: number; h: number };

export type DrawOp =
  | ({
      type: "frame";
      layer: Layer;
      key: string;
      /** The chosen colour; paint remaps the frame's three index colours to a ramp derived from it. */
      tint: string | null;
      /** Draw mirrored inside the op box. */
      flip?: boolean;
    } & Rect)
  | ({ type: "shadow"; layer: "shadow" } & Rect)
  | ({ type: "screen"; layer: "overlay" } & Rect)
  /** "My seat" highlight: a faint teal outline around the whole seat box, no fill (BUG-019, D150). */
  | ({ type: "outline"; layer: "overlay" } & Rect)
  | ({ type: "image"; layer: Layer; src: string; version: number } & Rect)
  | ({ type: "placeholder"; layer: Layer } & Rect);

/** Desk footprint in pixels (room coordinates), for the seat buttons. */
export type SeatBox = {
  id: string;
  code: string;
  tileX: number;
  tileY: number;
  /** Chair-only seat with devices: the map shows one "devices here" marker (no device sprites). */
  devicesHere?: true;
  /** Desk-only seat: the occupant stands; the presence view adds an away cue (PRE-06, D107). */
  standing?: true;
  /** Centre x of the character's spot tile (room px); the presence name tag is centred on it (D80). */
  spotX: number;
  /** Top of the character's rest-pose art (room px); the presence name tag sits above it (D80). */
  headY: number;
} & Rect;

/**
 * A present seat's character, drawn by the overlay canvas (type and blink, VIS-02) instead of the static layer.
 * `seed` = `fnv1a` of the member's seed (the phase of its animation); `x`/`y` = the spot's pixel position; `mask` = the
 * ops the overlay erases after drawing it (its own desk when it sits behind it, and what stands in front of it).
 */
export type IdleSeat = {
  seatId: string;
  seed: number;
  look: CharacterLook;
  mode: SeatShape["mode"];
  dir: Direction;
  x: number;
  y: number;
  mask: DrawOp[];
};

/**
 * An ambient animation drawn by the overlay canvas (GAME-009): `frames` = the "over" frames of a key's `anim` at `x`/`y`
 * (the op's top-left plus the offset), `pulse` = a glow over a lit monitor's screen rect. `n` frames of `ms` each;
 * `seed` = the phase.
 */
export type AmbientItem = {
  id: string;
  seed: number;
  ms: number;
  n: number;
  x: number;
  y: number;
  /** Depth line (room px) under the item's front row, `(row + 1) * TILE`: the order among the characters (GAME-029). */
  baseY: number;
} & ({ kind: "frames"; keys: string[] } | { kind: "pulse"; w: number; h: number });

/** The rest tiles of the pets of the seats in `anchors` (OQ-253), by seat id: the pet's anchor plus the tile and offset. */
export function seatPetRests(
  anchors: readonly RestAnchor[],
  grid: Pick<WalkGrid, "w" | "h" | "free">,
): Record<string, PetRest> {
  const tiles = restTiles(anchors, (x, y) => grid.free[y * grid.w + x] === 1, grid);
  return Object.fromEntries(
    anchors.map((a) => {
      const t = tiles[a.seatId];
      return [a.seatId, { ...a, tileX: t.tile.x, tileY: t.tile.y, dx: t.dx }];
    }),
  );
}

export type DrawList = {
  ops: DrawOp[];
  bounds: Rect;
  seats: SeatBox[];
  unknown: string[];
  /** Only when `art.idle` is on. */
  idle?: IdleSeat[];
  /** Only when `art.ambient` is on. */
  ambient?: AmbientItem[];
  /** Only when `art.pets` and `art.idle` are on: the resting pets of present members, drawn by the overlay canvas (GAME-040). */
  pets?: PetRest[];
  /** Only when a seat has a pet and `art.pets` is on: the rest tile of every occupied seat whose member has a pet, present or not (GAME-041: walks end there). */
  petRests?: Readonly<Record<string, PetRest>>;
  /** Only when `art.depth` is on: the furniture that may hide a character, with its depth line (GAME-029). */
  occluders?: Occluder[];
  /** Only when `art.depth` is on: the ops drawn again over character pixels (mine outline, seat state frames). */
  top?: DrawOp[];
  /** Only when `art.jukebox` is given: the placed jukebox's footprint in room px, null when the room has none (SIM-156). */
  jukebox?: Rect | null;
  /** Only when `art.kiosk` is on: the placed SiLoteri kiosk's footprint in room px, null when the room has none (SIM-219). */
  kiosk?: Rect | null;
  /** Only when `art.arena` is on: the placed pet arena's footprint in room px, null when the room has none. */
  arena?: Rect | null;
};

const EMPTY_VIEW: SeatView = { state: "empty", avatarSeed: null, name: null, look: null };

const byId = (a: string, b: string) => (a < b ? -1 : a > b ? 1 : 0);

/** Seats in reading order: row, column, id. */
export function seatOrder<T extends { id: string; x: number; y: number }>(
  seats: readonly T[],
): T[] {
  return [...seats].sort((a, b) => a.y - b.y || a.x - b.x || byId(a.id, b.id));
}

type Item = {
  id: string;
  key: string;
  layer: Layer;
  x: number;
  y: number;
  w: number;
  d: number;
  sub: boolean;
  blocks: boolean;
  /** Extra pixel offset (device slots). */
  offset: [number, number];
  /** A device painted before its desk (a PC under it). */
  under: boolean;
  /** Row of the desk a device sits on; null for ordinary items. */
  hostRow: number | null;
  /** A catalog image drawn instead of the frame, centred on the frame's box. */
  image: { src: string; version: number; size: number; dx: number; dy: number } | null;
  /** A map item's custom image or placeholder drawn instead of a frame (no painted shadow). */
  custom: Exclude<ItemArt, { type: "frame" }> | null;
};

type SeatItem = {
  id: string;
  x: number;
  y: number;
  footprint: [number, number];
  /** The spot: the seat's chair tile (or the standing tile of a desk-only seat) and the way it faces. */
  dir: Direction;
  chairX: number;
  chairY: number;
  /** The seat's mode, the pose at its spot (sit at a chair, stand at a desk-only seat) and whether it has a desk. */
  mode: SeatShape["mode"];
  pose: "sit" | "stand";
  desk: boolean;
  /** Drawn rects of the seat's monitors (frame art or image box), for the presence screen glow. */
  monitors: Rect[];
  /** Depth line under the seat's front row: its monitor pulses sort with the desk (GAME-029). */
  deskBase: number;
};

function union(a: Rect, b: Rect): Rect {
  const x = Math.min(a.x, b.x);
  const y = Math.min(a.y, b.y);
  return { x, y, w: Math.max(a.x + a.w, b.x + b.w) - x, h: Math.max(a.y + a.h, b.y + b.h) - y };
}

/** How far the idle poses (type, wave) may reach beyond the rest pose of a character, in px. */
const IDLE_REACH = 8;

/** Screen glow insets (px), tunable until dedicated monitor-on art exists. */
const SCREEN_INSET = 2;
const SCREEN_STRIP = 2;

/** Where a lit monitor shows: facing the viewer (back view) the upper half of the screen; facing away, a strip of light on the desk side. */
function screenRect(m: Rect, view: "front" | "back"): Rect {
  if (view === "back") {
    return {
      x: m.x + SCREEN_INSET,
      y: m.y + SCREEN_INSET,
      w: Math.max(1, m.w - 2 * SCREEN_INSET),
      h: Math.max(1, Math.floor((m.h - 2 * SCREEN_INSET) / 2)),
    };
  }
  return {
    x: m.x + SCREEN_INSET,
    y: m.y + m.h - SCREEN_STRIP,
    w: Math.max(1, m.w - 2 * SCREEN_INSET),
    h: SCREEN_STRIP,
  };
}

/** Ordered draw ops for a room. Unknown sprites are listed in `unknown` and skipped. */
export function buildDrawList(
  layout: RoomLayout,
  seatViews: Readonly<Record<string, SeatView>>,
  manifest: SpriteManifest,
  seatDevices: Readonly<Record<string, readonly SeatDevice[]>> = {},
  imageReady: (t: SeatDeviceType) => boolean = () => false,
  art: {
    items?: readonly LayoutItem[];
    /** What a catalog row without a library frame needs (kind, layer, blocks). Default: the catalog rows over the registry. */
    specs?: ItemSpecLookup;
    image?: (key: string, dir: Direction, version: number) => ItemImageSize | null;
    /** Presence view only: `away` seats draw no character, `present` seats get the monitor screen on. Undefined = as always. */
    presence?: Readonly<Record<string, DrawnPresence>>;
    /** Presence view only: present seats return their character in `idle` (drawn by the overlay canvas) instead of `ops`. */
    idle?: boolean;
    /** Per seat id: desk and chair of the seat's set. A seat without an entry is Standard (desk and chair). */
    shapes?: Readonly<Record<string, SeatShape>>;
    /** Per seat id: the art of the seat's set (SIM-111.3), tried before the item's art. No entry = no set art. */
    seatArt?: Readonly<Record<string, SeatArtRef>>;
    /** Natural size of a decoded set image, null until decoded. Only called for seats whose set has an image. */
    setImage?: (id: string, version: number) => ItemImageSize | null;
    /** Presence view only: steam and screen pulses return in `ambient` (drawn by the overlay canvas). Off = nothing animated. */
    ambient?: boolean;
    /** Presence view only: a present member's pet (`SeatView.pet`) rests beside the seat (GAME-040). Off (editor, thumbnails) = no pets. */
    pets?: boolean;
    /** Depth-sorted characters (GAME-029): also return `occluders` and `top`. Off = nothing added. */
    depth?: boolean;
    /** Check-in map only: return the jukebox's footprint box; `playing` adds a lit mark (and a pulse with `ambient`). */
    jukebox?: { playing: boolean };
    /** Check-in map only: return the SiLoteri kiosk's footprint box (the click target, GAM-04). Adds no draw ops. */
    kiosk?: true;
    /** Check-in map only: return the pet arena's footprint box (where its button floats, GAM-09). Adds no draw ops. */
    arena?: true;
    /** GAM-21: the opponent on the screen of each busy tug-of-war machine, by its tile "x,y". */
    tugScreens?: ReadonlyMap<string, TugOpponentId>;
    /**
     * GAM-11: members whose pet is on the arena. Their static pet is not drawn (idle animation off) but still counts in
     * `bounds`, so the map does not shift; `pets` and `petRests` do not change.
     */
    hiddenPets?: ReadonlySet<string>;
    /** Seat ids whose member sent `wave` while the idle overlay is off: a standing seat shows the still wave frame 0 (SIM-090.2), a seat facing front the still seated wave frame 0 (SIM-090.3). */
    waving?: ReadonlySet<string>;
  } = {},
): DrawList {
  const unknown: string[] = [];
  const ops: DrawOp[] = [];
  const items: Item[] = [];
  const seatItems: SeatItem[] = [];
  const seatBoxes: SeatBox[] = [];
  const rows = new Map((art.items ?? []).map((i) => [i.builtinKey, i]));
  const imageSize = art.image ?? (() => null);
  const setImageSize = art.setImage ?? (() => null);
  const specs = art.specs ?? catalogSpecs(art.items ?? [], registrySpecs);
  /** The spec of a catalog row that has no library entry (SIM-140); null for every library row and for a key without a row. */
  const customSpec = (sprite: string): ItemSpec | null => {
    if (!rows.has(sprite)) return null;
    const spec = specs(sprite);
    return spec?.libraryKey === null ? spec : null;
  };
  let bounds: Rect = { x: 0, y: 0, w: layout.w * TILE, h: layout.h * TILE };

  const emit = (op: DrawOp) => {
    ops.push(op);
    bounds = union(bounds, op);
  };
  const frameOp = (
    layer: Layer,
    key: string,
    tx: number,
    ty: number,
    offset: [number, number] = [0, 0],
    tint: string | null = null,
  ): Extract<DrawOp, { type: "frame" }> | null => {
    const f = manifest.frames[key];
    if (!f) return null;
    return {
      type: "frame",
      layer,
      key,
      tint,
      x: tx * TILE + f.anchor[0] + offset[0],
      y: ty * TILE + f.anchor[1] + offset[1],
      w: f.w,
      h: f.h,
    };
  };
  const emitFrame = (
    layer: Layer,
    key: string,
    tx: number,
    ty: number,
    offset: [number, number] = [0, 0],
    tint: string | null = null,
  ) => {
    const op = frameOp(layer, key, tx, ty, offset, tint);
    if (op) emit(op);
  };
  const idle: IdleSeat[] = [];
  const ambient: AmbientItem[] = [];
  const occluders: Occluder[] = [];
  const top: DrawOp[] = [];
  /** Item ids of each seat's desk group (its desk and devices), and the ops they emitted. */
  const deskGroup = new Map<string, string>();
  const groupOps = new Map<string, DrawOp[]>();
  /** Ops that sort with the furniture tier although they are avatar ops (a character behind its desk). */
  const furnitureRank = new Set<DrawOp>();
  /** What may hide a seated character (BUG-046), with or without `art.depth`. */
  const standing: StandingOp[] = [];
  /** The characters behind their desks: just in front of their own chair row. */
  const behindDesk: Ordered[] = [];
  const lookup = (sprite: string, rotation: Rotation) => {
    const key = resolveFrameKey(sprite, rotation);
    const frame = key ? manifest.frames[key] : undefined;
    if (!key || !frame) {
      unknown.push(sprite);
      return null;
    }
    return { key, frame };
  };
  const addItem = (
    id: string,
    key: string,
    x: number,
    y: number,
    extra: Partial<
      Pick<Item, "offset" | "under" | "hostRow" | "sub" | "image" | "layer" | "custom" | "blocks">
    > = {},
  ) => {
    const frame = manifest.frames[key];
    const reg = REGISTRY[key];
    items.push({
      id,
      key,
      layer: reg.layer,
      x,
      y,
      w: frame.tiles[0],
      d: frame.tiles[1],
      sub: reg.tiles === null,
      blocks: frame.blocks,
      offset: [0, 0],
      under: false,
      hostRow: null,
      image: null,
      custom: null,
      ...extra,
    });
  };
  /** The art of a placed catalog item (row present): the chain of `resolveItemArt`, drawn bottom-left aligned in `box`. */
  const addRowItem = (
    id: string,
    row: LayoutItem,
    libraryKey: string,
    dir: Direction,
    x: number,
    y: number,
    box: [number, number],
    set?: { id: string; version: number } | null,
  ): { drawn: Box; key: string | undefined } => {
    const choice = resolveItemArt({
      set: set ? { ...set, size: setImageSize(set.id, set.version) } : undefined,
      item: row,
      dir,
      box,
      libraryKey,
      frames: manifest.frames,
      image: imageSize,
      unknown,
    });
    if (choice.type === "frame") {
      const frame = manifest.frames[choice.key];
      const lib = REGISTRY[resolveFrameKey(row.builtinKey, 0) ?? ""]?.tiles ?? [1, 1];
      const shift =
        choice.library && row.w === lib[0] && row.h === lib[1] ? 0 : box[1] - frame.tiles[1];
      addItem(id, choice.key, x, y + shift, { layer: REGISTRY[libraryKey].layer });
      return {
        drawn: {
          x: x * TILE + frame.anchor[0],
          y: (y + shift) * TILE + frame.anchor[1],
          w: frame.w,
          h: frame.h,
        },
        // A row resized away from the library footprint has no declared tabletop (BUG-016).
        key: shift === 0 ? choice.key : undefined,
      };
    }
    const lib = REGISTRY[libraryKey];
    items.push({
      id,
      key: libraryKey,
      layer: lib.layer,
      x,
      y,
      w: box[0],
      d: box[1],
      sub: lib.tiles === null,
      blocks: manifest.frames[libraryKey]?.blocks ?? lib.blocks,
      offset: [0, 0],
      under: false,
      hostRow: null,
      image: null,
      custom: choice,
    });
    const [w, h] = choice.type === "image" ? [choice.w, choice.h] : [box[0] * TILE, box[1] * TILE];
    return { drawn: { x: x * TILE, y: y * TILE + box[1] * TILE - h, w, h }, key: undefined };
  };

  /** A custom catalog item (no library frame): its image 1:1, else a package sprite, else the placeholder (LAY-06). */
  const addCustomRowItem = (
    id: string,
    row: LayoutItem,
    spec: ItemSpec,
    dir: Direction,
    x: number,
    y: number,
    box: [number, number],
  ) => {
    const choice = resolveItemArt({
      item: row,
      dir,
      box,
      libraryKey: null,
      frames: manifest.frames,
      image: imageSize,
      unknown,
    });
    const own = { layer: spec.layer, sub: false, blocks: spec.blocks };
    if (choice.type === "frame") {
      addItem(id, choice.key, x, y + box[1] - manifest.frames[choice.key].tiles[1], own);
      return;
    }
    items.push({
      id,
      key: row.builtinKey,
      x,
      y,
      w: box[0],
      d: box[1],
      offset: [0, 0],
      under: false,
      hostRow: null,
      image: null,
      custom: choice,
      ...own,
    });
  };

  for (const zone of layout.floors) {
    const zoneRow = rows.get(zone.sprite);
    const libraryKey = zoneRow ? resolveFrameKey(zone.sprite, 0) : null;
    const choice =
      zoneRow && customSpec(zone.sprite)?.kind === "floor"
        ? resolveItemArt({
            item: zoneRow,
            dir: "s",
            box: [1, 1],
            libraryKey: null,
            frames: manifest.frames,
            image: imageSize,
            unknown,
          })
        : zoneRow && libraryKey
          ? resolveItemArt({
              item: zoneRow,
              dir: "s",
              box: [1, 1],
              libraryKey,
              frames: manifest.frames,
              image: imageSize,
              unknown,
            })
          : null;
    const found = choice ? null : lookup(zone.sprite, 0);
    if (!choice && !found) continue;
    for (let row = 0; row < zone.h; row++) {
      for (let col = 0; col < zone.w; col++) {
        const tx = zone.x + col;
        const ty = zone.y + row;
        if (!choice) emitFrame("floor", found!.key, tx, ty);
        else if (choice.type === "frame") emitFrame("floor", choice.key, tx, ty);
        else if (choice.type === "image") {
          emit({
            type: "image",
            layer: "floor",
            src: choice.src,
            version: choice.version,
            x: tx * TILE,
            y: ty * TILE,
            w: choice.w,
            h: choice.h,
          });
        } else {
          emit({
            type: "placeholder",
            layer: "floor",
            x: tx * TILE,
            y: ty * TILE,
            w: TILE,
            h: TILE,
          });
        }
      }
    }
  }

  /** The library frame key of a placement: with a catalog row it need not be in the manifest. */
  const libraryOf = (sprite: string, rotation: Rotation) => {
    if (!rows.has(sprite)) return lookup(sprite, rotation);
    const key = resolveFrameKey(sprite, rotation);
    if (!key) {
      unknown.push(sprite);
      return null;
    }
    return { key, frame: manifest.frames[key] as SpriteFrame | undefined };
  };

  for (const fx of layout.fixtures) {
    const custom = customSpec(fx.sprite);
    if (custom) {
      const row = rows.get(fx.sprite)!;
      if (custom.kind === "fixture") {
        addCustomRowItem(
          fx.id,
          row,
          custom,
          itemArtDir(row, fx.rotation),
          fx.x,
          fx.y,
          itemBox(row, fx.rotation),
        );
      } else unknown.push(fx.sprite);
      continue;
    }
    const found = libraryOf(fx.sprite, fx.rotation);
    if (!found) continue;
    // SIM-302.1: the large set in parts. An atlas without all of them draws the one picture.
    if (
      found.key === XIDACH_LARGE_KEY &&
      XIDACH_LARGE_PARTS.every((p) => manifest.frames[p.frame])
    ) {
      for (const p of XIDACH_LARGE_PARTS) {
        addItem(`${fx.id}:${p.id}`, p.frame, fx.x + p.x, fx.y + p.y, {
          // One pixel line under its row: in front of that row's sitter.
          ...(p.front && { hostRow: fx.y + p.y + 1 / TILE }),
        });
      }
      continue;
    }
    const row = rows.get(fx.sprite);
    if (row) {
      addRowItem(
        fx.id,
        row,
        found.key,
        itemArtDir(row, fx.rotation),
        fx.x,
        fx.y,
        itemBox(row, fx.rotation),
      );
    } else addItem(fx.id, found.key, fx.x, fx.y);
  }

  for (const seat of layout.seats) {
    // Seats are library desks and chairs only (OQ-112).
    if (customSpec(seat.sprite)) {
      unknown.push(seat.sprite);
      continue;
    }
    const found = libraryOf(seat.sprite, seat.rotation);
    if (!found) continue;
    const row = rows.get(seat.sprite);
    const footprint: [number, number] = row ? itemBox(row, seat.rotation) : found.frame!.tiles;
    const shape = art.shapes?.[seat.id] ?? STANDARD_SEAT_SHAPE;
    const setRef = art.seatArt?.[seat.id];
    let deskArt: { drawn: Box; key: string | undefined };
    if (row) {
      deskArt = addRowItem(
        seat.id,
        row,
        found.key,
        itemArtDir(row, seat.rotation),
        seat.x,
        seat.y,
        footprint,
        setArtImage(
          setRef,
          shape.mode === "chair" ? "chair" : "desk",
          itemArtDir(row, seat.rotation),
        ),
      );
    } else {
      addItem(seat.id, found.key, seat.x, seat.y);
      const f = found.frame!;
      deskArt = {
        drawn: {
          x: seat.x * TILE + f.anchor[0],
          y: seat.y * TILE + f.anchor[1],
          w: f.w,
          h: f.h,
        },
        key: found.key,
      };
    }
    const dir = REGISTRY[found.key].dir ?? ROTATION_TO_DIR[seat.rotation];
    const parts = seatParts(seat, shape, footprint, dir);
    // BUG-016: where a PC must not stand: the seat's spot tile (the person) and the chair's drawn box.
    const avoid: Box[] = [{ x: parts.spot.x * TILE, y: parts.spot.y * TILE, w: TILE, h: TILE }];
    if (shape.mode === "desk_chair") {
      const chair = parts.chair!;
      const chairRow = rows.get(shape.chairKey);
      if (chairRow) {
        const chairArt = addRowItem(
          `${seat.id}:chair`,
          chairRow,
          chair.key,
          parts.spot.dir,
          chair.x,
          chair.y,
          [1, 1],
          setArtImage(setRef, "chair", parts.spot.dir),
        );
        avoid.push(chairArt.drawn);
      } else if (manifest.frames[chair.key]) {
        addItem(`${seat.id}:chair`, chair.key, chair.x, chair.y);
        const cf = manifest.frames[chair.key];
        avoid.push({
          x: chair.x * TILE + cf.anchor[0],
          y: chair.y * TILE + cf.anchor[1],
          w: cf.w,
          h: cf.h,
        });
      } else unknown.push(chair.key);
    }
    const monitors: Rect[] = [];
    seatItems.push({
      id: seat.id,
      x: seat.x,
      y: seat.y,
      footprint: [parts.box.w, parts.box.d],
      dir: parts.spot.dir,
      chairX: parts.spot.x,
      chairY: parts.spot.y,
      mode: shape.mode,
      pose: parts.spot.pose,
      desk: parts.desk !== null,
      monitors,
      deskBase: (seat.y + parts.box.d) * TILE,
    });
    if (parts.desk) deskGroup.set(seat.id, seat.id);
    // A chair-only seat draws no device sprites (LAY-06).
    const types = parts.desk
      ? (seatDevices[seat.id] ?? []).map((d) => resolveDeviceArt(d, imageReady))
      : [];
    const drawnAs = art.presence?.[seat.id];
    const lit =
      (drawnAs === "present" || drawnAs === "vacant") && seatViews[seat.id]?.avatarSeed != null;
    const top = deskTop(deskArt.drawn, deskArt.key ? REGISTRY[deskArt.key]?.top : undefined, {
      x: seat.x * TILE,
      y: seat.y * TILE,
    });
    const geo = {
      top,
      under: underRect(deskArt.drawn, dir),
      desk: deskArt.drawn,
      avoid,
      frame: (key: string) => manifest.frames[key],
    };
    // Back to front (frame bottom, then left), so the `dev:n` ids paint overlapping devices in order.
    const bottomOf = (d: { key: string; offset: [number, number] }) => {
      const f = manifest.frames[d.key];
      return f ? seat.y * TILE + f.anchor[1] + d.offset[1] + f.h : 0;
    };
    const leftOf = (d: { key: string; offset: [number, number] }) => {
      const f = manifest.frames[d.key];
      return f ? seat.x * TILE + f.anchor[0] + d.offset[0] : 0;
    };
    const placed = placeDevices(seat, footprint, dir, types, geo).sort(
      (a, b) => bottomOf(a) - bottomOf(b) || leftOf(a) - leftOf(b),
    );
    placed.forEach((d, n) => {
      if (!manifest.frames[d.key]) {
        unknown.push(d.key);
        return;
      }
      deskGroup.set(`${seat.id}:dev:${n}`, seat.id);
      // A manifest `states.on` frame replaces a lit monitor's base frame (and its screen rect).
      const on =
        lit && d.kind === "monitor" && d.art.type !== "image" && d.art.type !== "placeholder"
          ? manifest.frames[d.key].states?.on
          : undefined;
      if (on !== undefined && manifest.frames[on]) {
        addItem(`${seat.id}:dev:${n}`, on, d.x, d.y, {
          sub: true,
          offset: d.offset,
          under: d.under,
          hostRow: seat.y + footprint[1] - 1,
        });
        return;
      }
      addItem(`${seat.id}:dev:${n}`, d.key, d.x, d.y, {
        sub: true,
        offset: d.offset,
        under: d.under,
        hostRow: seat.y + footprint[1] - 1,
        image:
          d.art.type === "image" && d.image
            ? { src: d.art.typeId, version: d.art.version, ...d.image }
            : null,
      });
      if (d.kind === "monitor" && d.art.type !== "placeholder") {
        const f = manifest.frames[d.key];
        const fx = d.x * TILE + f.anchor[0] + d.offset[0];
        const fy = d.y * TILE + f.anchor[1] + d.offset[1];
        monitors.push(
          d.art.type === "image" && d.image
            ? { x: fx + d.image.dx, y: fy + d.image.dy, w: d.image.size, h: d.image.size }
            : { x: fx, y: fy, w: f.w, h: f.h },
        );
      }
    });
    seatBoxes.push({
      id: seat.id,
      code: seat.code,
      tileX: seat.x,
      tileY: seat.y,
      x: seat.x * TILE,
      y: seat.y * TILE,
      w: parts.box.w * TILE,
      h: parts.box.d * TILE,
      spotX: parts.spot.x * TILE + TILE / 2,
      headY: parts.spot.y * TILE,
      ...(shape.mode === "chair" && (seatDevices[seat.id]?.length ?? 0) > 0
        ? { devicesHere: true as const }
        : {}),
      ...(shape.mode === "desk" ? { standing: true as const } : {}),
    });
  }

  // F2: a sub-tile prop sorts with the blocking full-tile furniture under it, so it paints after that host.
  const hosts = items.filter((i) => !i.sub && i.layer === "furniture" && i.blocks);
  const sortRow = (i: Item) => {
    if (!i.sub) return i.y + i.d - 1;
    const rows = hosts
      .filter((h) => i.x >= h.x && i.x < h.x + h.w && i.y >= h.y && i.y < h.y + h.d)
      .map((h) => h.y + h.d - 1);
    return rows.length > 0 ? Math.max(...rows) : i.y;
  };
  const tier = (i: Item) => (i.under ? 0 : i.sub ? 2 : 1);
  const entries = items
    .map((item) => ({ item, row: item.hostRow ?? sortRow(item) }))
    .sort(
      (a, b) =>
        a.row - b.row ||
        tier(a.item) - tier(b.item) ||
        a.item.x - b.item.x ||
        byId(a.item.id, b.item.id),
    );

  /** Rest tiles of every occupied seat whose member has a pet, present or not, so a tile never shifts on a check-in (OQ-253). */
  const withPet =
    art.pets === true
      ? seatItems.filter((s) => seatViews[s.id]?.pet && seatViews[s.id]?.avatarSeed != null)
      : [];
  const petRests =
    withPet.length > 0
      ? seatPetRests(
          withPet.map((s) => ({
            seatId: s.id,
            memberId: seatViews[s.id].avatarSeed!,
            prefix: seatViews[s.id].pet!,
            x: s.chairX,
            y: s.chairY,
            dir: s.dir,
          })),
          walkGrid(layout, specs, art.shapes),
        )
      : {};
  const restOf = new Map(Object.entries(petRests));
  /** Static pets (reduced motion, idle off), drawn in the row-sorted furniture loop: behind the owner on a tie. */
  const petStatic: { row: number; ops: DrawOp[] }[] = [];
  const idlePets: PetRest[] = [];

  type Seated = { look: CharacterLook; ops: DrawOp[]; presence: DrawnPresence | undefined };
  const seated = new Map<string, Seated>();
  const pendingBehind = new Map<string, DrawOp[]>();
  for (const s of seatItems) {
    const view = seatViews[s.id] ?? EMPTY_VIEW;
    const presence = art.presence?.[s.id];
    if (view.avatarSeed === null) continue;
    const look = characterOfView(view, view.avatarSeed);
    const at = (pose: Pose) =>
      toFrameOps(characterOps(look, pose, manifest), s.chairX * TILE, s.chairY * TILE);
    const restOps = at(restPose({ dir: s.dir, pose: s.pose }));
    const box = seatBoxes.find((b) => b.id === s.id);
    if (box && restOps.length > 0) box.headY = Math.min(...restOps.map((o) => o.y));
    const charOps = art.waving?.has(s.id)
      ? at(
          wavingPose(
            restPose({ dir: s.dir, pose: s.pose }),
            look,
            manifest,
            { seq: 0, start: 0, reduced: true },
            0,
          ),
        )
      : restOps;
    if (presence === "away" || presence === "vacant") continue;
    seated.set(s.id, { look, ops: charOps, presence });
    const isIdle = art.idle === true && presence === "present";
    const rest = presence === "present" ? restOf.get(s.id) : undefined;
    if (rest) {
      if (isIdle) idlePets.push(rest);
      else if (art.hiddenPets?.has(rest.memberId)) {
        for (const op of staticPetOps(manifest, rest, box?.headY)) bounds = union(bounds, op);
      } else petStatic.push({ row: rest.tileY, ops: staticPetOps(manifest, rest, box?.headY) });
    }
    if (isIdle) {
      for (const op of charOps) bounds = union(bounds, op);
    } else if (s.dir === "s" && s.desk) pendingBehind.set(s.id, charOps);
  }

  const chairBase = new Map(seatItems.map((s) => [s.id, (s.chairY + 1) * TILE]));
  /** A static seated character hides what passes behind it, at its chair row. */
  const occludeSeated = (seatId: string, charOps: readonly DrawOp[]) => {
    if (art.depth !== true) return;
    for (const op of charOps) occluders.push({ baseY: chairBase.get(seatId)!, op });
  };

  let jukeboxBox: Rect | null = null;
  let kioskBox: Rect | null = null;
  let arenaBox: Rect | null = null;
  const emitItem = (item: Item, row: number) => {
    if (art.kiosk && item.key === KIOSK_KEY && !kioskBox) {
      kioskBox = { x: item.x * TILE, y: item.y * TILE, w: item.w * TILE, h: item.d * TILE };
    }
    if (art.arena && item.key === ARENA_KEY && !arenaBox) {
      arenaBox = { x: item.x * TILE, y: item.y * TILE, w: item.w * TILE, h: item.d * TILE };
    }
    if (art.jukebox && item.key === JUKEBOX_KEY && !jukeboxBox) {
      jukeboxBox = { x: item.x * TILE, y: item.y * TILE, w: item.w * TILE, h: item.d * TILE };
    }
    if (item.custom) {
      const { x, y } = { x: item.x * TILE, y: item.y * TILE };
      if (item.custom.type === "image") {
        const { src, version, w, h } = item.custom;
        emit({ type: "image", layer: item.layer, src, version, x, y: y + item.d * TILE - h, w, h });
      } else {
        emit({ type: "placeholder", layer: item.layer, x, y, w: item.w * TILE, h: item.d * TILE });
      }
      return;
    }
    if (REGISTRY[item.key].shadow) {
      emit({
        type: "shadow",
        layer: "shadow",
        x: item.x * TILE + 2,
        y: (item.y + item.d) * TILE - 1,
        w: item.w * TILE - 4,
        h: 4,
      });
    }
    if (item.image) {
      const f = manifest.frames[item.key];
      const { src, version, size, dx, dy } = item.image;
      emit({
        type: "image",
        layer: item.layer,
        src,
        version,
        x: item.x * TILE + f.anchor[0] + item.offset[0] + dx,
        y: item.y * TILE + f.anchor[1] + item.offset[1] + dy,
        w: size,
        h: size,
      });
    } else {
      // GAM-21: a busy machine shows its opponent; an atlas without that frame keeps the free one.
      const screen =
        item.key === TUG_MACHINE_KEY ? art.tugScreens?.get(`${item.x},${item.y}`) : undefined;
      const busy = screen && tugMachineBusyKey(screen);
      const key = busy && manifest.frames[busy] ? busy : item.key;
      const op = frameOp(item.layer, key, item.x, item.y, item.offset);
      if (!op) return;
      emit(op);
      // "over" frames (steam) ride on the overlay canvas; `replace` waits for GAME-009.1.
      const anim = art.ambient ? manifest.frames[item.key].anim : undefined;
      if (anim?.mode === "over" && anim.frames.every((k) => manifest.frames[k])) {
        ambient.push({
          kind: "frames",
          id: item.id,
          seed: fnv1a(item.id),
          ms: anim.ms,
          n: anim.frames.length,
          keys: anim.frames,
          x: op.x + (anim.offset?.[0] ?? 0),
          y: op.y + (anim.offset?.[1] ?? 0),
          baseY: (row + 1) * TILE,
        });
      }
    }
  };

  petStatic.sort((a, b) => a.row - b.row);
  const emitPets = (before: number) => {
    while (petStatic.length > 0 && petStatic[0].row < before) {
      const p = petStatic.shift()!;
      for (const op of p.ops) {
        emit(op);
        furnitureRank.add(op);
        standing.push({ i: ops.length - 1, baseY: (p.row + 1) * TILE, op });
        if (art.depth === true) occluders.push({ baseY: (p.row + 1) * TILE, op });
      }
    }
  };

  // BUG-045: a sittable item's depth line is under its first (top) sit row, so a sitter on any of its spots is in front.
  const sitLineRow = new Map<string, number>();
  for (const fx of layout.fixtures) {
    const spec = specs(fx.sprite);
    if (spec === null || !spec.rotations.includes(fx.rotation)) continue;
    const fp = footprintOfSpec(spec, fx.rotation);
    const spots = sitSpotsOf(spec.libraryKey, fx.x, fx.y, fp[0], fp[1], fx.rotation);
    if (spots.length > 0) sitLineRow.set(fx.id, Math.min(...spots.map((s) => s.y)));
  }

  for (const { item, row } of entries) {
    emitPets(row);
    const group = deskGroup.get(item.id);
    const behind = group === undefined ? undefined : pendingBehind.get(group);
    if (behind) {
      // A seat facing south: the character is drawn before its desk, so the desk hides the legs.
      for (const op of behind) {
        emit(op);
        furnitureRank.add(op);
        behindDesk.push({ op, baseY: chairBase.get(group!)! + 1, item });
      }
      occludeSeated(group!, behind);
      pendingBehind.delete(group!);
    }
    const from = ops.length;
    emitItem(item, row);
    const baseY = ((sitLineRow.get(item.id) ?? row) + 1) * TILE;
    for (let i = from; i < ops.length; i++) {
      const op = ops[i];
      if (op.layer === "furniture" || op.layer === "wall") {
        standing.push({ i, baseY, op, item });
      }
      if (art.depth !== true) continue;
      if (op.layer !== "floor" && op.layer !== "shadow" && op.layer !== "overlay") {
        occluders.push({ baseY, op });
      }
    }
    if (group !== undefined) {
      const list = groupOps.get(group) ?? [];
      list.push(...ops.slice(from).filter((o) => o.type !== "shadow"));
      groupOps.set(group, list);
    }
  }

  emitPets(Infinity);

  const furnitureEnd = ops.length;
  const split = splitStanding(standing, seatItems);
  const staticSitters: StaticSitter[] = [];
  for (const s of seatItems) {
    const view = seatViews[s.id] ?? EMPTY_VIEW;
    const c = seated.get(s.id);
    if (c) {
      if (art.idle === true && c.presence === "present") {
        idle.push({
          seatId: s.id,
          seed: fnv1a(view.avatarSeed!),
          look: c.look,
          mode: s.mode,
          dir: s.dir,
          x: s.chairX * TILE,
          y: s.chairY * TILE,
          mask: [
            ...(s.dir === "s" && s.desk ? (groupOps.get(s.id) ?? []) : []),
            ...coveringOps(split.others, s, TILE, c.ops, IDLE_REACH).map((o) => o.op),
          ],
        });
      } else if (!c.ops.some((o) => furnitureRank.has(o))) {
        for (const op of c.ops) emit(op);
        occludeSeated(s.id, c.ops);
        staticSitters.push({ seat: s, ops: c.ops, at: null });
      } else {
        staticSitters.push({ seat: s, ops: c.ops, at: ops.indexOf(c.ops[c.ops.length - 1]) });
      }
    }
    // Monitor on: a seated present member, or a vacant seat (present member off-seat) with a character to show.
    const on = c
      ? c.presence === "present"
      : art.presence?.[s.id] === "vacant" && view.avatarSeed !== null;
    if (on) {
      const avatar = facingView(s.dir);
      s.monitors.forEach((m, i) => {
        const rect = screenRect(m, avatar);
        emit({ type: "screen", layer: "overlay", ...rect });
        if (art.ambient) {
          const id = `${s.id}:screen:${i}`;
          ambient.push({
            kind: "pulse",
            id,
            seed: fnv1a(id),
            ms: 500,
            n: 2,
            baseY: s.deskBase,
            ...rect,
          });
        }
      });
    }
    if (view.state === "mine") {
      const outline: DrawOp = {
        type: "outline",
        layer: "overlay",
        x: s.x * TILE,
        y: s.y * TILE,
        w: s.footprint[0] * TILE,
        h: s.footprint[1] * TILE,
      };
      emit(outline);
      top.push(outline);
    }
    for (const o of overlayFor(view.state, s.footprint)) {
      const [bx, by] = o.target === "chair" ? [s.chairX, s.chairY] : [s.x, s.y];
      const op = frameOp("overlay", o.key, bx + o.tile[0], by + o.tile[1], o.offset);
      if (!op) continue;
      emit(op);
      top.push(op);
    }
  }

  if (art.jukebox?.playing && jukeboxBox) {
    const lit: Rect = { ...(jukeboxBox as Rect), h: TILE };
    emit({ type: "screen", layer: "overlay", ...lit });
    if (art.ambient) {
      const id = "jukebox:playing";
      ambient.push({
        kind: "pulse",
        id,
        seed: fnv1a(id),
        ms: 500,
        n: 2,
        baseY: (jukeboxBox as Rect).y + (jukeboxBox as Rect).h,
        ...lit,
      });
    }
  }

  const furnitureAt = manifest.layers.indexOf("furniture");
  const placed = placeSitters(staticSitters, split, TILE, furnitureEnd);
  const rank = (op: DrawOp) =>
    furnitureRank.has(op) || placed.has(op) ? furnitureAt : manifest.layers.indexOf(op.layer);
  const sorted = ops
    .map((op, i) => ({ op, i, key: placed.get(op)?.key ?? i, row: placed.get(op)?.row ?? 0 }))
    .sort((a, b) => rank(a.op) - rank(b.op) || a.key - b.key || a.row - b.row || a.i - b.i)
    .map((e) => e.op);
  if (placed.size > 0) {
    // Furniture, walls and the characters behind their desks, in the order they had without `placed`.
    const tier = (op: DrawOp) =>
      furnitureRank.has(op) ? furnitureAt : manifest.layers.indexOf(op.layer);
    const at = new Map(ops.map((op, i) => [op, i]));
    const chain = [...standing, ...behindDesk].sort(
      (a, b) => tier(a.op) - tier(b.op) || at.get(a.op)! - at.get(b.op)!,
    );
    keepOrder(sorted, chain);
  }

  return {
    ops: sorted,
    bounds,
    seats: seatOrder(seatBoxes),
    unknown,
    ...(art.idle ? { idle } : {}),
    ...(art.ambient ? { ambient } : {}),
    ...(art.pets && art.idle ? { pets: idlePets } : {}),
    ...(withPet.length > 0 ? { petRests } : {}),
    ...(art.depth ? { occluders, top } : {}),
    ...(art.jukebox ? { jukebox: jukeboxBox } : {}),
    ...(art.kiosk ? { kiosk: kioskBox } : {}),
    ...(art.arena ? { arena: arenaBox } : {}),
  };
}
