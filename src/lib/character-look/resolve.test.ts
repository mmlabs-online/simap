import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { avatarFor, HAIR_RAMP, SHIRT_RAMP, SKIN_RAMP } from "@/lib/sprites/avatar";
import { characterOps, fromAvatarLook, type Pose } from "@/lib/sprites/character";
import { lookFromChoice } from "@/lib/sprites/pixel-look";
import type { SpriteManifest } from "@/lib/sprites/types";
import {
  characterOfStored,
  characterOfView,
  characterOfWire,
  derivedCharacter,
  derivedRefs,
  isPetDrawKey,
  parseCharacterLook,
  petOfStored,
} from "./resolve";
import { hide, seededOptions } from "./test-options";

const manifest = JSON.parse(
  readFileSync(new URL("../../../public/sprites/office.json", import.meta.url), "utf8"),
) as SpriteManifest;
const { opts, id } = seededOptions();
const fresh = () => structuredClone(opts);
const seeds = (n: number) => Array.from({ length: n }, (_, i) => `member-${i}-seed`);
const POSES: Pose[] = [
  { anim: "sit", dir: "s", frame: 0 },
  { anim: "stand", dir: "e", frame: 0 },
  { anim: "walk", dir: "n", frame: 1 },
  { anim: "type", dir: "s", frame: 1 },
];
const hexOf = (rows: { id: string; hex: string }[], rid: string) =>
  rows.find((r) => r.id === rid)!.hex;

describe("derived", () => {
  it("derived for the seeded, unmodified options equals avatarFor (500 seeds; pants = pants.0 hex)", () => {
    for (const s of seeds(500)) {
      const a = avatarFor(s);
      const c = derivedCharacter(s, opts);
      expect([c.skin, c.hair, c.style, c.top?.colour]).toEqual([a.skin, a.hair, a.style, a.shirt]);
      expect(c.pants).toEqual({ item: null, colour: opts.colours.pants[0].hex });
      expect(c.top?.item).toBeNull();
    }
  });

  it("derived ops equal today's ops for the seeded org (real atlas)", () => {
    for (const s of seeds(100)) {
      const want = fromAvatarLook(avatarFor(s));
      for (const p of POSES) {
        expect(characterOps(derivedCharacter(s, opts), p, manifest)).toEqual(
          characterOps(want, p, manifest),
        );
      }
    }
  });

  it("v1 looks draw the same ops as today (real atlas, all index looks, sit s)", () => {
    const pose = POSES[0];
    for (let skin = 0; skin < SKIN_RAMP.length; skin++)
      for (let hair = 0; hair < HAIR_RAMP.length; hair++)
        for (const style of [1, 2, 3] as const)
          for (let shirt = 0; shirt < SHIRT_RAMP.length; shirt++) {
            const v1 = { skin, hair, style, shirt };
            expect(
              characterOps(characterOfStored({ v2: null, v1, seed: "x" }, opts), pose, manifest),
            ).toEqual(characterOps(fromAvatarLook(lookFromChoice(v1)), pose, manifest));
          }
  });

  it("derived follows visible lists: hiding skin.0 removes it from every derived look; adding a colour re-derives; same lists -> same look", () => {
    const o = fresh();
    hide(o.colours.skin, id("skin.0"));
    for (const s of seeds(200)) {
      expect(derivedCharacter(s, o).skin).not.toBe(SKIN_RAMP[0]);
      expect(derivedCharacter(s, o)).toEqual(derivedCharacter(s, o));
    }
    const more = fresh();
    more.colours.skin.push({ id: "extra", builtinKey: null, hex: "#123456", hidden: false });
    expect(seeds(200).some((s) => derivedCharacter(s, more).skin === "#123456")).toBe(true);
  });

  it("derived style: pool is visible styles 1-3; hiding style 2 picks from 1 and 3; hiding 1-3 picks from the visible others", () => {
    const styles = (o: typeof opts, s: string) =>
      o.hairStyles.find((x) => x.id === derivedRefs(s, o)!.style)!.styleKey;
    for (const s of seeds(100)) expect([1, 2, 3]).toContain(styles(opts, s));
    const o2 = fresh();
    hide(o2.hairStyles, id("style.2"));
    for (const s of seeds(100)) expect([1, 3]).toContain(styles(o2, s));
    const o3 = fresh();
    for (const k of [1, 2, 3]) hide(o3.hairStyles, id(`style.${k}`));
    for (const s of seeds(100)) expect([4, 5, 6, 7]).toContain(styles(o3, s));
  });

  it("derivedRefs: ids of the rows derivedCharacter draws, no item keys; null when a required list has no visible row", () => {
    const s = "abc";
    const r = derivedRefs(s, opts)!;
    expect(Object.keys(r)).toEqual(["skin", "hair", "style", "shirt", "pants"]);
    expect(characterOfStored({ v2: r, v1: null, seed: s }, opts)).toEqual(
      derivedCharacter(s, opts),
    );
    const o = fresh();
    for (const c of o.colours.pants) c.hidden = true;
    expect(derivedRefs(s, o)).toBeNull();
  });

  it("no options (unseeded org) -> fromAvatarLook(avatarFor(seed))", () => {
    const empty = {
      colours: { skin: [], hair: [], shirt: [], pants: [] },
      hairStyles: [],
      items: [],
    };
    expect(derivedCharacter("q", empty)).toEqual(fromAvatarLook(avatarFor("q")));
    expect(characterOfStored({ v2: null, v1: null, seed: "q" }, empty)).toEqual(
      fromAvatarLook(avatarFor("q")),
    );
  });
});

