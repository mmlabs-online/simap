import { presentCells } from "@/lib/sprites/wardrobe-sheet-frames";
import { wardrobeTemplate } from "@/lib/sprites/wardrobe-template";
import type { WardrobeSlot } from "@/lib/wardrobe/types";

export type SheetPixels = { width: number; height: number; data: Uint8Array | Uint8ClampedArray };
export type SheetEntry = { id: string; version: number; slot: WardrobeSlot };
/** A sheet whose image and present cells were published together. */
export type ReadySheet = { image: CanvasImageSource; present: ReadonlySet<string> };

type Options = {
  load: (id: string) => Promise<Blob | null>;
  create: (blob: Blob) => string;
  revoke: (url: string) => void;
  /** Loads a blob URL; null when it is not a usable image. */
  loadImage: (url: string) => Promise<CanvasImageSource | null>;
  /** Decodes the blob to RGBA; null when the pixels cannot be read. */
  decodePixels: (blob: Blob) => Promise<SheetPixels | null>;
  onChange: () => void;
};

type State =
  | { status: "loading" }
  | { status: "failed" }
  | { status: "ready"; sheet: ReadySheet; url: string };

const MAX_IN_FLIGHT = 4;
const keyOf = (id: string, version: number) => `${id}@${version}`;

/**
 * One fetch and decode per `{id, version}`, at most 4 at a time. A key is published once, with its image and present
 * cells together. Any failing step gives "failed", kept until `drop(id)` or a new version of that id is wanted. No React.
 */
export function createWardrobeSheets({
  load,
  create,
  revoke,
  loadImage,
  decodePixels,
  onChange,
}: Options) {
  const states = new Map<string, State & { id: string }>();
  const queue: { key: string; entry: SheetEntry }[] = [];
  let inFlight = 0;
  let disposed = false;

  const release = (key: string) => {
    const s = states.get(key);
    if (s?.status === "ready") revoke(s.url);
    states.delete(key);
    const queued = queue.findIndex((q) => q.key === key);
    if (queued >= 0) queue.splice(queued, 1);
  };

  async function run({ id, slot }: SheetEntry): Promise<State> {
    let url: string | null = null;
    try {
      const blob = await load(id);
      if (!blob) return { status: "failed" };
      const pixels = await decodePixels(blob);
      const t = wardrobeTemplate(slot);
      if (!pixels || pixels.width !== t.width || pixels.height !== t.height) {
        return { status: "failed" };
      }
      url = create(blob);
      const image = await loadImage(url);
      if (!image) {
        revoke(url);
        return { status: "failed" };
      }
      return { status: "ready", sheet: { image, present: presentCells(slot, pixels) }, url };
    } catch {
      if (url) revoke(url);
      return { status: "failed" };
    }
  }

  function pump() {
    while (!disposed && inFlight < MAX_IN_FLIGHT && queue.length > 0) {
      const { key, entry } = queue.shift()!;
      inFlight++;
      const mine = states.get(key);
      void run(entry).then((result) => {
        inFlight--;
        if (disposed || states.get(key) !== mine) {
          // Dropped or replaced meanwhile: the result is not wanted.
          if (result.status === "ready") revoke(result.url);
        } else {
          states.set(key, { ...result, id: entry.id });
          onChange();
        }
        pump();
      });
    }
  }

  return {
    /** Starts the entries not seen yet. Other versions of the same id are dropped (the sheet was replaced). */
    want(entries: readonly SheetEntry[]) {
      if (disposed) return;
      for (const entry of entries) {
        const key = keyOf(entry.id, entry.version);
        for (const [k, s] of [...states]) if (s.id === entry.id && k !== key) release(k);
        if (states.has(key)) continue;
        states.set(key, { status: "loading", id: entry.id });
        queue.push({ key, entry });
      }
      pump();
    },
    get(id: string, version: number): ReadySheet | "loading" | "failed" | null {
      const s = states.get(keyOf(id, version));
      if (!s) return null;
      return s.status === "ready" ? s.sheet : s.status;
    },
    drop(id: string) {
      for (const [k, s] of [...states]) if (s.id === id) release(k);
    },
    dispose() {
      disposed = true;
      for (const k of [...states.keys()]) release(k);
      queue.length = 0;
    },
  };
}
