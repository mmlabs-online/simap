import { describe, expect, it } from "vitest";
import { readAiSizeResponse, readAiSizeSaveResponse } from "./api";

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