describe("v2", () => {
  const refs = () => ({
    skin: id("skin.3"),
    hair: id("hair.1"),
    style: id("style.5"),
    shirt: id("shirt.2"),
    pants: id("pants.4"),
  });

  it("v2 resolves hex, style key, pants colour; hidden rows still draw", () => {
    const o = fresh();
    hide(o.colours.skin, id("skin.3"));
    const c = characterOfStored({ v2: refs(), v1: null, seed: "s" }, o);
    expect(c).toMatchObject({
      skin: hexOf(o.colours.skin, id("skin.3")),
      hair: hexOf(o.colours.hair, id("hair.1")),
      style: 5,
      top: { item: null, colour: hexOf(o.colours.shirt, id("shirt.2")) },
      pants: { item: null, colour: hexOf(o.colours.pants, id("pants.4")) },
    });
  });

  it("unknown colour/style ref -> the member's derived value for that key; unknown pants/item -> base layer", () => {
    const bad = "00000000-0000-4000-8000-ffffffffffff";
    const c = characterOfStored(
      {
        v2: { ...refs(), skin: bad, style: bad, pants: bad, top: bad, headwear: bad, face: bad },
        v1: null,
        seed: "s",
      },
      opts,
    );
    const d = derivedCharacter("s", opts);
    expect(c.skin).toBe(d.skin);
    expect(c.style).toBe(d.style);
    expect(c.pants).toBeNull();
    expect(c.top?.item).toBeNull();
    expect([c.headwear, c.face]).toEqual([null, null]);
  });

  it("outfit -> top and pants item key; recolourable takes shirt/pants hex; non-recolourable -> #ffffff; headwear hairMode from the row; item without builtinKey -> base layer", () => {
    const r = refs();
    const shirt = hexOf(opts.colours.shirt, r.shirt);
    const pants = hexOf(opts.colours.pants, r.pants);
    const casual = characterOfStored(
      { v2: { ...r, top: id("item.casual") }, v1: null, seed: "s" },
      opts,
    );
    expect(casual.top).toEqual({ item: "casual", colour: shirt });
    expect(casual.pants).toEqual({ item: "casual", colour: pants });
    const red = characterOfStored(
      { v2: { ...r, top: id("item.uniform-red") }, v1: null, seed: "s" },
      opts,
    );
    expect(red.top).toEqual({ item: "uniform-red", colour: "#ffffff" });
    expect(red.pants).toEqual({ item: "uniform-red", colour: "#ffffff" });
    const cap = characterOfStored(
      {
        v2: { ...r, headwear: id("item.peaked-cap"), face: id("item.glasses") },
        v1: null,
        seed: "s",
      },
      opts,
    );
    expect(cap.headwear).toEqual({ item: "peaked-cap", hairMode: "trim" });
    expect(cap.face).toBe("glasses");
    const o = fresh();
    o.items.find((i) => i.id === id("item.peaked-cap"))!.hairMode = "hidden";
    expect(
      characterOfStored({ v2: { ...r, headwear: id("item.peaked-cap") }, v1: null, seed: "s" }, o)
        .headwear?.hairMode,
    ).toBe("hidden");
    const o2 = fresh();
    o2.items.find((i) => i.id === id("item.casual"))!.builtinKey = null;
    const none = characterOfStored(
      { v2: { ...r, top: id("item.casual") }, v1: null, seed: "s" },
      o2,
    );
    expect(none.top).toEqual({ item: null, colour: shirt });
    expect(none.pants).toEqual({ item: null, colour: pants });
  });
});

