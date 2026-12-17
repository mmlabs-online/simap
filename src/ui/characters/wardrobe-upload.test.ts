import { describe, expect, it, vi } from "vitest";
import { INDEX_COLOURS } from "@/lib/sprites/palette";
import { DRAFT_SHEET_ID } from "@/lib/sprites/wardrobe";
import { wardrobeTemplate } from "@/lib/sprites/wardrobe-template";
import { validateWardrobeCreateQuery } from "@/lib/validate/wardrobe-upload";
import type { UploadSlot } from "@/lib/wardrobe/types";
import { pngChunk, pngOf } from "@/test/photo-fixtures";
import { apiErrorMessage } from "../copy/api";
import { charactersCopy } from "../copy/characters";
import { item } from "./test-wardrobe";
import {
  cellList,
  createForm,
  createQuery,
  draftPreview,
  formVerdict,
  readSheetFile,
  replaceForm,
  sheetVerdict,
  uploadErrorMessage,
  uploadGate,
  uploadOutcome,
  type SheetPixels,
  type UploadForm,
} from "./wardrobe-upload";

const OTHER = [10, 20, 30];

/** A synthetic sheet: a few opaque pixels in every required cell, the rest transparent. */
function sheet(slot: UploadSlot, rgb: readonly number[] = OTHER): SheetPixels {
  const t = wardrobeTemplate(slot);
  const data = new Uint8Array(t.width * t.height * 4);
  for (const c of t.cells) {
    if (!c.required) continue;
    const [x, y] = c.rect;
    for (let dy = 4; dy < 10; dy++)
      for (let dx = 4; dx < 10; dx++) {
        data.set([rgb[0], rgb[1], rgb[2], 255], ((y + dy) * t.width + x + dx) * 4);
      }
  }
  return { width: t.width, height: t.height, data };
}
const file = (bytes: Uint8Array, size = bytes.length) => ({
  size,
  arrayBuffer: vi.fn(async () => bytes.buffer.slice(0) as ArrayBuffer),
});
const px = (slot: UploadSlot) => wardrobeTemplate(slot);
const validPng = (slot: UploadSlot) => pngOf(px(slot).width, px(slot).height);
const ready = (form: UploadForm, pixels: SheetPixels | null = sheet(form.slot)): UploadForm => ({
  ...form,
  file: { kind: "ready", name: "a.png", bytes: new Uint8Array(1), pixels, url: "blob:x" },
});
const gate = (f: UploadForm, busy = false) => uploadGate(f, formVerdict(f), busy);

describe("readSheetFile", () => {
  it("a file over 64 KB is image_too_large without reading it", async () => {
    const f = file(new Uint8Array(1), 65537);
    const decode = vi.fn();
    expect(await readSheetFile(f, "top", decode)).toEqual({ ok: false, code: "image_too_large" });
    expect(f.arrayBuffer).not.toHaveBeenCalled();
    expect(decode).not.toHaveBeenCalled();
  });

  it("a read failure is read_failed", async () => {
    const f = {
      size: 10,
      arrayBuffer: async () => {
        throw new Error("x");
      },
    };
    expect(await readSheetFile(f, "top", vi.fn())).toEqual({ ok: false, code: "read_failed" });
  });

  it("not a PNG, and an APNG, are image_not_png without decoding", async () => {
    const decode = vi.fn();
    expect(await readSheetFile(file(new Uint8Array(40)), "top", decode)).toEqual({
      ok: false,
      code: "image_not_png",
    });
    const apng = pngOf(160, 336, { before: [pngChunk("acTL", new Uint8Array(8))] });
    expect(await readSheetFile(file(apng), "top", decode)).toEqual({
      ok: false,
      code: "image_not_png",
    });
    expect(decode).not.toHaveBeenCalled();
  });

  it("a valid PNG of the wrong size is image_bad_size with its size", async () => {
    const decode = vi.fn();
    expect(await readSheetFile(file(pngOf(160, 48)), "top", decode)).toEqual({
      ok: false,
      code: "image_bad_size",
      px: { width: 160, height: 48 },
    });
    expect(decode).not.toHaveBeenCalled();
  });

  it("a decoder that rejects is image_not_png; one that resolves null is ok with null pixels", async () => {
    const bytes = validPng("top");
    expect(
      await readSheetFile(file(bytes), "top", async () => {
        throw new Error("bad");
      }),
    ).toEqual({ ok: false, code: "image_not_png" });
    const r = await readSheetFile(file(bytes), "top", async () => null);
    expect(r).toMatchObject({ ok: true, pixels: null });
  });

  it("a valid sheet returns the same bytes and the decoded pixels", async () => {
    const bytes = validPng("face");
    const pixels = sheet("face");
    const r = await readSheetFile(file(bytes), "face", async () => pixels);
    expect(r).toMatchObject({ ok: true, pixels });
    if (r.ok) expect(Array.from(r.bytes)).toEqual(Array.from(bytes));
  });
});

