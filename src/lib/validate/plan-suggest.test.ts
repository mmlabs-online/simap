import { describe, expect, it } from "vitest";
import { pngOf } from "@/test/photo-fixtures";
import {
  PLAN_SUGGEST_BODY_MAX,
  PLAN_SUGGEST_IMAGE_B64_MAX,
  parseImageField,
  parsePlanSuggestBody,
} from "./plan-suggest";

const png = pngOf(8, 8);
const b64 = Buffer.from(png).toString("base64");
const image = (over: Record<string, unknown> = {}) => ({ type: "image/png", data: b64, ...over });
const body = (over: Record<string, unknown> = {}) => ({
  prompt: "Phòng họp",
  image: image(),
  ...over,
});

describe("parsePlanSuggestBody", () => {
  it("ok body: prompt cleaned, type and bytes decoded", () => {
    const r = parsePlanSuggestBody(body({ prompt: "  Phòng họp  " }));
    expect(r).toMatchObject({ ok: true, prompt: "Phòng họp", type: "image/png" });
    expect(r.ok && Buffer.from(r.bytes).equals(Buffer.from(png))).toBe(true);
  });

  it("wrong shape is 400 body; a bad prompt is 400 prompt", () => {
    const bad = (b: unknown) => parsePlanSuggestBody(b);
    const body400 = { ok: false, status: 400, field: "body" };
    expect(bad({ ...body(), extra: 1 })).toEqual(body400);
    expect(bad({ prompt: "x" })).toEqual(body400);
    expect(bad(body({ image: image({ extra: 1 }) }))).toEqual(body400);
    expect(bad(body({ image: "x" }))).toEqual(body400);
    expect(bad([])).toEqual(body400);
    expect(bad(null)).toEqual(body400);
    const p400 = { ok: false, status: 400, field: "prompt" };
    expect(bad(body({ prompt: 5 }))).toEqual(p400);
    expect(bad(body({ prompt: "  " }))).toEqual(p400);
    expect(bad(body({ prompt: "x".repeat(2001) }))).toEqual(p400);
    expect(bad(body({ prompt: "ệ".repeat(2000) }))).toMatchObject({ ok: true });
  });

  it("the image is checked strictly: type, alphabet, padding, length", () => {
    const invalid = { ok: false, status: 422, code: "image_invalid" };
    expect(parsePlanSuggestBody(body({ image: image({ type: "image/gif" }) }))).toEqual(invalid);
    for (const data of [
      "",
      b64.replace("+", "-").replace("/", "_") + "-_AA",
      `${b64.slice(0, 8)} ${b64.slice(8)}`,
      `${b64.slice(0, 8)}\n${b64.slice(8)}`,
      b64.slice(0, -1),
      `AA=A${b64}`.slice(0, 8),
      5,
    ]) {
      expect(parseImageField(image({ data }))).toEqual(invalid);
    }
  });

  it("data over the cap is image_too_large without decoding", () => {
    const r = parseImageField(image({ data: "A".repeat(PLAN_SUGGEST_IMAGE_B64_MAX + 4) }));
    expect(r).toEqual({ ok: false, status: 422, code: "image_too_large" });
  });

  it("caps: base64 of 2 MiB, body cap leaves room for a 2,000-char prompt", () => {
    expect(PLAN_SUGGEST_IMAGE_B64_MAX).toBe(2_796_204);
    expect(PLAN_SUGGEST_BODY_MAX).toBe(2_796_204 + 24_000 + 1024);
  });
});