describe("wire", () => {
  const good = derivedCharacter("w", opts);
  it("parseCharacterLook: valid round trip; bad hex, bad item key, bad hairMode, non-null hand, extra key -> null", () => {
    const full = {
      ...good,
      face: "glasses",
      headwear: { item: "peaked-cap", hairMode: "trim" as const },
    };
    expect(parseCharacterLook(JSON.parse(JSON.stringify(full)))).toEqual(full);
    expect(parseCharacterLook({ ...good, skin: "red" })).toBeNull();
    expect(parseCharacterLook({ ...good, face: "Bad Key!" })).toBeNull();
    expect(parseCharacterLook({ ...good, headwear: { item: "cap", hairMode: "bald" } })).toBeNull();
    expect(parseCharacterLook({ ...good, hand: "mug" })).toBeNull();
    expect(parseCharacterLook({ ...good, extra: 1 })).toBeNull();
    expect(parseCharacterLook(null)).toBeNull();
  });

  it("characterOfView: character wins; else look, else seed", () => {
    expect(characterOfView({ look: null, character: good }, "s")).toBe(good);
    expect(characterOfView({ look: { skin: 1, hair: 1, style: 2, shirt: 1 } }, "s")).toEqual(
      fromAvatarLook(lookFromChoice({ skin: 1, hair: 1, style: 2, shirt: 1 })),
    );
    expect(characterOfView({ look: null }, "s")).toEqual(fromAvatarLook(avatarFor("s")));
  });

  it("characterOfWire: a valid character is kept; a bad or missing one falls back to the seed's", () => {
    expect(characterOfWire(good, "s")).toEqual(good);
    const derived = fromAvatarLook(avatarFor("s"));
    expect(characterOfWire(undefined, "s")).toEqual(derived);
    expect(characterOfWire({ ...good, skin: "red" }, "s")).toEqual(derived);
  });
});

describe("uploaded items (GAME-024)", () => {
  const UID = "00000000-0000-4000-8000-0000000000a1";
  const row = (slot: "top" | "outfit" | "headwear" | "face", over: object = {}) => ({
    id: UID,
    slot,
    builtinKey: null,
    hairMode: slot === "headwear" ? ("trim" as const) : null,
    recolourable: slot === "top" || slot === "outfit",
    hidden: false,
    imageVersion: 3 as number | null,
    ...over,
  });
  const base = () => {
    const o = fresh();
    return {
      o,
      refs: {
        skin: id("skin.3"),
        hair: id("hair.1"),
        style: id("style.5"),
        shirt: id("shirt.2"),
        pants: id("pants.4"),
      },
    };
  };
  const key = `u-${UID}-3`;

  it("an uploaded top carries u-<id>-<version> and the shirt colour if recolourable, else white", () => {
    const { o, refs } = base();
    o.items.push(row("top"));
    const c = characterOfStored({ v2: { ...refs, top: UID }, v1: null, seed: "s" }, o);
    expect(c.top).toEqual({ item: key, colour: hexOf(o.colours.shirt, id("shirt.2")) });
    o.items[o.items.length - 1] = row("top", { recolourable: false });
    const w = characterOfStored({ v2: { ...refs, top: UID }, v1: null, seed: "s" }, o);
    expect(w.top?.colour).toBe("#ffffff");
  });

  it("an uploaded outfit carries the key on top and pants (pants colour rule as builtin)", () => {
    const { o, refs } = base();
    o.items.push(row("outfit"));
    const c = characterOfStored(
      { v2: { ...refs, top: UID, pants: id("pants.4") }, v1: null, seed: "s" },
      o,
    );
    expect(c.top?.item).toBe(key);
    expect(c.pants).toEqual({ item: key, colour: hexOf(o.colours.pants, id("pants.4")) });
  });

  it("uploaded face and headwear (hair mode kept) carry the key", () => {
    const { o, refs } = base();
    const F = "00000000-0000-4000-8000-0000000000a2";
    o.items.push(row("headwear"), row("face", { id: F, imageVersion: 5 }));
    const c = characterOfStored(
      { v2: { ...refs, headwear: UID, face: F }, v1: null, seed: "s" },
      o,
    );
    expect(c.headwear).toEqual({ item: key, hairMode: "trim" });
    expect(c.face).toBe(`u-${F}-5`);
    expect(parseCharacterLook(c)).toEqual(c);
  });

  it("a row with imageVersion null (defensive) draws the base look", () => {
    const { o, refs } = base();
    o.items.push(row("face", { imageVersion: null }));
    const c = characterOfStored({ v2: { ...refs, face: UID }, v1: null, seed: "s" }, o);
    expect(c.face).toBeNull();
  });
});

