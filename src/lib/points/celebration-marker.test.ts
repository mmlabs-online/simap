import { describe, expect, it } from "vitest";
import {
  celebrationMarkerKey,
  readCelebrationMarker,
  writeCelebrationMarker,
} from "./celebration-marker";

function memory() {
  const m = new Map<string, string>();
  return {
    m,
    s: {
      getItem: (k: string) => m.get(k) ?? null,
      setItem: (k: string, v: string) => void m.set(k, v),
      removeItem: (k: string) => void m.delete(k),
    },
  };
}
const blocked = () => {
  throw new Error("blocked");
};

describe("celebration marker", () => {
  it("key per sub and org, lowercased", () => {
    expect(celebrationMarkerKey("SUB-1", "ORG-A")).toBe("simap.cookie-celebrated:sub-1:org-a");
  });
  it("none / id / unavailable", () => {
    const { s } = memory();
    expect(readCelebrationMarker(() => s, "u", "o")).toEqual({ kind: "none" });
    expect(writeCelebrationMarker(() => s, "u", "o", "row-1")).toBe(true);
    expect(readCelebrationMarker(() => s, "u", "o")).toEqual({ kind: "id", id: "row-1" });
    expect(readCelebrationMarker(blocked, "u", "o")).toEqual({ kind: "unavailable" });
    expect(readCelebrationMarker(() => ({ ...s, getItem: blocked }), "u", "o")).toEqual({
      kind: "unavailable",
    });
    expect(readCelebrationMarker(() => ({ ...s, setItem: blocked }), "u", "o")).toEqual({
      kind: "unavailable",
    });
  });
  it("garbage value is none", () => {
    const { s, m } = memory();
    m.set(celebrationMarkerKey("u", "o"), "");
    expect(readCelebrationMarker(() => s, "u", "o")).toEqual({ kind: "none" });
    m.set(celebrationMarkerKey("u", "o"), "x".repeat(65));
    expect(readCelebrationMarker(() => s, "u", "o")).toEqual({ kind: "none" });
  });
  it("write true / false", () => {
    const { s } = memory();
    expect(writeCelebrationMarker(() => s, "u", "o", "a")).toBe(true);
    expect(writeCelebrationMarker(blocked, "u", "o", "a")).toBe(false);
    expect(writeCelebrationMarker(() => ({ setItem: blocked }), "u", "o", "a")).toBe(false);
  });
  it("isolation between (sub, org) pairs", () => {
    const { s } = memory();
    writeCelebrationMarker(() => s, "u1", "o1", "a");
    expect(readCelebrationMarker(() => s, "u1", "o2")).toEqual({ kind: "none" });
    expect(readCelebrationMarker(() => s, "u2", "o1")).toEqual({ kind: "none" });
    expect(readCelebrationMarker(() => s, "U1", "O1")).toEqual({ kind: "id", id: "a" });
  });
});
