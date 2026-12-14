import { describe, expect, it } from "vitest";
import { compilePlan } from "./compile";
import {
  readAiGenerateResponse,
  readAiPlanSuggestResponse,
  readAiSizeResponse,
  readAiSizeSaveResponse,
} from "./api";
import { group, testCtx, testPlan } from "./test-catalog";

const ID = "0b3f2c1e-5d4a-4b8e-9c7a-1f2e3d4c5b6a";
const size = {
  runId: ID,
  w: 12,
  h: 9,
  adjusted: false,
  reason: "ok",
  sizeReason: "fits twelve",
  room: { w: 10, h: 8, saved: true, minW: 4, minH: 3, layoutVersion: 2 },
};

describe("readAiSizeResponse", () => {
  it("accepts the route body", () => {
    expect(readAiSizeResponse(size)).toEqual(size);
  });
  it("rejects a missing field, a wrong type, a bad run id and a negative version", () => {
    const { reason: _r, ...noReason } = size;
    expect(readAiSizeResponse(noReason)).toBeNull();
    expect(readAiSizeResponse({ ...size, w: "12" })).toBeNull();
    expect(readAiSizeResponse({ ...size, runId: "x" })).toBeNull();
    expect(readAiSizeResponse({ ...size, room: { ...size.room, layoutVersion: -1 } })).toBeNull();
    expect(readAiSizeResponse(null)).toBeNull();
    expect(readAiSizeResponse([])).toBeNull();
  });
  it("drops extra keys", () => {
    expect(readAiSizeResponse({ ...size, extra: 1 })).toEqual(size);
  });
});

describe("readAiSizeSaveResponse", () => {
  const ok = { w: 12, h: 9, layoutVersion: 4, changed: true };
  it("accepts the route body", () => {
    expect(readAiSizeSaveResponse(ok)).toEqual(ok);
    expect(readAiSizeSaveResponse({ ...ok, layoutVersion: 0, changed: false })).not.toBeNull();
  });
  it("rejects bad shapes", () => {
    const { changed: _c, ...noChanged } = ok;
    const bads = [
      noChanged,
      { ...ok, changed: "true" },
      { ...ok, w: 0 },
      { ...ok, layoutVersion: -1 },
      { ...ok, h: 1.5 },
      [],
      null,
    ];
    for (const b of bads) expect(readAiSizeSaveResponse(b)).toBeNull();
  });
});

describe("readAiGenerateResponse", () => {
  const compiled = compilePlan(testPlan({ deskGroups: [group("g1")] }), testCtx(12, 10));
  const layout = {
    ...compiled.result,
    warnings: [{ code: "dropped_item", ref: "t1", detail: "overlap" }],
    summary: "Open plan",
  };
  const gen = {
    runId: ID,
    baseVersion: 3,
    grid: { w: 12, h: 10 },
    repairRounds: 1,
    degraded: null,
    layout,
  };
  it("accepts a body built from a real compile, with each degraded value", () => {
    expect(layout.seats.length).toBeGreaterThan(0);
    for (const degraded of [null, "deadline", "repair_failed", "lease_lost"]) {
      expect(readAiGenerateResponse({ ...gen, degraded })).toEqual({ ...gen, degraded });
    }
  });
  it("rejects bad fields", () => {
    const { summary: _s, ...noSummary } = layout;
    const bads: unknown[] = [
      { ...gen, repairRounds: 3 },
      { ...gen, degraded: "x" },
      { ...gen, runId: "x" },
      { ...gen, baseVersion: -1 },
      { ...gen, layout: { ...layout, fixtures: [{ sprite: "a", x: 0, y: 0, rotation: 45 }] } },
      { ...gen, layout: { ...layout, seats: [{ ...layout.seats[0], seatId: "x" }] } },
      { ...gen, layout: { ...layout, warnings: [{ code: "other" }] } },
      { ...gen, layout: noSummary },
      null,
    ];
    for (const b of bads) expect(readAiGenerateResponse(b)).toBeNull();
  });
});

describe("readAiPlanSuggestResponse", () => {
  const ok = {
    runId: ID,
    roomId: "7a1d9e2f-3c4b-4a5d-8e6f-0a1b2c3d4e5f",
    imageSha256: "ab".repeat(32),
    code: "C302",
    name: "Phòng họp",
    codeTaken: false,
    w: 12,
    h: 9,
    adjusted: false,
    reason: "ok",
    sizeReason: "fits",
  };
  it("accepts the route body, empty code and name included", () => {
    expect(readAiPlanSuggestResponse(ok)).toEqual(ok);
    expect(readAiPlanSuggestResponse({ ...ok, code: "", name: "" })).toMatchObject({ code: "" });
  });
  it("rejects a bad id, sha, flag or size", () => {
    for (const b of [
      { ...ok, runId: "x" },
      { ...ok, roomId: 1 },
      { ...ok, imageSha256: "AB".repeat(32) },
      { ...ok, imageSha256: "ab" },
      { ...ok, codeTaken: "no" },
      { ...ok, w: 0 },
      { ...ok, code: null },
      null,
    ]) {
      expect(readAiPlanSuggestResponse(b)).toBeNull();
    }
  });
});
