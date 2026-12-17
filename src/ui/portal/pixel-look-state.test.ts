import { describe, expect, it } from "vitest";
import { derivedRefs } from "@/lib/character-look/resolve";
import { portalCopy } from "../copy/portal";
import {
  afterReset,
  afterSave,
  canReset,
  choose,
  chooseOffered,
  discard,
  derivedOf,
  initialPicker,
  isDerived,
  loaded,
  lookDirty,
  lookSaveAction,
  needsOptionsReload,
  offered,
  optionsLoaded,
  optionsOf,
  pickerErrorMessage,
  pickerLook,
  pickerLookWith,
  pickerPet,
  pickerPetWith,
  pickerSheetRefs,
  resetDraft,
  startBusy,
  withShop,
} from "./pixel-look-state";
import {
  item,
  lookDtos,
  lookDtosWithPets,
  MEMBER,
  readyPicker,
  refs,
  shopOn,
  U,
} from "./test-look";
import { SHOP_OFF } from "./wardrobe-shop-state";

const copy = portalCopy.profile.character;
const ids = (xs: { id: string }[]) => xs.map((x) => x.id);

describe("offered", () => {
  it("lists visible rows in order plus the worn hidden one only (first, marked); a hidden row not worn is absent", () => {
    const dtos = lookDtos();
    dtos.options.colours.skin[0].hidden = true;
    dtos.options.colours.skin[2].hidden = true;
    expect(ids(offered(dtos, null).skin)).toEqual([U("skin-1")]);
    const worn = offered(dtos, refs({ skin: U("skin-2") })).skin;
    expect(ids(worn)).toEqual([U("skin-2"), U("skin-1")]);
    expect(worn[0].mark).toBe("notOffered");
    expect(worn[1].mark).toBeUndefined();
  });

  it("items with art are offered (builtin key or uploaded sheet), others only when worn; top group = slot top + outfit", () => {
    const dtos = lookDtos();
    dtos.items.items.top.push(item("top", null));
    dtos.items.items.top.push(item("top", null, { id: U("item-noart"), imageVersion: null }));
    expect(ids(offered(dtos, null).top)).toEqual([
      U("item-tee"),
      U("item-upload"),
      U("item-casual"),
      U("item-uniform-red"),
    ]);
    const worn = offered(dtos, refs({ top: U("item-noart") })).top;
    expect(worn[0]).toMatchObject({ id: U("item-noart"), mark: "notOffered" });
    expect(offered(dtos, null).headwear.map((o) => o.name)).toEqual(["Peaked-cap"]);
  });
});

describe("pickerSheetRefs", () => {
  it("lists offered and worn hidden uploaded items with versions; builtin excluded", () => {
    const dtos = lookDtos();
    dtos.items.items.top.push(item("top", null, { imageVersion: 3 }));
    dtos.items.items.outfit.push(item("outfit", null, { id: U("o"), imageVersion: 2 }));
    dtos.items.items.face.push(item("face", null, { id: U("f"), imageVersion: 5, hidden: true }));
    const refsOf = (saved: Parameters<typeof refs>[0]) =>
      pickerSheetRefs(readyPicker(refs(saved), dtos));
    expect(refsOf({})).toEqual([
      { id: U("item-upload"), version: 3, slot: "top" },
      { id: U("o"), version: 2, slot: "outfit" },
    ]);
    expect(refsOf({ face: U("f") })).toContainEqual({ id: U("f"), version: 5, slot: "face" });
  });

  it("is empty without dtos", () => {
    expect(pickerSheetRefs(initialPicker(MEMBER))).toEqual([]);
  });
});

