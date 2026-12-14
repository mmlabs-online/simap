import { describe, expect, it } from "vitest";
import { pngOf } from "@/test/photo-fixtures";
import { PLAN_SUGGEST_IMAGE_B64_MAX } from "./plan-suggest";
import { parseRoomFromPlanBody } from "./room-from-plan";

const RUN = "7a1d9e2f-3c4b-4a5d-8e6f-0a1b2c3d4e5f";
const ROOM = "0b3f2c1e-5d4a-4b8e-9c7a-1f2e3d4c5b6a";
const image = { type: "image/png", data: Buffer.from(pngOf(10, 10)).toString("base64") };
const body = (over: Record<string, unknown> = {}) => ({
  runId: RUN,
  roomId: ROOM,
  code: " c-1 ",
  name: "Phòng họp",
  w: 12,
  h: 9,
  image,
  ...over,
});

describe("parseRoomFromPlanBody", () => {
  it("ok body -> ids, cleaned room value, optional fields null, image bytes", () => {
    const r = parseRoomFromPlanBody(body());
    expect(r).toMatchObject({
      ok: true,
      value: {
        runId: RUN,
        roomId: ROOM,
        room: { code: "C-1", name: "Phòng họp", floor: null, description: null },
        w: 12,
        h: 9,
        type: "image/png",
      },
    });
    expect(r.ok && r.value.bytes.length).toBeGreaterThan(0);
    expect(parseRoomFromPlanBody(body({ floor: "2", description: "d" })).ok).toBe(true);
  });

  it("not an object, unknown key (w, h, sha), or a missing key -> 400", () => {
    for (const b of [null, [], "x", body({ extra: 1 })]) {
      expect(parseRoomFromPlanBody(b)).toMatchObject({ ok: false, status: 400 });
    }
    for (const k of ["runId", "roomId", "code", "name", "w", "h", "image"]) {
      const { [k]: _gone, ...rest } = body() as Record<string, unknown>;
      expect(parseRoomFromPlanBody(rest)).toEqual({ ok: false, status: 400, field: k });
    }
  });

  it("w and h: 3..64 x 4..64 integers only", () => {
    for (const [k, v] of [
      ["w", 2],
      ["h", 3],
      ["w", 65],
      ["h", 65],
      ["w", 4.5],
      ["h", "10"],
      ["w", null],
    ] as const) {
      expect(parseRoomFromPlanBody(body({ [k]: v }))).toEqual({ ok: false, status: 400, field: k });
    }
    expect(parseRoomFromPlanBody(body({ w: 3, h: 4 })).ok).toBe(true);
    expect(parseRoomFromPlanBody(body({ w: 64, h: 64 })).ok).toBe(true);
  });

  it("non-canonical ids -> 400", () => {
    expect(parseRoomFromPlanBody(body({ runId: "x" }))).toMatchObject({
      status: 400,
      field: "runId",
    });
    expect(parseRoomFromPlanBody(body({ roomId: ROOM.toUpperCase() }))).toMatchObject({
      status: 400,
      field: "roomId",
    });
  });

  it("ROO-01 fields decide: bad code, name, floor, description -> 400", () => {
    for (const [k, v] of [
      ["code", "phòng 1"],
      ["code", "A".repeat(33)],
      ["name", ""],
      ["name", "n".repeat(121)],
      ["floor", "f".repeat(41)],
      ["description", "d".repeat(501)],
    ] as const) {
      expect(parseRoomFromPlanBody(body({ [k]: v }))).toEqual({ ok: false, status: 400, field: k });
    }
  });

  it("image shape -> 400; content -> 422; a 400 field error wins over a bad image", () => {
    for (const i of [null, { type: "image/png" }, { ...image, x: 1 }, "s"]) {
      expect(parseRoomFromPlanBody(body({ image: i }))).toMatchObject({
        status: 400,
        field: "image",
      });
    }
    expect(parseRoomFromPlanBody(body({ image: { ...image, type: "image/gif" } }))).toEqual({
      ok: false,
      status: 422,
      code: "image_invalid",
    });
    expect(parseRoomFromPlanBody(body({ image: { ...image, data: "a-_=" } }))).toMatchObject({
      status: 422,
      code: "image_invalid",
    });
    expect(
      parseRoomFromPlanBody(
        body({ image: { ...image, data: "A".repeat(PLAN_SUGGEST_IMAGE_B64_MAX + 4) } }),
      ),
    ).toMatchObject({ status: 422, code: "image_too_large" });
    expect(parseRoomFromPlanBody(body({ code: "", image: { type: "x", data: "" } }))).toMatchObject(
      {
        status: 400,
        field: "code",
      },
    );
  });
});