describe("sheetVerdict", () => {
  it("null pixels pass as unchecked", () => {
    expect(sheetVerdict("top", true, null)).toEqual({ ok: true, unchecked: true });
  });

  it("an empty required cell is missing_frame with its label", () => {
    const s = sheet("top");
    const cell = px("top").cells.find((c) => c.label === "walk.e.2")!;
    const [x, y, w, h] = cell.rect;
    for (let dy = 0; dy < h; dy++)
      for (let dx = 0; dx < w; dx++) s.data[((y + dy) * s.width + x + dx) * 4 + 3] = 0;
    expect(sheetVerdict("top", false, s)).toEqual({
      ok: false,
      code: "missing_frame",
      cells: ["walk.e.2"],
    });
  });

  it("a fully opaque required cell is background_not_transparent with its label", () => {
    const s = sheet("face");
    const [x, y, w, h] = px("face").cells.find((c) => c.label === "s")!.rect;
    for (let dy = 0; dy < h; dy++)
      for (let dx = 0; dx < w; dx++) s.data.set([1, 2, 3, 255], ((y + dy) * s.width + x + dx) * 4);
    expect(sheetVerdict("face", false, s)).toEqual({
      ok: false,
      code: "background_not_transparent",
      cells: ["s"],
    });
  });

  it("pet: index_colours_not_allowed with the cells that hold an index colour", () => {
    const s = sheet("pet", INDEX_COLOURS[0]);
    const r = sheetVerdict("pet", false, s);
    expect(r).toMatchObject({ ok: false, code: "index_colours_not_allowed" });
    expect((r as { cells: string[] }).cells).toHaveLength(16);
    expect(sheetVerdict("pet", false, sheet("pet"))).toEqual({ ok: true, unchecked: false });
  });

  it("no index colours fails only when recolourable", () => {
    const s = sheet("top");
    expect(sheetVerdict("top", false, s)).toEqual({ ok: true, unchecked: false });
    expect(sheetVerdict("top", true, s)).toEqual({ ok: false, code: "no_index_colours" });
    expect(sheetVerdict("top", true, sheet("top", INDEX_COLOURS[0]))).toEqual({
      ok: true,
      unchecked: false,
    });
  });

  it("pixels of the wrong size give image_bad_size with their size", () => {
    expect(sheetVerdict("top", false, { width: 2, height: 2, data: new Uint8Array(16) })).toEqual({
      ok: false,
      code: "image_bad_size",
      px: { width: 2, height: 2 },
    });
  });
});

describe("uploadGate", () => {
  const top = () => ({ ...ready(createForm("top")), name: "Áo dài đỏ", licence: true });

  it("create: open when everything is set; a Vietnamese name is valid", () => {
    expect(gate(top())).toEqual({ open: true });
  });

  it("create: blocked reasons", () => {
    expect(gate({ ...top(), file: { kind: "none" } })).toEqual({ open: false, reason: "file" });
    expect(gate({ ...top(), file: { kind: "checking", name: "a" } })).toEqual({
      open: false,
      reason: "file",
    });
    expect(gate({ ...top(), file: { kind: "refused", name: "a", code: "image_not_png" } })).toEqual(
      { open: false, reason: "file" },
    );
    expect(gate({ ...top(), recolourable: true })).toEqual({ open: false, reason: "file" });
    for (const name of ["", "   ", "x".repeat(41)]) {
      expect(gate({ ...top(), name })).toEqual({ open: false, reason: "name" });
    }
    const cap = { ...ready(createForm("headwear")), name: "Cap", licence: true };
    expect(gate(cap)).toEqual({ open: false, reason: "hairMode" });
    expect(gate({ ...cap, hairMode: "trim" })).toEqual({ open: true });
    expect(gate({ ...top(), licence: false })).toEqual({ open: false, reason: "licence" });
    expect(gate(top(), true)).toEqual({ open: false, reason: "busy" });
  });

  it("replace needs only a ready, passing file and the licence", () => {
    const f = ready(replaceForm(item("top", 3, { builtinKey: null, recolourable: false })));
    expect(gate(f)).toEqual({ open: false, reason: "licence" });
    expect(gate({ ...f, licence: true })).toEqual({ open: true });
    expect(gate({ ...f, licence: true }, true)).toEqual({ open: false, reason: "busy" });
  });
});