describe("loading", () => {
  it("a member without a stored look starts on derivedRefs; isDerived true; lookSaveAction null", () => {
    const s = readyPicker(null);
    expect(s.draft).toEqual(derivedRefs(MEMBER, optionsOf(s.dtos!)));
    expect(isDerived(s)).toBe(true);
    expect(lookSaveAction(s)).toBeNull();
    expect(lookDirty(s)).toBe(false);
  });

  it("a stored look is the draft", () => {
    const s = readyPicker(refs());
    expect(s.draft).toEqual(refs());
    expect(isDerived(s)).toBe(false);
  });

  it("look failure keeps the picker usable (loadFailed notice, draft derived); options failure -> failed, draft null, lookDirty false", () => {
    let s = loaded(initialPicker(MEMBER), { ok: false, code: "unavailable" });
    expect(s.notice?.text).toBe(copy.loadFailed);
    s = optionsLoaded(s, { ok: true, value: lookDtos() });
    expect(s.draft).not.toBeNull();
    expect(s.optionsStatus).toBe("ready");
    let f = loaded(initialPicker(MEMBER), { ok: true, value: null });
    f = optionsLoaded(f, { ok: false, code: "unavailable" });
    expect(f.optionsStatus).toBe("failed");
    expect(f.draft).toBeNull();
    expect(lookDirty(f)).toBe(false);
    expect(pickerLook(f)).toBeNull();
  });

  it("options with no visible row for a required key count as failed", () => {
    const dtos = lookDtos();
    for (const c of dtos.options.colours.pants) c.hidden = true;
    const s = readyPicker(null, dtos);
    expect(s.optionsStatus).toBe("failed");
    expect(s.draft).toBeNull();
  });
});

describe("choose", () => {
  it("ignores ids outside the offered set and any call while busy; choose(optional, null) clears the slot", () => {
    const dtos = lookDtos();
    dtos.options.colours.skin[2].hidden = true;
    const s = readyPicker(null, dtos);
    expect(choose(s, "skin", U("skin-2"))).toBe(s);
    expect(choose(s, "skin", "unknown")).toBe(s);
    expect(choose(s, "skin", null)).toBe(s);
    expect(choose(s, "face", U("skin-0"))).toBe(s);
    expect(choose(startBusy(s, "save"), "skin", U("skin-0")).draft).toBe(
      startBusy(s, "save").draft,
    );
    const withFace = choose(s, "face", U("item-glasses"));
    expect(withFace.draft!.face).toBe(U("item-glasses"));
    expect("face" in choose(withFace, "face", null).draft!).toBe(false);
  });

  it('choose picks an outfit into "top"; picking a top replaces it', () => {
    let s = readyPicker(null);
    s = choose(s, "top", U("item-casual"));
    expect(s.draft!.top).toBe(U("item-casual"));
    s = choose(s, "top", U("item-tee"));
    expect(s.draft!.top).toBe(U("item-tee"));
  });
});

