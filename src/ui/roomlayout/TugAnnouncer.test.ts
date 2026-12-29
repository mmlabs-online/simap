import { afterEach, describe, expect, it, vi } from "vitest";
import { hooks, render, unmount } from "@/test/hook-harness";
import type { TugMapWin } from "@/lib/tug/map-scene";

vi.mock("react", async () => (await import("@/test/hook-harness")).hookReact);

import { TugAnnouncer } from "./TugMachines";

const win = (memberId: string, name: string, at = "a"): TugMapWin => ({
  x: 1,
  y: 2,
  memberId,
  name,
  opponent: "buffalo",
  at,
});
const said = (wins: TugMapWin[]) => {
  render(() => TugAnnouncer({ wins }));
  return (hooks.result as { props: { children: string } }).props.children;
};

afterEach(unmount);

describe("TugAnnouncer", () => {
  it("does not announce the wins present at first load", () => {
    expect(said([win("m", "Lan")])).toBe("");
    expect(said([win("m", "Lan")])).toBe("");
  });

  it("announces a new win once, not again on a re-read, and clears when it is gone", () => {
    expect(said([])).toBe("");
    expect(said([win("m", "Lan")])).toBe("Lan beat the buffalo!");
    expect(said([win("m", "Lan")])).toBe("Lan beat the buffalo!");
    expect(said([])).toBe("");
    expect(said([win("m", "Lan")])).toBe("");
    expect(said([win("m", "Lan", "b")])).toBe("Lan beat the buffalo!");
  });
});
