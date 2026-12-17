import type { HairMode } from "@/lib/sprites/character";
import { DRAFT_SHEET_ID } from "@/lib/sprites/wardrobe";
import { presentCells } from "@/lib/sprites/wardrobe-sheet-frames";
import { wardrobeTemplate } from "@/lib/sprites/wardrobe-template";
import { parsePng } from "@/lib/validate/png";
import { text } from "@/lib/validate/map-item";
import { validateWardrobeSheet } from "@/lib/validate/wardrobe-sheet";
import { WARDROBE_LIMITS, type WardrobeItemDto, type UploadSlot } from "@/lib/wardrobe/types";
import { apiErrorMessage } from "../copy/api";
import { charactersCopy } from "../copy/characters";
import type { MapItemsResult } from "../mapItems/map-items-api";

const e = charactersCopy.upload.errors;
const MAX_CELLS = 8;

export type Px = { width: number; height: number };
export type SheetPixels = Px & { data: Uint8Array | Uint8ClampedArray };
/** Rejects when the browser cannot decode the bytes; resolves null when it decodes but cannot read the pixels. */
export type SheetDecoder = (bytes: Uint8Array<ArrayBuffer>) => Promise<SheetPixels | null>;

export type SheetRead =
  | { ok: true; bytes: Uint8Array<ArrayBuffer>; pixels: SheetPixels | null }
  | {
      ok: false;
      code: "image_too_large" | "image_not_png" | "image_bad_size" | "read_failed";
      px?: Px;
    };

/** Client check before sending: byte size first (no read), then the PNG structure, the size and the decode. */
export async function readSheetFile(
  file: { size: number; arrayBuffer(): Promise<ArrayBuffer> },
  slot: UploadSlot,
  decode: SheetDecoder,
): Promise<SheetRead> {
  const max = WARDROBE_LIMITS.sheetBytes;
  if (file.size > max) return { ok: false, code: "image_too_large" };
  let bytes: Uint8Array<ArrayBuffer>;
  try {
    bytes = new Uint8Array(await file.arrayBuffer());
  } catch {
    return { ok: false, code: "read_failed" };
  }
  if (bytes.length > max) return { ok: false, code: "image_too_large" };
  const png = parsePng(bytes);
  if (!png.ok) return { ok: false, code: "image_not_png" };
  const tpl = wardrobeTemplate(slot);
  if (png.width !== tpl.width || png.height !== tpl.height) {
    return { ok: false, code: "image_bad_size", px: { width: png.width, height: png.height } };
  }
  try {
    return { ok: true, bytes, pixels: await decode(bytes) };
  } catch {
    return { ok: false, code: "image_not_png" };
  }
}

export type SheetVerdict =
  | { ok: true; unchecked: boolean }
  | {
      ok: false;
      code:
        | "image_bad_size"
        | "missing_frame"
        | "background_not_transparent"
        | "no_index_colours"
        | "index_colours_not_allowed";
      cells?: string[];
      px?: Px;
    };

/** The template check on the decoded pixels. `null` pixels (unreadable in this browser) pass as unchecked. */
export function sheetVerdict(
  slot: UploadSlot,
  recolourable: boolean,
  pixels: SheetPixels | null,
): SheetVerdict {
  if (!pixels) return { ok: true, unchecked: true };
  const r = validateWardrobeSheet({ slot, recolourable, ...pixels });
  if (r.ok) return { ok: true, unchecked: false };
  if (r.code === "wrong_size") {
    return {
      ok: false,
      code: "image_bad_size",
      px: { width: pixels.width, height: pixels.height },
    };
  }
  return r.cells ? { ok: false, code: r.code, cells: r.cells } : { ok: false, code: r.code };
}

export type FileState =
  | { kind: "none" }
  | { kind: "checking"; name: string }
  | { kind: "refused"; name: string; code: string; px?: Px }
  | {
      kind: "ready";
      name: string;
      bytes: Uint8Array<ArrayBuffer>;
      pixels: SheetPixels | null;
      url: string;
    };

export type UploadForm = {
  mode: "create" | "replace";
  slot: UploadSlot;
  /** Replace mode: the item whose sheet is replaced. */
  itemId: string | null;
  itemName: string | null;
  name: string;
  recolourable: boolean;
  hairMode: HairMode | null;
  licence: boolean;
  file: FileState;
};

export const createForm = (slot: UploadSlot): UploadForm => ({
  mode: "create",
  slot,
  itemId: null,
  itemName: null,
  name: "",
  recolourable: false,
  hairMode: null,
  licence: false,
  file: { kind: "none" },
});

/** An item in a slot an upload can fill. */
export type UploadItem = WardrobeItemDto & { slot: UploadSlot };

/** Replace takes the slot and the recolourable flag from the stored item (D-J). */
export const replaceForm = (item: WardrobeItemDto): UploadForm => ({
  // Replace is offered only for uploaded items; a builtin item (a starter pet included) never has the button.
  ...createForm(item.slot as UploadSlot),
  mode: "replace",
  itemId: item.id,
  itemName: item.name,
  name: item.name,
  recolourable: item.recolourable,
  hairMode: item.hairMode,
});

