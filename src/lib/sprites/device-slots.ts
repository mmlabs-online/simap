import { ALLOW_UP, PC_REACH, baseStrip, type Box } from "./desk-top";
import { deviceFrameKey } from "./device-sprites";
import type { SeatDevice, SeatDeviceType } from "./layout";
import type { Direction } from "./types";

/** D61/D62: how a seat's devices are drawn on its desk. Code-defined for now; SIM-036 makes the table data. */
export type DeviceKind = "monitor" | "laptop" | "pc" | "phone" | "other";

/** A slot in the desk's own frame: tile index `u` from the occupant's left, `du` px to their right, `dv` px to the desk's back. */
export type Slot = { u: number; du: number; dv: number; under: boolean };

/** Base sprite key per kind; monitor and laptop are directional and follow the desk. */
export const DEVICE_SPRITE: Record<DeviceKind, string> = {
  monitor: "device.monitor",
  laptop: "device.laptop",
  pc: "device.pc",
  phone: "device.phone",
  other: "device.other",
};

const DIRECTIONAL: Record<DeviceKind, boolean> = {
  monitor: true,
  laptop: true,
  pc: false,
  phone: false,
  other: false,
};

/** Slot of each device kind, in the desk's own frame. `placeDevices` reads them as the preferred position along the occupant's right (BUG-014); the Device types preview draws them directly. Order within a kind is the API order (primary first). */
export const SLOTS: Record<DeviceKind, Slot[]> = {
  monitor: [
    { u: 1, du: -4, dv: 8, under: false },
    { u: 0, du: 4, dv: 8, under: false },
  ],
  laptop: [
    { u: 0, du: 6, dv: 0, under: false },
    { u: 1, du: -6, dv: 0, under: false },
  ],
  pc: [
    { u: 1, du: 6, dv: -6, under: true },
    { u: 0, du: -6, dv: -6, under: true },
  ],
  phone: [
    { u: 0, du: -8, dv: -2, under: false },
    { u: 1, du: 8, dv: -2, under: false },
  ],
  other: [
    { u: 0, du: -2, dv: 4, under: false },
    { u: 1, du: 2, dv: -4, under: false },
  ],
};

/** D62 A3: a device with no room left is stacked on the kind's last placed device, shifted by this many screen px per extra device. */
export const STACK: [number, number] = [3, -3];
export const MAX_PER_KIND = 4;

const KINDS: Record<string, DeviceKind> = {
  pc: "pc",
  laptop: "laptop",
  monitor: "monitor",
  "ip phone": "phone",
};

/** D37 type names, trimmed, lowercased and with runs of spaces collapsed; anything else is `other`. */
export function deviceKind(type: string): DeviceKind {
  const norm = type.trim().toLowerCase().replace(/\s+/g, " ");
  return Object.hasOwn(KINDS, norm) ? KINDS[norm] : "other";
}

/** What is drawn for a device: the built-in sprite of its kind, the square placeholder, a picked package sprite family (D66), or the catalog image (24-100 px, drawn scaled into the square box of its slot kind, `IMAGE_BOX`, D68). */
export type DeviceArt =
  | { type: "sprite" }
  | { type: "placeholder" }
  | { type: "packageSprite"; family: string }
  | { type: "image"; typeId: string; version: number };

/** A device with its slot kind and art resolved. */
export type ResolvedDevice = { kind: DeviceKind; art: DeviceArt };

/** D61: the slot comes from the catalog type, never from the name. `deviceType` undefined (no catalog info) keeps the name-based kind. */
export function resolveDeviceArt(
  device: SeatDevice,
  imageReady: (t: SeatDeviceType) => boolean,
): ResolvedDevice {
  const t = device.deviceType;
  if (t === undefined) {
    return {
      kind: device.type === null ? "other" : deviceKind(device.type),
      art: { type: "sprite" },
    };
  }
  if (t === null) return { kind: "other", art: { type: "placeholder" } };
  if (!t.hasImage) {
    return {
      kind: t.slot,
      art: t.sprite !== null ? { type: "packageSprite", family: t.sprite } : { type: "sprite" },
    };
  }
  if (!imageReady(t)) return { kind: t.slot, art: { type: "placeholder" } };
  return { kind: t.slot, art: { type: "image", typeId: t.id, version: t.imageVersion } };
}