describe("save and reset", () => {
  it("lookDirty / lookSaveAction: changed draft -> save; draft equal to derivedRefs with a stored look -> reset; unchanged -> null", () => {
    const s = readyPicker(null);
    const changed = choose(s, "face", U("item-glasses"));
    expect(lookDirty(changed)).toBe(true);
    expect(lookSaveAction(changed)).toBe("save");
    const stored = readyPicker(refs());
    expect(lookSaveAction(stored)).toBeNull();
    expect(lookSaveAction(resetDraft(stored))).toBe("reset");
    expect(canReset(stored)).toBe(true);
    expect(canReset(s)).toBe(false);
  });

  it("resetDraft -> derivedRefs (no items); discard -> saved or derived", () => {
    const stored = choose(readyPicker(refs()), "face", U("item-glasses"));
    expect(resetDraft(stored).draft).toEqual(derivedOf(stored));
    expect(discard(stored).draft).toEqual(refs());
    expect(discard(choose(readyPicker(null), "face", U("item-glasses"))).draft).toEqual(
      derivedOf(readyPicker(null)),
    );
  });

  it("afterSave stores the look; afterReset returns to derived", () => {
    const s = choose(readyPicker(null), "face", U("item-glasses"));
    const saved = afterSave(startBusy(s, "save"), { ok: true, value: s.draft! });
    expect(saved).toMatchObject({ busy: null, saved: s.draft });
    const reset = afterReset(startBusy(saved, "reset"), { ok: true, value: null });
    expect(reset.saved).toBeNull();
    expect(reset.draft).toEqual(derivedOf(reset));
  });

  it("afterSave not_allowed -> notOffered message and needsOptionsReload true; optionsLoaded then replaces draft ids no longer offered (required -> derived value, optional -> null)", () => {
    let s = choose(choose(readyPicker(null), "face", U("item-glasses")), "skin", U("skin-2"));
    s = afterSave(startBusy(s, "save"), { ok: false, code: "not_allowed" });
    expect(s.notice).toEqual({ tone: "error", text: copy.errors.notOffered });
    expect(needsOptionsReload(s)).toBe(true);
    const fresh = lookDtos();
    fresh.options.colours.skin[2].hidden = true;
    fresh.items.items.face[0].hidden = true;
    const next = optionsLoaded(s, { ok: true, value: fresh });
    expect(needsOptionsReload(next)).toBe(false);
    expect(next.draft!.skin).toBe(derivedRefs(MEMBER, optionsOf(fresh))!.skin);
    expect("face" in next.draft!).toBe(false);
    expect(optionsLoaded(s, { ok: false, code: "unavailable" }).dtos).toBe(s.dtos);
  });

  it("pickerErrorMessage: invalid_look/invalid_request -> invalidLook; not_allowed -> notOffered; unavailable -> retry", () => {
    expect(pickerErrorMessage("invalid_look")).toBe(copy.errors.invalidLook);
    expect(pickerErrorMessage("invalid_request")).toBe(copy.errors.invalidLook);
    expect(pickerErrorMessage("not_allowed")).toBe(copy.errors.notOffered);
    expect(pickerErrorMessage("unavailable")).toBe(copy.errors.retry);
  });
});

describe("pickerLook", () => {
  it("resolves the draft with characterOfStored (outfit, recolourable top takes the shirt hex)", () => {
    const s = choose(readyPicker(refs()), "top", U("item-casual"));
    const c = pickerLook(s)!;
    const shirt = s.dtos!.options.colours.shirt.find((x) => x.id === U("shirt-0"))!.hex;
    expect(c.top).toEqual({ item: "casual", colour: shirt });
    expect(c.pants?.item).toBe("casual");
  });

  it("an uploaded id gives the uploaded key (shirt tint when recolourable)", () => {
    const dtos = lookDtos();
    dtos.items.items.top.push(item("top", null, { imageVersion: 4, recolourable: true }));
    const s = readyPicker(refs(), dtos);
    const c = pickerLookWith(s, "top", U("item-upload"))!;
    expect(c.top?.item).toBe(`u-${U("item-upload")}-4`);
    expect(choose(s, "top", U("item-upload")).draft?.top).toBe(U("item-upload"));
  });
});