/** The verdict for the file as it stands now; null while there is no file or it is being checked. */
export function formVerdict(form: UploadForm): SheetVerdict | null {
  const f = form.file;
  if (f.kind === "refused") {
    return {
      ok: false,
      code: f.code as "image_bad_size",
      ...(f.px ? { px: f.px } : {}),
    };
  }
  if (f.kind !== "ready") return null;
  const recolourable = form.recolourable && (form.slot === "top" || form.slot === "outfit");
  return sheetVerdict(form.slot, recolourable, f.pixels);
}

/**
 * The item of a picked, readable and valid sheet as the sample character would wear it, with the template cells that
 * have art. Headwear with no hair mode chosen yet previews with "full" (`hairDefaulted`). Null otherwise.
 */
export function draftPreview(form: UploadForm): {
  item: UploadItem;
  present: ReadonlySet<string>;
  url: string;
  hairDefaulted: boolean;
} | null {
  const f = form.file;
  if (f.kind !== "ready" || !f.pixels || !formVerdict(form)?.ok) return null;
  const { slot } = form;
  const headwear = slot === "headwear";
  return {
    item: {
      id: DRAFT_SHEET_ID,
      slot,
      builtinKey: null,
      name: form.name,
      recolourable: form.recolourable && (slot === "top" || slot === "outfit"),
      hairMode: headwear ? (form.hairMode ?? "full") : null,
      hidden: false,
      imageVersion: null,
      price: null,
    },
    present: presentCells(slot, f.pixels),
    url: f.url,
    hairDefaulted: headwear && form.hairMode === null,
  };
}

export type UploadGate =
  | { open: true }
  | { open: false; reason: "file" | "name" | "hairMode" | "licence" | "busy" };

export function uploadGate(
  form: UploadForm,
  verdict: SheetVerdict | null,
  busy: boolean,
): UploadGate {
  if (busy) return { open: false, reason: "busy" };
  if (form.file.kind !== "ready" || !verdict || !verdict.ok) return { open: false, reason: "file" };
  if (form.mode === "create") {
    if (text(form.name, WARDROBE_LIMITS.name) === null) return { open: false, reason: "name" };
    if (form.slot === "headwear" && form.hairMode === null) {
      return { open: false, reason: "hairMode" };
    }
  }
  if (!form.licence) return { open: false, reason: "licence" };
  return { open: true };
}

/** Query of `POST /api/wardrobe-items`: only the parameters the slot takes (the server refuses the others). */
export function createQuery(form: UploadForm): string {
  const q = new URLSearchParams();
  q.set("slot", form.slot);
  q.set("name", text(form.name, WARDROBE_LIMITS.name) ?? form.name);
  if (form.recolourable && (form.slot === "top" || form.slot === "outfit")) {
    q.set("recolourable", "true");
  }
  if (form.slot === "headwear" && form.hairMode) q.set("hairMode", form.hairMode);
  q.set("licence", "confirmed");
  return q.toString();
}

/** At most 8 cell labels, then "and N more". */
export function cellList(cells: readonly string[] | undefined): string {
  const all = cells ?? [];
  const shown = all.slice(0, MAX_CELLS).join(", ");
  return all.length > MAX_CELLS ? `${shown} ${e.more(all.length - MAX_CELLS)}` : shown;
}

/** Upload messages: the 64 KB and template-size limits and the 100-item slot limit, never the device-type texts. */
export function uploadErrorMessage(
  code: string,
  slot: UploadSlot,
  extra: { cells?: string[]; px?: Px } = {},
): string {
  switch (code) {
    case "image_too_large":
      return e.tooLarge;
    case "image_not_png":
      return e.notPng;
    case "read_failed":
      return e.readFailed;
    case "image_bad_size": {
      const t = wardrobeTemplate(slot);
      const { px } = extra;
      return e.badSize(t.width, t.height, px ? `${px.width} × ${px.height}` : undefined);
    }
    case "missing_frame":
      return slot === "pet"
        ? e.missingFramePet(cellList(extra.cells))
        : e.missingFrame(cellList(extra.cells));
    case "index_colours_not_allowed":
      return e.indexNotAllowed(cellList(extra.cells));
    case "background_not_transparent":
      return e.background(cellList(extra.cells));
    case "no_index_colours":
      return e.noIndex;
    case "option_limit":
      return e.limit(WARDROBE_LIMITS.perSlot);
    case "image_changed":
      return e.changed;
    case "invalid_option":
      return charactersCopy.errors.invalidOption;
    default:
      return apiErrorMessage(code);
  }
}

export type UploadOutcome =
  | { kind: "saved"; item: WardrobeItemDto }
  | { kind: "gone"; message: string }
  | { kind: "reload"; message: string }
  | { kind: "error"; message: string };

export function uploadOutcome(
  result: MapItemsResult<WardrobeItemDto>,
  slot: UploadSlot,
): UploadOutcome {
  if (result.ok) return { kind: "saved", item: result.value };
  if (result.code === "not_found") return { kind: "gone", message: e.gone };
  const message = uploadErrorMessage(result.code, slot, { cells: result.cells });
  return ["image_changed", "option_limit", "not_allowed"].includes(result.code)
    ? { kind: "reload", message }
    : { kind: "error", message };
}