export type DevicePlacement = {
  kind: DeviceKind;
  art: DeviceArt;
  /** Frame key (directional kinds carry the desk's direction). */
  key: string;
  /** Tile the frame is anchored on (the desk's tile). */
  x: number;
  y: number;
  /** Pixel offset from that tile's frame position, in screen space. */
  offset: [number, number];
  under: boolean;
  /** D62 A3: no room was left on the tabletop, so the device is stacked on its kind's last placed one. */
  stacked: boolean;
  /** Catalog image only: its square box (`size`) and top-left (`dx`, `dy`) relative to the frame's top-left. */
  image?: { size: number; dx: number; dy: number };
};

/** Where devices may stand, in room px (BUG-014): the tabletop, the band under it (PC) and the desk's drawn box. */
export type DeskGeometry = {
  top: Box;
  under: Box;
  desk: Box;
  /** Boxes a PC must not overlap (the seat's spot tile and the chair's drawn box). */
  avoid: Box[];
  frame: (key: string) => { w: number; h: number; anchor: [number, number] } | undefined;
};

// Screen-space unit vectors toward the occupant's right and toward the desk's back, per desk direction.
const AXES: Record<Direction, { right: [number, number]; back: [number, number] }> = {
  s: { right: [1, 0], back: [0, -1] },
  n: { right: [-1, 0], back: [0, 1] },
  e: { right: [0, -1], back: [-1, 0] },
  w: { right: [0, 1], back: [1, 0] },
};

const TILE = 32;
/** The square box a catalog image is drawn in, per slot kind, centred on the kind's frame. D68 images are square, 24-100 px, so no box is above 24: always a downscale, never an upscale. */
export const IMAGE_BOX: Record<DeviceKind, number> = {
  monitor: 24,
  laptop: 20,
  pc: 16,
  phone: 12,
  other: 14,
};
/** Order in which kinds claim room: the ones with the strictest place first. */
const ORDER: DeviceKind[] = ["monitor", "laptop", "phone", "other", "pc"];
/** Preferred depth per kind: 0 = the occupant's edge, 1 = the back edge. */
const DEPTH: Record<DeviceKind, number> = { monitor: 1, laptop: 0, phone: 0, other: 0.5, pc: 0 };

const clamp = (v: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, v));
const hit = (a: Box, b: Box) =>
  a.x < b.x + b.w && b.x < a.x + a.w && a.y < b.y + b.h && b.y < a.y + a.h;

/** The strip centre on one screen axis: `f` of the way along the zone in direction `sign` (`edge`: along the range the strip can centre in, so 0 and 1 sit flush). */
function along(
  start: number,
  len: number,
  size: number,
  f: number,
  sign: number,
  edge: boolean,
): number {
  const g = sign > 0 ? f : 1 - f;
  const lo = start + size / 2;
  const hi = start + len - size / 2;
  if (hi < lo) return start + len / 2;
  return clamp(edge ? lo + (hi - lo) * g : start + len * g, lo, hi);
}

type Entry = {
  index: number;
  kind: DeviceKind;
  art: DeviceArt;
  key: string;
  under: boolean;
  nth: number;
  frame: ReturnType<DeskGeometry["frame"]>;
};

/**
 * Where each device of a desk is drawn, in the given order (primary first). Devices past the cap are dropped.
 * Screen-space layout (BUG-014): every device's base strip (`baseStrip`) lies on the tabletop (a PC: in the band under it),
 * strips do not overlap, and each kind stands where it belongs (monitors at the back edge, laptop and phone at the
 * occupant's edge). A device with no room left is stacked per D62 A3; `deviceOverflow` counts those and the dropped ones.
 */