describe("createQuery", () => {
  const q = (f: UploadForm) => createQuery(f);
  it("sends only the parameters the slot takes", () => {
    const top = { ...createForm("top"), name: "Áo dài đỏ", recolourable: true, licence: true };
    expect(q(top)).toBe(
      new URLSearchParams({
        slot: "top",
        name: "Áo dài đỏ",
        recolourable: "true",
        licence: "confirmed",
      }).toString(),
    );
    const cap = { ...createForm("headwear"), name: " Cap ", hairMode: "full" as const };
    expect(q(cap)).toBe("slot=headwear&name=Cap&hairMode=full&licence=confirmed");
    expect(q({ ...createForm("face"), name: "Glasses", recolourable: true })).toBe(
      "slot=face&name=Glasses&licence=confirmed",
    );
  });

  it("createQuery for pet has slot, name, licence only", () => {
    const pet = {
      ...createForm("pet"),
      name: "Mèo",
      recolourable: true,
      hairMode: "full" as const,
    };
    expect(q(pet)).toBe(
      new URLSearchParams({ slot: "pet", name: "Mèo", licence: "confirmed" }).toString(),
    );
  });

  it("every result passes the server's query validator with the same name", () => {
    const forms: UploadForm[] = [
      { ...createForm("top"), name: "Áo  dài đỏ", recolourable: true },
      { ...createForm("outfit"), name: "Outfit" },
      { ...createForm("headwear"), name: "Mũ", hairMode: "hidden" },
      { ...createForm("face"), name: "Kính" },
    ];
    for (const f of forms) {
      const r = validateWardrobeCreateQuery(new URLSearchParams(q(f)));
      expect(r.ok).toBe(true);
      if (r.ok) expect(r.value.name).toBe(f.name.replace(/\s+/g, " ").normalize("NFC"));
    }
  });
});

describe("uploadErrorMessage", () => {
  const e = charactersCopy.upload.errors;
  it("names the 64 KB limit, the slot size and the 100-item limit", () => {
    expect(uploadErrorMessage("image_too_large", "top")).toContain("64 KB");
    expect(uploadErrorMessage("image_too_large", "top")).not.toContain("100 KB");
    expect(uploadErrorMessage("image_bad_size", "top")).toBe(e.badSize(160, 336));
    expect(uploadErrorMessage("image_bad_size", "face")).toBe(e.badSize(160, 48));
    expect(uploadErrorMessage("image_bad_size", "top", { px: { width: 3, height: 4 } })).toContain(
      "yours is 3 × 4",
    );
    expect(uploadErrorMessage("option_limit", "top")).toContain("100 items");
    expect(uploadErrorMessage("option_limit", "top")).not.toContain("colours");
    expect(uploadErrorMessage("image_not_png", "top")).toContain("APNG");
    expect(uploadErrorMessage("no_index_colours", "top")).toBe(e.noIndex);
  });

  it("index_colours_not_allowed and pet missing_frame have their own texts", () => {
    expect(uploadErrorMessage("index_colours_not_allowed", "pet", { cells: ["sleep"] })).toBe(
      e.indexNotAllowed("sleep"),
    );
    expect(uploadErrorMessage("missing_frame", "pet", { cells: ["sleep"] })).toBe(
      e.missingFramePet("sleep"),
    );
    expect(uploadErrorMessage("missing_frame", "top", { cells: ["s"] })).toBe(e.missingFrame("s"));
    expect(uploadErrorMessage("image_bad_size", "pet")).toBe(e.badSize(128, 128));
  });

  it("lists cells, capped at 8 plus 'and N more'", () => {
    expect(uploadErrorMessage("missing_frame", "top", { cells: ["s", "walk.e.2"] })).toContain(
      "s, walk.e.2",
    );
    expect(uploadErrorMessage("background_not_transparent", "top", { cells: ["n"] })).toContain(
      "n.",
    );
    const ten = Array.from({ length: 10 }, (_, i) => `c${i}`);
    expect(cellList(ten)).toBe("c0, c1, c2, c3, c4, c5, c6, c7 and 2 more");
    expect(cellList(ten.slice(0, 8))).toBe("c0, c1, c2, c3, c4, c5, c6, c7");
  });

  it("falls back to apiErrorMessage", () => {
    expect(uploadErrorMessage("licence_not_confirmed", "top")).toBe(
      apiErrorMessage("licence_not_confirmed"),
    );
    expect(uploadErrorMessage("nonsense", "top")).toBe(apiErrorMessage("nonsense"));
  });
});