describe("shop offers", () => {
  const priced = () => {
    const dtos = lookDtos();
    dtos.items.items.top[0] = { ...dtos.items.items.top[0], price: 250 };
    dtos.items.items.outfit[0] = { ...dtos.items.items.outfit[0], price: 100, hidden: true };
    return dtos;
  };
  const TEE = U("item-tee");
  const CASUAL = U("item-casual");
  const find = (o: ReturnType<typeof offered>, id: string) => o.top.find((x) => x.id === id);

  it("points off: no price, lock or owned marks; priced items are selectable", () => {
    const o = offered(priced(), null, SHOP_OFF);
    expect(find(o, TEE)).toEqual({ id: TEE, name: "Tee", slot: "top" });
    const s = readyPicker(null, priced());
    expect(choose(s, "top", TEE).draft?.top).toBe(TEE);
  });

  it("shop on: priced unowned -> price and lock; owned -> owned only; free -> plain", () => {
    const dtos = priced();
    dtos.items.items.outfit[1] = { ...dtos.items.items.outfit[1], price: 40 };
    const o = offered(dtos, null, shopOn({ owned: [U("item-uniform-red")] }));
    expect(find(o, TEE)).toMatchObject({ price: 250, lock: true });
    expect(find(o, U("item-uniform-red"))).toMatchObject({ owned: true });
    expect(find(o, U("item-uniform-red"))?.price).toBeUndefined();
    expect(o.headwear[0].price).toBeUndefined();
    expect(o.headwear[0].lock).toBeUndefined();
  });

  it("an owned hidden item with art is listed (also when off); an unowned hidden one is not", () => {
    const dtos = priced();
    expect(find(offered(dtos, null, shopOn()), CASUAL)).toBeUndefined();
    expect(find(offered(dtos, null, shopOn({ owned: [CASUAL] })), CASUAL)).toMatchObject({
      owned: true,
    });
    const off = { ...SHOP_OFF, owned: [CASUAL] };
    const listed = find(offered(dtos, null, off), CASUAL);
    expect(listed).toBeDefined();
    expect(listed?.owned).toBeUndefined();
  });

  it("a priced item worn now keeps its price without a lock", () => {
    const o = offered(priced(), refs({ top: TEE }), shopOn());
    expect(find(o, TEE)?.price).toBe(250);
    expect(find(o, TEE)?.lock).toBeUndefined();
  });

  it("owned unknown (null) while on: priced items are locked", () => {
    const o = offered(priced(), null, shopOn({ owned: null, ownedStatus: "failed" }));
    expect(find(o, TEE)?.lock).toBe(true);
  });

  it("choose refuses a locked id and accepts an owned hidden id", () => {
    const s = withShop(readyPicker(refs(), priced()), shopOn({ owned: [CASUAL] }));
    expect(choose(s, "top", TEE).draft).toBe(s.draft);
    expect(choose(s, "top", CASUAL).draft?.top).toBe(CASUAL);
  });

  it("withShop drops a draft id that became locked; a worn one is kept", () => {
    const s = readyPicker(null, priced());
    const picked = choose(s, "top", TEE);
    expect(picked.draft?.top).toBe(TEE);
    expect(withShop(picked, shopOn()).draft?.top).toBeUndefined();
    const worn = readyPicker(refs({ top: TEE }), priced());
    expect(withShop(worn, shopOn()).draft?.top).toBe(TEE);
  });

  it("owned load after the gate keeps an owned draft id", () => {
    const s = choose(readyPicker(null, priced()), "top", TEE);
    expect(withShop(s, shopOn({ owned: [TEE] })).draft?.top).toBe(TEE);
  });

  it("item_locked maps to its message and triggers an options reload", () => {
    expect(pickerErrorMessage("item_locked")).toBe(copy.errors.itemLocked);
    const s = afterSave(readyPicker(refs()), { ok: false, code: "item_locked" } as never);
    expect(needsOptionsReload(s)).toBe(true);
    expect(s.notice?.text).toBe(copy.errors.itemLocked);
  });

  it("pickerSheetRefs includes an owned hidden item with a sheet", () => {
    const dtos = lookDtos();
    dtos.items.items.top.push(item("top", null, { hidden: true }));
    const id = U("item-upload");
    const s = { ...readyPicker(null, dtos), shop: shopOn({ owned: [id] }) };
    expect(pickerSheetRefs(s).map((r) => r.id)).toContain(id);
  });
});

