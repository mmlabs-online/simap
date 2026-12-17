import { describe, expect, it } from "vitest";
import type { CharacterLook } from "./character";
import { uploadedItemKey } from "./wardrobe";
import { refsKey, uploadedRefsOf } from "./worn-sheets";

const A = "00000000-0000-4000-8000-00000000000a";
const B = "00000000-0000-4000-8000-00000000000b";
const look = (over: Partial<CharacterLook>): CharacterLook => ({
  skin: "#s",
  hair: "#h",
  style: 1,
  top: null,
  pants: null,
  face: null,
  headwear: null,
  hand: null,
  ...over,
});

describe("uploadedRefsOf", () => {
  it("takes top, face and headwear refs; an outfit's pants is not doubled", () => {
    const k = uploadedItemKey(A, 2);
    const refs = uploadedRefsOf([
      look({
        top: { item: k, colour: "#t" },
        pants: { item: k, colour: "#p" },
        face: uploadedItemKey(B, 1),
        headwear: { item: uploadedItemKey(A, 3), hairMode: "trim" },
      }),
    ]);
    expect(refs).toEqual([
      { id: A, version: 2, slot: "top" },
      { id: A, version: 3, slot: "headwear" },
      { id: B, version: 1, slot: "face" },
    ]);
  });

  it("adds uploaded pet keys with slot pet; builtin and malformed pet keys add none; dedupes with looks", () => {
    const refs = uploadedRefsOf(
      [look({ face: uploadedItemKey(B, 1) })],
      [
        `pet.${uploadedItemKey(A, 2)}`,
        `pet.${uploadedItemKey(A, 2)}`,
        "pet.cat_orange",
        "pet.u-nope-1",
        "avatar.x",
        null,
        undefined,
      ],
    );
    expect(refs).toEqual([
      { id: A, version: 2, slot: "pet" },
      { id: B, version: 1, slot: "face" },
    ]);
  });

  it("dedupes across looks; builtin, null and undefined are ignored; sorted", () => {
    const l = look({ face: uploadedItemKey(B, 1), top: { item: "casual", colour: "#t" } });
    const refs = uploadedRefsOf([l, null, undefined, look({ face: uploadedItemKey(B, 1) })]);
    expect(refs).toEqual([{ id: B, version: 1, slot: "face" }]);
    expect(uploadedRefsOf([])).toEqual([]);
  });
});

describe("refsKey", () => {
  it("is stable for the same set in another order of looks", () => {
    const x = look({ face: uploadedItemKey(A, 1) });
    const y = look({ face: uploadedItemKey(B, 1) });
    expect(refsKey(uploadedRefsOf([x, y]))).toBe(refsKey(uploadedRefsOf([y, x])));
    expect(refsKey([])).toBe("");
  });
});
