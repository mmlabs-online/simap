import type { SeatShape } from "@/lib/seat-sets/shape";
import type {
  DeskSlot,
  ExistingSeat,
  MinimumDesks,
  SeatClass,
  SeatMapping,
  SeatRefOut,
} from "./types";

const CLASSES: readonly SeatClass[] = ["desk", "chair"];

/** Geometry class: a seat with a desk (desk_chair, desk) or a chair-only seat; a seat never changes class. */
export const seatClassOf = (shape: SeatShape): SeatClass =>
  shape.mode === "chair" ? "chair" : "desk";

/** D113: a seat with a device or a pending request is never deleted (SEA-01). */
export const isProtected = (seat: ExistingSeat): boolean =>
  seat.hasDevice || seat.hasPendingRequest;

const bySeq = (a: ExistingSeat, b: ExistingSeat) =>
  a.seq - b.seq || (a.id < b.id ? -1 : a.id > b.id ? 1 : 0);

const toOut = (s: ExistingSeat): SeatRefOut => ({ id: s.id, code: s.code, set: s.set });

const counts = (desk: number, chair: number): MinimumDesks => ({
  desk,
  chair,
  total: desk + chair,
});

/** Per class, the number of protected seats: the plan needs at least that many desks of that class (Q1 reading a). */
export function minimumDeskCount(seats: readonly ExistingSeat[]): MinimumDesks {
  const n = (c: SeatClass) =>
    seats.filter((s) => isProtected(s) && seatClassOf(s.set) === c).length;
  return counts(n("desk"), n("chair"));
}

/**
 * D113 seat reuse, per geometry class, reading (a) of "the draft must have at least that many desks":
 * the kept seats are every protected seat plus the earliest other seats, up to the class's slot count. They take the
 * slots in sequence order; slots left over are new seats; unprotected seats not kept are removed; protected seats
 * without a slot are `unplaced` (nothing protected is ever removed). A reused seat keeps its own set. Inputs are
 * not changed.
 */
export function mapSeats(slots: readonly DeskSlot[], seats: readonly ExistingSeat[]): SeatMapping {
  const assigned = new Map<string, SeatRefOut | null>();
  const removed: SeatRefOut[] = [];
  const unplaced: SeatRefOut[] = [];
  const short = { desk: 0, chair: 0 };
  for (const cls of CLASSES) {
    const mine = seats.filter((s) => seatClassOf(s.set) === cls).sort(bySeq);
    const mySlots = slots.filter((s) => s.seatClass === cls);
    const prot = mine.filter(isProtected);
    const free = mine.filter((s) => !isProtected(s));
    const keptProt = prot.slice(0, mySlots.length);
    const keptFree = free.slice(0, Math.max(0, mySlots.length - keptProt.length));
    const kept = [...keptProt, ...keptFree].sort(bySeq);
    mySlots.forEach((slot, i) => assigned.set(slot.slotKey, kept[i] ? toOut(kept[i]) : null));
    removed.push(...free.slice(keptFree.length).map(toOut));
    unplaced.push(...prot.slice(keptProt.length).map(toOut));
    short[cls] = prot.length - keptProt.length;
  }
  return {
    assigned: slots.map((s) => ({ slotKey: s.slotKey, seat: assigned.get(s.slotKey) ?? null })),
    removed,
    unplaced,
    shortBy: short.desk + short.chair > 0 ? counts(short.desk, short.chair) : null,
  };
}