describe("uploadOutcome", () => {
  const dto = item("top", 1, { builtinKey: null });
  it("maps results to saved, gone, reload or error", () => {
    expect(uploadOutcome({ ok: true, value: dto }, "top")).toEqual({ kind: "saved", item: dto });
    expect(uploadOutcome({ ok: false, code: "not_found" }, "top").kind).toBe("gone");
    expect(uploadOutcome({ ok: false, code: "image_changed" }, "top").kind).toBe("reload");
    expect(uploadOutcome({ ok: false, code: "option_limit" }, "top").kind).toBe("reload");
    expect(uploadOutcome({ ok: false, code: "not_allowed" }, "top").kind).toBe("reload");
    const m = uploadOutcome({ ok: false, code: "missing_frame", cells: ["s", "e"] }, "top");
    expect(m).toMatchObject({ kind: "error" });
    expect(m.kind === "error" && m.message).toContain("s, e");
    expect(uploadOutcome({ ok: false, code: "unavailable" }, "top").kind).toBe("error");
  });
});

describe("draftPreview", () => {
  it("null without a ready file, with null pixels or with a failing verdict", () => {
    expect(draftPreview(createForm("top"))).toBeNull();
    expect(draftPreview(ready(createForm("top"), null))).toBeNull();
    const t = wardrobeTemplate("top");
    const blank = {
      width: t.width,
      height: t.height,
      data: new Uint8Array(t.width * t.height * 4),
    };
    expect(draftPreview(ready(createForm("top"), blank))).toBeNull();
  });

  it("slot, recolourable (top and outfit only) and present cells come from the form", () => {
    const top = draftPreview(
      ready(
        { ...createForm("top"), name: "T", recolourable: true },
        sheet("top", INDEX_COLOURS[0]),
      ),
    )!;
    expect(top.item).toMatchObject({
      id: DRAFT_SHEET_ID,
      slot: "top",
      builtinKey: null,
      name: "T",
    });
    expect(top.item.recolourable).toBe(true);
    expect(top.item.hairMode).toBeNull();
    expect(top.url).toBe("blob:x");
    expect(top.present.has("stand.s")).toBe(true);
    expect(top.present.has("stand.w")).toBe(false);
    const face = draftPreview(ready({ ...createForm("face"), recolourable: true }))!;
    expect(face.item.recolourable).toBe(false);
  });

  it("draftPreview for a pet gives the draft pet item and its present cells", () => {
    const p = draftPreview(ready({ ...createForm("pet"), name: "Cat" }))!;
    expect(p.item).toMatchObject({
      id: DRAFT_SHEET_ID,
      slot: "pet",
      builtinKey: null,
      name: "Cat",
    });
    expect(p.item.recolourable).toBe(false);
    expect(p.item.hairMode).toBeNull();
    expect(p.present.size).toBe(16);
  });

  it("headwear with hairMode null previews as full and flags it; a chosen mode is kept", () => {
    const d = draftPreview(ready(createForm("headwear")))!;
    expect(d.item.hairMode).toBe("full");
    expect(d.hairDefaulted).toBe(true);
    const chosen = draftPreview(ready({ ...createForm("headwear"), hairMode: "trim" }))!;
    expect(chosen.item.hairMode).toBe("trim");
    expect(chosen.hairDefaulted).toBe(false);
    const replace = draftPreview(ready(replaceForm(item("headwear", 0, { hairMode: "hidden" }))))!;
    expect(replace.item.hairMode).toBe("hidden");
    expect(replace.hairDefaulted).toBe(false);
  });
});