const PET_ROW = {
  id: "00000000-0000-4000-8000-0000000000aa",
  slot: "pet" as const,
  builtinKey: "cat_orange",
  hairMode: null,
  recolourable: false,
  hidden: false,
  imageVersion: null,
};

describe("pets", () => {
  const opts = { ...seededOptions().opts, items: [...seededOptions().opts.items, PET_ROW] };
  const fresh = () => structuredClone(opts);
  const full = {
    skin: id("skin.1"),
    hair: id("hair.2"),
    style: id("style.2"),
    shirt: id("shirt.3"),
    pants: id("pants.0"),
  };
  const pet = PET_ROW.id;
  const seed = "member-1";
  it("petOfStored: pet.<builtinKey> for a pet row; null for none, unknown id, non-pet row, null builtinKey, malformed look; hidden worn pet still drawn", () => {
    expect(petOfStored({ ...full, pet }, opts)).toBe("pet.cat_orange");
    expect(petOfStored(full, opts)).toBeNull();
    expect(petOfStored({ ...full, pet: "00000000-0000-4000-8000-0000000fffff" }, opts)).toBeNull();
    expect(petOfStored({ ...full, pet: id("item.casual") }, opts)).toBeNull();
    expect(petOfStored({ skin: "x", pet }, opts)).toBeNull();
    expect(petOfStored(null, opts)).toBeNull();
    const o = fresh();
    o.items.find((i) => i.id === pet)!.builtinKey = null;
    expect(petOfStored({ ...full, pet }, o)).toBeNull();
    const h = fresh();
    h.items.find((i) => i.id === pet)!.hidden = true;
    expect(petOfStored({ ...full, pet }, h)).toBe("pet.cat_orange");
  });
  it("petOfStored gives pet.u-<id>-<ver> for an uploaded pet (also hidden); null when both keys are null", () => {
    const o = fresh();
    const row = o.items.find((i) => i.id === pet)!;
    row.builtinKey = null;
    row.imageVersion = 3;
    expect(petOfStored({ ...full, pet }, o)).toBe(`pet.u-${pet}-3`);
    row.hidden = true;
    expect(petOfStored({ ...full, pet }, o)).toBe(`pet.u-${pet}-3`);
    row.imageVersion = null;
    expect(petOfStored({ ...full, pet }, o)).toBeNull();
  });
  it("isPetDrawKey accepts pet.u-<uuid>-<ver>", () => {
    expect(isPetDrawKey(`pet.u-${pet}-12`)).toBe(true);
  });
  it("characterOfStored is the same with and without a pet", () => {
    expect(characterOfStored({ v2: { ...full, pet }, v1: null, seed }, opts)).toEqual(
      characterOfStored({ v2: full, v1: null, seed }, opts),
    );
  });
  it("parseCharacterLook rejects an extra pet key (shape unchanged)", () => {
    const c = characterOfStored({ v2: full, v1: null, seed }, opts);
    expect(parseCharacterLook(c)).toEqual(c);
    expect(parseCharacterLook({ ...c, pet: "pet.cat_orange" })).toBeNull();
  });
  it("isPetDrawKey", () => {
    expect(isPetDrawKey("pet.cat_orange")).toBe(true);
    for (const v of ["cat_orange", "pet.", "pet.X", "pet.a.b", 3, null, `pet.${"a".repeat(65)}`]) {
      expect(isPetDrawKey(v)).toBe(false);
    }
  });
});
