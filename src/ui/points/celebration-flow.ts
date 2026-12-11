import type { CelebrationResult } from "@/lib/points/celebration";

/** A result to celebrate, with the marker it was based on and the cutoff text for the lines. */
export type Celebrate = Extract<CelebrationResult, { kind: "celebrate" }> & {
  markerId: string | null;
  cutoff: string | null;
};

export type FlowState = {
  /** The header balance the tab last saw; null until the first value. */
  lastBalance: number | null;
  inFlight: boolean;
  /** A check was requested while one was running: run one more after it. */
  again: boolean;
  pending: Celebrate | null;
  open: Celebrate | null;
};

export type FlowEvent =
  | { type: "mount" }
  | { type: "ownCheckIn" }
  | { type: "balance"; value: number | null }
  | { type: "checked"; celebrate: Celebrate | null }
  | { type: "failed" }
  | { type: "opened" }
  | { type: "closed" }
  | { type: "dropped" };

export const initialFlow: FlowState = {
  lastBalance: null,
  inFlight: false,
  again: false,
  pending: null,
  open: null,
};

const request = (s: FlowState): { state: FlowState; check: boolean } =>
  s.inFlight
    ? { state: { ...s, again: true }, check: false }
    : { state: { ...s, inFlight: true }, check: true };

/** PTS-14 triggers as a pure reducer: `check` says "start one history check now". */
export function flowStep(s: FlowState, e: FlowEvent): { state: FlowState; check: boolean } {
  switch (e.type) {
    case "mount":
    case "ownCheckIn":
      return request(s);
    case "balance": {
      if (e.value === null) return { state: s, check: false };
      const rose = s.lastBalance !== null && e.value > s.lastBalance;
      const next = { ...s, lastBalance: e.value };
      return rose ? request(next) : { state: next, check: false };
    }
    case "checked": {
      const next: FlowState = {
        ...s,
        inFlight: false,
        again: false,
        pending: e.celebrate ?? s.pending,
      };
      return s.again
        ? { state: { ...next, inFlight: true }, check: true }
        : { state: next, check: false };
    }
    case "failed":
      return { state: { ...s, inFlight: false, again: false }, check: false };
    case "opened":
      return { state: { ...s, open: s.pending, pending: null }, check: false };
    case "closed":
      return { state: { ...s, open: null }, check: false };
    case "dropped":
      return { state: { ...s, pending: null }, check: false };
  }
}
