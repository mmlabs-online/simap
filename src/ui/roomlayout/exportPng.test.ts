import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { Atlas } from "./loadAtlas";
import type { DrawList } from "@/lib/sprites/placement";

const paintExport = vi.fn();
vi.mock("./paint", () => ({ paintExport: (...a: unknown[]) => paintExport(...a) }));

import { downloadRoomPng } from "./exportPng";

const atlas = {} as Atlas;
const listOf = (w: number, h: number) => ({ bounds: { w, h } }) as unknown as DrawList;

let toBlob: ReturnType<typeof vi.fn>;
let anchor: {
  href: string;
  download: string;
  click: ReturnType<typeof vi.fn>;
  remove: ReturnType<typeof vi.fn>;
};
let createElement: ReturnType<typeof vi.fn>;
let revoke: ReturnType<typeof vi.fn>;

beforeEach(() => {
  vi.useFakeTimers();
  paintExport.mockReset().mockReturnValue(true);
  toBlob = vi.fn((cb: (b: Blob | null) => void) => cb(new Blob(["x"], { type: "image/png" })));
  anchor = { href: "", download: "", click: vi.fn(), remove: vi.fn() };
  createElement = vi.fn((tag: string) => (tag === "canvas" ? { toBlob } : anchor));
  revoke = vi.fn();
  vi.stubGlobal("document", { createElement, body: { appendChild: vi.fn() } });
  vi.stubGlobal("URL", { createObjectURL: vi.fn(() => "blob:x"), revokeObjectURL: revoke });
});
afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

describe("downloadRoomPng", () => {
  it("downloads <code>.png and revokes the URL after the timer", async () => {
    expect(await downloadRoomPng("A-101", atlas, listOf(100, 100), {})).toBe("ok");
    expect(anchor.download).toBe("A-101.png");
    expect(anchor.click).toHaveBeenCalledTimes(1);
    expect(toBlob.mock.calls[0]?.[1]).toBe("image/png");
    expect(revoke).not.toHaveBeenCalled();
    vi.runAllTimers();
    expect(revoke).toHaveBeenCalledWith("blob:x");
  });

  it("fails without a click when toBlob gives null", async () => {
    toBlob.mockImplementation((cb: (b: Blob | null) => void) => cb(null));
    expect(await downloadRoomPng("A-101", atlas, listOf(100, 100), {})).toBe("failed");
    expect(anchor.click).not.toHaveBeenCalled();
  });

  it("fails when toBlob throws a SecurityError", async () => {
    toBlob.mockImplementation(() => {
      throw new Error("SecurityError");
    });
    expect(await downloadRoomPng("A-101", atlas, listOf(100, 100), {})).toBe("failed");
    expect(anchor.click).not.toHaveBeenCalled();
  });

  it("fails without creating a canvas when the bounds are too large", async () => {
    expect(await downloadRoomPng("A-101", atlas, listOf(1e7, 1e7), {})).toBe("failed");
    expect(createElement).not.toHaveBeenCalled();
  });
});