describe("pets", () => {
  const free = U("item-cat_orange");
  const priced = U("item-shiba");
  const hiddenPet = U("item-cat_black");
  const ready = (saved = null as ReturnType<typeof refs> | null, shop = SHOP_OFF) =>
    withShop(readyPicker(saved, lookDtosWithPets()), shop);

  it("offered().pet lists visible art pets, owned hidden, worn hidden marked, priced locked", () => {
    const d = lookDtosWithPets();
    expect(ids(offered(d, null).pet)).toEqual([free, priced]);
    const on = offered(d, null, shopOn({ owned: [hiddenPet] })).pet;
    expect(ids(on)).toEqual([free, priced, hiddenPet]);
    expect(on.find((o) => o.id === priced)).toMatchObject({ price: 500, lock: true });
    expect(on.find((o) => o.id === hiddenPet)?.owned).toBe(true);
    const worn = offered(d, refs({ pet: hiddenPet })).pet;
    expect(worn[0]).toMatchObject({ id: hiddenPet, mark: "notOffered" });
  });

  it("choose(pet, id) and choose(pet, null); a locked pet is refused; pickerPet / pickerPetWith", () => {
    let s = ready();
    s = choose(s, "pet", free);
    expect(s.draft!.pet).toBe(free);
    expect(pickerPet(s)).toEqual({ key: "pet.cat_orange", name: "Cat_orange" });
    expect(pickerPetWith(s, null)).toBeNull();
    expect(pickerPetWith(s, priced)?.key).toBe("pet.shiba");
    expect("pet" in choose(s, "pet", null).draft!).toBe(false);
    const locked = ready(null, shopOn());
    expect(choose(locked, "pet", priced)).toBe(locked);
    expect(pickerPet(locked)).toBeNull();
  });

  it("pickerSheetRefs includes an offered uploaded pet; pickerPet gives its uploaded key", () => {
    const d = lookDtosWithPets();
    const up = item("pet", null, { id: U("pet-up"), imageVersion: 2, price: 200 });
    d.items.items.pet.push(up);
    const s = withShop(readyPicker(null, d), shopOn({ owned: [up.id] }));
    expect(pickerSheetRefs(s)).toContainEqual({ id: up.id, version: 2, slot: "pet" });
    expect(pickerPet(choose(s, "pet", up.id))).toMatchObject({ key: `pet.u-${up.id}-2` });
  });

  it("offered lists a visible uploaded pet with its price and lock; a hidden one only when owned or worn", () => {
    const d = lookDtosWithPets();
    const vis = item("pet", null, { id: U("pet-vis"), imageVersion: 1, price: 200 });
    const hid = item("pet", null, { id: U("pet-hid"), imageVersion: 1, hidden: true });
    d.items.items.pet.push(vis, hid);
    const list = offered(d, null, shopOn()).pet;
    expect(list.find((o) => o.id === vis.id)).toMatchObject({ price: 200, lock: true });
    expect(ids(list)).not.toContain(hid.id);
    expect(ids(offered(d, null, shopOn({ owned: [hid.id] })).pet)).toContain(hid.id);
    expect(ids(offered(d, refs({ pet: hid.id })).pet)).toContain(hid.id);
  });

  it("reconcileDraft drops a pet that became locked; derived + pet is save; Reset draft drops the pet", () => {
    let s = ready(null, shopOn({ owned: [priced] }));
    s = choose(s, "pet", priced);
    expect(withShop(s, shopOn({ owned: [] })).draft!.pet).toBeUndefined();
    s = ready();
    s = choose(s, "pet", free);
    expect(lookSaveAction(s)).toBe("save");
    expect(resetDraft(s).draft!.pet).toBeUndefined();
  });
});

describe("chooseOffered", () => {
  const dtos = () => {
    const d = lookDtos();
    d.items.items.top[0] = { ...d.items.items.top[0], price: 250 };
    return d;
  };
  const TEE = U("item-tee");
  it("once owned, picks a top into its key; refuses a still-locked id, an unknown id and while busy", () => {
    const locked = readyPicker(null, dtos());
    const on = withShop(locked, shopOn({ owned: [] }));
    expect(chooseOffered(on, TEE)).toBe(on);
    const owned = withShop(locked, shopOn({ owned: [TEE] }));
    expect(chooseOffered(owned, TEE).draft?.top).toBe(TEE);
    expect(chooseOffered(owned, "unknown")).toBe(owned);
    const busy = startBusy(owned, "save");
    expect(chooseOffered(busy, TEE)).toBe(busy);
  });
});
