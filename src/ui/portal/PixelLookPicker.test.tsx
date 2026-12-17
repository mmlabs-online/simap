import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { portalCopy } from "../copy/portal";
import { PixelLookPicker, type PixelLookPickerProps } from "./PixelLookPicker";
import {
  canReset,
  choose,
  isDerived,
  offered,
  pickerLook,
  pickerLookWith,
  pickerPet,
  pickerPetWith,
  type PickerState,
} from "./pixel-look-state";
import {
  item,
  lookDtos,
  lookDtosWithPets,
  readyPicker,
  realAtlas,
  refs,
  shopOn,
  U,
} from "./test-look";
import { SHOP_OFF, type ShopState } from "./wardrobe-shop-state";

const copy = portalCopy.profile.character;

const propsOf = (s: PickerState, p: Partial<PixelLookPickerProps> = {}): PixelLookPickerProps => ({
  groups: s.dtos ? offered(s.dtos, s.saved, s.shop) : null,
  draft: s.draft,
  character: pickerLook(s),
  lookWith: (key, id) => pickerLookWith(s, key, id),
  pet: pickerPet(s),
  petWith: (id) => pickerPetWith(s, id),
  isDerived: isDerived(s),
  optionsStatus: s.optionsStatus,
  lookFailed: s.lookStatus === "failed",
  locked: false,
  canReset: canReset(s),
  atlas: null,
  atlasFailed: false,
  onChoose: () => {},
  onReset: () => {},
  onRetry: () => {},
  shop: s.shop,
  onUnlock: () => {},
  onShopRetry: () => {},
  ...p,
});
const render = (s: PickerState = readyPicker(refs()), p: Partial<PixelLookPickerProps> = {}) =>
  renderToStaticMarkup(<PixelLookPicker {...propsOf(s, p)} />);
const count = (html: string, re: RegExp) => (html.match(re) ?? []).length;
const fieldset = (html: string, key: string) =>
  html.match(new RegExp(`<fieldset(?:(?!</fieldset>).)*pixel-look-${key}.*?</fieldset>`, "s"))![0];