export function placeDevices(
  desk: { x: number; y: number },
  footprint: readonly [number, number],
  dir: Direction,
  types: readonly (string | ResolvedDevice)[],
  geo: DeskGeometry,
): DevicePlacement[] {
  const long = Math.max(footprint[0], footprint[1]);
  const { right, back } = AXES[dir];
  const seen: Record<DeviceKind, number> = { monitor: 0, laptop: 0, pc: 0, phone: 0, other: 0 };
  const entries: Entry[] = [];
  types.forEach((type, index) => {
    const { kind, art }: ResolvedDevice =
      typeof type === "string" ? { kind: deviceKind(type), art: { type: "sprite" } } : type;
    const nth = seen[kind]++;
    if (nth >= MAX_PER_KIND) return;
    const key =
      art.type === "placeholder"
        ? DEVICE_SPRITE.other
        : ((art.type === "packageSprite" ? deviceFrameKey(art.family, dir) : null) ??
          (DIRECTIONAL[kind] ? `${DEVICE_SPRITE[kind]}.${dir}` : DEVICE_SPRITE[kind]));
    entries.push({
      index,
      kind,
      art,
      key,
      under: SLOTS[kind][0].under,
      nth,
      frame: geo.frame(key),
    });
  });
  const kept = (kind: DeviceKind) => Math.min(seen[kind], MAX_PER_KIND);

  const result = new Map<
    Entry,
    {
      at?: { x: number; y: number };
      stacked: boolean;
      f?: NonNullable<Entry["frame"]>;
      s?: Box;
      bx?: number;
      by?: number;
      size?: number;
    }
  >();
  const placed: { top: Box[]; under: Box[] } = { top: [], under: [] };
  const last = new Map<DeviceKind, { x: number; y: number }>();
  const stackedOf: Record<DeviceKind, number> = {
    monitor: 0,
    laptop: 0,
    pc: 0,
    phone: 0,
    other: 0,
  };
  const order = [...entries].sort(
    (a, b) => ORDER.indexOf(a.kind) - ORDER.indexOf(b.kind) || a.index - b.index,
  );
  for (const e of order) {
    const f = e.frame;
    if (!f) {
      result.set(e, { stacked: false });
      continue;
    }
    const image = e.art.type === "image";
    const size = IMAGE_BOX[e.kind];
    const box: Box = {
      x: 0,
      y: 0,
      w: image ? size : f.w,
      h: image ? size : f.h,
    };
    const bx = image ? Math.floor((f.w - size) / 2) : 0;
    const by = image ? Math.floor((f.h - size) / 2) : 0;
    const s = baseStrip(box);
    const zone = e.under ? geo.under : geo.top;
    const list = e.under ? placed.under : placed.top;

    // Preferred strip centre.
    const slots = SLOTS[e.kind];
    const slot = slots[Math.min(e.nth, slots.length - 1)];
    const total = kept(e.kind);
    // Monitors stand side by side around the middle of the edge, the first one on the occupant's right (D61).
    const fRight =
      e.kind === "monitor"
        ? 0.5
        : clamp((Math.min(slot.u, long - 1) + 0.5) / long + slot.du / (TILE * long), 0, 1);
    const spread =
      e.kind === "monitor" ? ((total - 1) / 2 - e.nth) * (right[0] !== 0 ? s.w : s.h) : 0;
    const fBack = DEPTH[e.kind];
    const alongX = (fr: number, sign: number, edge: boolean) =>
      along(zone.x, zone.w, s.w, fr, sign, edge);
    const alongY = (fr: number, sign: number, edge: boolean) =>
      along(zone.y, zone.h, s.h, fr, sign, edge);
    let px: number;
    let py: number;
    if (e.kind === "pc") {
      // Next to the desk's drawn edge on the occupant's side.
      if (right[0] !== 0) {
        px = alongX(fRight, right[0], false);
        py = alongY(back[1] > 0 ? 1 : 0, 1, true);
      } else {
        py = alongY(fRight, right[1], false);
        px = alongX(back[0] < 0 ? 0 : 1, 1, true);
      }
    } else if (right[0] !== 0) {
      px = alongX(fRight, right[0], false);
      py = alongY(fBack, back[1], true);
    } else {
      py = alongY(fRight, right[1], false);
      px = alongX(fBack, back[0], true);
    }
    px += right[0] * spread;
    py += right[1] * spread;

    // Strip top-left range: the strip in the zone and the whole box inside the desk's drawn width.
    // A PC stands outside the desk, so only the other kinds are held to the desk's width and may rise at most ALLOW_UP above it.
    const x0 = e.kind === "pc" ? zone.x : Math.max(zone.x, geo.desk.x + s.x);
    const x1 =
      e.kind === "pc"
        ? zone.x + zone.w - s.w
        : Math.min(zone.x + zone.w - s.w, geo.desk.x + geo.desk.w - box.w + s.x);
    const y0 = e.kind === "pc" ? zone.y : Math.max(zone.y, geo.desk.y - ALLOW_UP + s.y);
    const y1 = zone.y + zone.h - s.h;
    const search = (x0: number, x1: number, y0: number, y1: number, avoid: readonly Box[]) => {
      let found: { x: number; y: number } | null = null;
      let foundD = Infinity;
      for (let y = y0; y <= y1; y++) {
        for (let x = x0; x <= x1; x++) {
          const d = (x + s.w / 2 - px) ** 2 + (y + s.h / 2 - py) ** 2;
          if (d >= foundD) continue;
          const cand: Box = { x, y, w: s.w, h: s.h };
          if (list.some((o) => hit(o, cand))) continue;
          // The whole drawn box (not just its base strip) stays clear of `avoid`.
          const drawnBox: Box = { x: x - s.x, y: y - s.y, w: box.w, h: box.h };
          if (avoid.some((o) => hit(o, drawnBox))) continue;
          found = { x, y };
          foundD = d;
        }
      }
      return found;
    };
    let best = search(x0, x1, y0, y1, e.kind === "pc" ? geo.avoid : []);
    if (!best && e.kind === "pc") {
      // Second zone: the band just below the desk's drawn bottom (a PC on the occupant side may be blocked by the chair).
      const inset = Math.min(2, Math.floor((geo.desk.w - 1) / 2));
      const below: Box = {
        x: geo.desk.x + inset,
        y: geo.desk.y + geo.desk.h,
        w: Math.max(1, geo.desk.w - 2 * inset),
        h: PC_REACH,
      };
      best = search(below.x, below.x + below.w - s.w, below.y, below.y + below.h - s.h, geo.avoid);
    }

    let stripAt: { x: number; y: number };
    if (best) {
      stripAt = best;
      list.push({ x: best.x, y: best.y, w: s.w, h: s.h });
      last.set(e.kind, best);
    } else {
      const from = last.get(e.kind) ?? { x: Math.round(px - s.w / 2), y: Math.round(py - s.h / 2) };
      const k = ++stackedOf[e.kind];
      stripAt = {
        x: clamp(from.x + k * STACK[0], zone.x, Math.max(zone.x, zone.x + zone.w - s.w)),
        y: clamp(from.y + k * STACK[1], zone.y, Math.max(zone.y, zone.y + zone.h - s.h)),
      };
    }
    result.set(e, { at: stripAt, stacked: best === null, f, s, bx, by, size: image ? size : 0 });
  }

  // Monitor 1 stands on the occupant's right (D61): the search may have crowded it to the other side (ALLOW_UP bound), so
  // hand the placed (not stacked) monitor spots out right to left, when the monitors are the same size.
  const spots = entries.filter(
    (e) => e.kind === "monitor" && result.get(e)!.f && !result.get(e)!.stacked,
  );
  if (
    spots.length > 1 &&
    spots.every(
      (e) =>
        result.get(e)!.s!.w === result.get(spots[0])!.s!.w &&
        result.get(e)!.s!.h === result.get(spots[0])!.s!.h,
    )
  ) {
    const rank = (at: { x: number; y: number }) => at.x * right[0] + at.y * right[1];
    const sorted = spots.map((e) => result.get(e)!.at!).sort((a, b) => rank(b) - rank(a));
    spots.sort((a, b) => a.nth - b.nth).forEach((e, i) => (result.get(e)!.at = sorted[i]));
  }

  const offsetOf = (e: Entry): [number, number] => {
    const r = result.get(e)!;
    if (!r.f || !r.at) return [0, 0];
    // Strip -> box -> frame top-left -> offset from the desk tile's frame position.
    const frameX = r.at.x - r.s!.x - r.bx!;
    const frameY = r.at.y - r.s!.y - r.by!;
    return [frameX - (desk.x * TILE + r.f.anchor[0]), frameY - (desk.y * TILE + r.f.anchor[1])];
  };

  return entries.map((e) => {
    const r = result.get(e)!;
    return {
      kind: e.kind,
      art: e.art,
      key: e.key,
      x: desk.x,
      y: desk.y,
      offset: offsetOf(e),
      under: e.under,
      stacked: r.stacked,
      ...(r.f && r.size ? { image: { size: r.size, dx: r.bx!, dy: r.by! } } : {}),
    };
  });
}

/** D62 A3: how many of `inputCount` devices did not get their own room on the tabletop (stacked or dropped past the cap). */
export function deviceOverflow(inputCount: number, placements: readonly DevicePlacement[]): number {
  return inputCount - placements.length + placements.filter((p) => p.stacked).length;
}