describe("PixelLookPicker pets", () => {
  it("Pet section: legend Pet, No pet first and checked, priced pet with price and Unlock, owned under Owned; no pets -> empty note", () => {
    const base = readyPicker(null, lookDtosWithPets());
    const html = render({ ...base, shop: shopOn() });
    const pet = fieldset(html, "pet");
    expect(html).toContain(`>${copy.layers.pet}</legend>`);
    expect(pet.indexOf(copy.noPet)).toBeLessThan(pet.indexOf("Cat_orange"));
    expect(pet.match(/<input[^>]*value=""[^>]*>/)![0]).toContain('checked=""');
    expect(count(pet, /type="radio"/g)).toBe(2);
    expect(pet).not.toContain(copy.shop.unlock);
    expect(pet).toContain(copy.shop.lockedName("Shiba", 100).split(",")[0]);
    expect(pet).toMatch(/<button[^>]*aria-label="[^"]*Shiba[^"]*, locked,[^>]*>/);
    const withOwned = render({ ...base, shop: shopOn({ owned: [U("item-shiba")] }) });
    expect(fieldset(withOwned, "pet")).toContain(copy.shop.owned);
    const none = render(readyPicker(null));
    expect(fieldset(none, "pet")).toContain(copy.noPets);
  });
});

describe("PixelLookPicker", () => {
  it("renders 9 fieldsets with legends in order; swatches named by the org's names (aria-label), not 'Option n of m'", () => {
    const html = render();
    expect(count(html, /<fieldset/g)).toBe(9 + 2);
    const legends = [...html.matchAll(/<legend[^>]*>([^<]*)<\/legend>/g)]
      .map((m) => m[1])
      .filter((l) => l !== copy.poseLegend && l !== copy.facingLegend);
    const order = [
      "skin",
      "hair",
      "shirt",
      "pants",
      "style",
      "top",
      "headwear",
      "face",
      "pet",
    ] as const;
    expect(legends).toEqual(order.map((k) => copy.layers[k]));
    expect(html).toContain('aria-label="Skin 2"');
    expect(html).not.toMatch(/ of \d/);
    expect(count(fieldset(html, "skin"), /type="radio"/g)).toBe(3);
    expect(count(fieldset(html, "style"), /type="radio"/g)).toBe(3);
  });

  it("hidden rows not worn are not rendered; the worn hidden one is, with its caption, and is checked", () => {
    const dtos = lookDtos();
    dtos.options.colours.skin[0].hidden = true;
    dtos.options.colours.skin[1].hidden = true;
    const html = render(readyPicker(refs(), dtos));
    const skin = fieldset(html, "skin");
    expect(skin).not.toContain('aria-label="Skin 1"');
    expect(skin).toContain(`aria-label="Skin 2, ${copy.notOffered}"`);
    expect(skin).toContain(copy.notOffered);
    expect(count(skin, /type="radio"/g)).toBe(2);
    expect(skin.match(/<input[^>]*aria-label="Skin 2[^>]*>/)![0]).toContain('checked=""');
  });

  it('item groups have "None" (checked when the slot is empty); an empty group shows only "None" and "No items offered yet"; outfit items carry the "Outfit" tag', () => {
    const dtos = lookDtos();
    dtos.items.items.face = [];
    const html = render(readyPicker(refs(), dtos));
    const face = fieldset(html, "face");
    expect(count(face, /type="radio"/g)).toBe(1);
    expect(face).toContain(copy.none);
    expect(face).toContain(copy.noItems);
    expect(face).toContain('checked=""');
    const top = fieldset(html, "top");
    expect(count(top, /type="radio"/g)).toBe(1 + 3);
    expect(count(top, new RegExp(copy.outfitTag, "g"))).toBe(2);
    const s = choose(readyPicker(refs(), dtos), "headwear", U("item-peaked-cap"));
    const head = fieldset(render(s), "headwear");
    expect(head.match(/<input[^>]*value=""[^>]*>/)![0]).not.toContain('checked=""');
  });

  it("options loading: aria-busy and no group is clickable; locked disables radios and Reset", () => {
    const loading = render({ ...readyPicker(), optionsStatus: "loading", dtos: null, draft: null });
    expect(loading).toContain('aria-busy="true"');
    expect(count(loading, /type="radio"/g)).toBe(0);
    const html = render(readyPicker(refs()), { locked: true });
    const radios = html
      .match(/<input[^>]*type="radio"[^>]*>/g)!
      .filter((r) => !r.includes('name="look-'));
    expect(radios.length).toBeGreaterThan(0);
    for (const r of radios) expect(r).toContain('disabled=""');
    expect(html.match(/<button[^>]*>/g)!.at(-1)).toContain('disabled=""');
  });

  it("options failed: the message and a Retry button, no option groups", () => {
    const html = render({ ...readyPicker(), optionsStatus: "failed", dtos: null, draft: null });
    expect(html).toContain(copy.optionsFailed);
    expect(html).toContain(copy.retry);
    expect(count(html, /<fieldset/g)).toBe(0);
  });

  it("the selected option carries the check icon (not colour alone); radios share a name per group", () => {
    const html = render();
    expect(count(fieldset(html, "skin"), />check<\/span>/g)).toBe(1);
    expect(count(fieldset(html, "style"), />check<\/span>/g)).toBe(1);
    expect(count(fieldset(html, "face"), />check<\/span>/g)).toBe(1);
    for (const key of ["skin", "hair", "style", "shirt", "pants", "top", "headwear", "face"]) {
      const names = new Set(fieldset(html, key).match(/name="[^"]*"/g));
      expect(names).toEqual(new Set([`name="pixel-look-${key}"`]));
    }
  });

  it("swatch and card labels carry the kit 44 px classes and the focus ring", () => {
    const labels = render().match(/<label[^>]*>/g)!;
    for (const l of labels) {
      expect(l).toContain("min-h-control");
      expect(l).toContain("min-w-control");
      expect(l).toContain("has-[:focus-visible]:outline-focus");
      expect(l).not.toContain("opacity-");
    }
  });

  it("isDerived shows the automatic line; the load failure line shows only when the look failed; the stage and the grid render with an atlas", () => {
    expect(render(readyPicker(null), { isDerived: true })).toContain(copy.automatic);
    expect(render()).not.toContain(copy.automatic);
    expect(render()).not.toContain(copy.loadFailed);
    expect(render(readyPicker(refs()), { lookFailed: true })).toContain(copy.loadFailed);
    const html = render(readyPicker(refs()), { atlas: realAtlas });
    expect(html).toContain(`>${copy.poseLegend}<`);
    expect(html).toContain('aria-labelledby="pixel-look-heading"');
  });

  it("Reset character is disabled when !canReset or locked", () => {
    const reset = (p: Partial<PixelLookPickerProps>) =>
      render(readyPicker(refs()), p)
        .match(/<button[^>]*>/g)!
        .at(-1)!;
    expect(reset({ canReset: true })).not.toContain('disabled=""');
    expect(reset({ canReset: false })).toContain('disabled=""');
    expect(reset({ locked: true })).toContain('disabled=""');
  });

  it("an item without art is not offered (uploads)", () => {
    const dtos = lookDtos();
    dtos.items.items.face.push(item("face", null, { imageVersion: null }));
    const html = render(readyPicker(refs(), dtos));
    expect(count(fieldset(html, "face"), /type="radio"/g)).toBe(2);
  });
});

describe("PixelLookPicker shop", () => {
  const pricedDtos = () => {
    const dtos = lookDtos();
    dtos.items.items.top[0] = { ...dtos.items.items.top[0], price: 250 };
    return dtos;
  };
  const withShop = (shop: ShopState, dtos = pricedDtos()) => {
    const s = readyPicker(refs(), dtos);
    return withShopState(s, shop);
  };
  const withShopState = (s: PickerState, shop: ShopState): PickerState => ({ ...s, shop });

  it("points off: no balance line, no price, no Unlock, no Owned heading; priced items are selectable", () => {
    const html = render(withShop(SHOP_OFF));
    expect(html).not.toContain("You have");
    expect(html).not.toContain("250 cookies");
    expect(html).not.toContain(copy.shop.unlock);
    expect(html).not.toContain(`>${copy.shop.owned}<`);
    expect(fieldset(html, "top")).not.toMatch(/aria-label="Tee, locked/);
  });

  it("shop on: no balance line; locked card is a button named with price, price inside the card with a lock icon", () => {
    const html = render(withShop(shopOn()));
    expect(html).not.toContain("You have");
    const top = fieldset(html, "top");
    const btn = top.match(
      /<button[^>]*aria-label="Tee, locked, 250 cookies"[^>]*>(.*?)<\/button>/s,
    )!;
    expect(btn[0]).toContain('type="button"');
    expect(btn[0]).toContain("border-dashed");
    expect(btn[1]).toContain(">lock<");
    expect(btn[1]).toContain("250 cookies");
    expect(top).not.toMatch(/<input[^>]*aria-label="Tee, locked/);
    expect(html).not.toMatch(/aria-label="[^"]*<img/);
  });

  it("no Unlock button outside a card; a short balance does not change the card", () => {
    for (const spend of [300, 210]) {
      const html = render(withShop(shopOn({ spend })));
      expect(html).not.toContain(copy.shop.unlock);
      expect(html).not.toContain("You need");
    }
  });

  it("locked=true (saving) disables the locked card", () => {
    expect(
      render(withShop(shopOn()), { locked: true }).match(/<button[^>]*Tee, locked[^>]*>/)![0],
    ).toContain('disabled=""');
  });

  it("owned items sit first under an Owned heading and are selectable", () => {
    const dtos = pricedDtos();
    const html = render(withShop(shopOn({ owned: [dtos.items.items.top[0].id] }), dtos));
    const top = fieldset(html, "top");
    expect(top).toContain(`>${copy.shop.owned}<`);
    expect(top.indexOf(copy.shop.owned)).toBeLessThan(top.indexOf("Casual"));
    expect(top).toContain('aria-label="Tee, owned"');
    expect(top).not.toMatch(/<input[^>]*disabled[^>]*aria-label="Tee, owned"/);
    expect(top).not.toContain("Unlock Tee");
  });

  it("notice: status role for a status tone, alert for an error", () => {
    const ok = render(withShop(shopOn({ notice: { tone: "status", text: "DONE" } })));
    expect(ok).toMatch(/role="status"[^>]*>DONE</);
    const bad = render(withShop(shopOn({ notice: { tone: "error", text: "BAD" } })));
    expect(bad).toMatch(/role="alert"[^>]*>BAD</);
  });

  it("balance failed: message and Try again", () => {
    const html = render(withShop(shopOn({ balanceStatus: "failed", spend: null })));
    expect(html).toContain(copy.shop.balanceFailed);
    expect(html).toContain(`>${copy.shop.retry}<`);
  });

  it("worn before pricing: price and an in-card Unlock shown, card not locked, keep hint", () => {
    const dtos = pricedDtos();
    const s = withShopState(readyPicker(refs({ top: dtos.items.items.top[0].id }), dtos), shopOn());
    const html = render(s);
    expect(html).not.toContain("Tee, locked");
    expect(html).toContain("250 cookies");
    expect(html).toContain(copy.shop.keepHint);
  });

  it("every radio has an aria-label from copy, none matches a UUID", () => {
    const html = render(readyPicker(null, lookDtosWithPets()), { atlas: realAtlas });
    const inputs = html.match(/<input[^>]*type="radio"[^>]*name="pixel-look-[^>]*>/g)!;
    expect(inputs.length).toBeGreaterThan(10);
    for (const i of inputs) {
      const label = /aria-label="([^"]*)"/.exec(i);
      expect(label, i).not.toBeNull();
      expect(label![1]).not.toMatch(/[0-9a-f]{8}-[0-9a-f]{4}-/);
    }
  });

  it("swatch label has title=name and the input aria-label=name", () => {
    const sk = fieldset(render(), "skin");
    expect(sk).toMatch(/<label[^>]*title="Skin 2"/);
    expect(sk).toContain('aria-label="Skin 2"');
  });

  it("selection uses workspace-primary and a check icon; no pixel-primary ring", () => {
    const html = render();
    expect(html).toContain("has-[:checked]:ring-workspace-primary");
    expect(html).toContain("has-[:checked]:border-workspace-primary");
    expect(html).not.toContain("pixel-primary");
  });

  it("options: colour groups share a 2-column grid first; card groups are full-width equal-card grids", () => {
    const html = render();
    expect(html).toMatch(/class="@container"/);
    const colours =
      /<div class="grid grid-cols-1 gap-3 @lg:grid-cols-2">(.*?)<\/fieldset><\/div>/s.exec(
        html,
      )![1];
    for (const k of ["skin", "hair", "shirt", "pants"])
      expect(colours).toContain(`pixel-look-${k}`);
    for (const k of ["style", "top", "headwear", "face", "pet"]) {
      expect(colours).not.toContain(`pixel-look-${k}`);
      expect(html.indexOf(`pixel-look-${k}`)).toBeGreaterThan(html.indexOf("pixel-look-pants"));
    }
    expect(html).toContain("grid grid-cards gap-1");
    expect(html).not.toContain("grid-cols-3");
    expect(html).toContain("scroll-mt-look-stage");
  });
});
