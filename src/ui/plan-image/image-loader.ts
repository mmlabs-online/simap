export type PlanImageState = {
  status: "none" | "loading" | "ready" | "error";
  source: CanvasImageSource | null;
  width: number;
  height: number;
};

type Options = {
  load: (roomId: string) => Promise<Blob | null>;
  create: (blob: Blob) => string;
  revoke: (url: string) => void;
  /** Decodes a blob URL; null when it is not a usable image. */
  decode: (url: string) => Promise<CanvasImageSource | null>;
  onChange: () => void;
};

const NONE: PlanImageState = { status: "none", source: null, width: 0, height: 0 };

function sizeOf(s: CanvasImageSource): { width: number; height: number } {
  const o = s as { naturalWidth?: number; naturalHeight?: number; width?: number; height?: number };
  return { width: o.naturalWidth ?? o.width ?? 0, height: o.naturalHeight ?? o.height ?? 0 };
}

/**
 * One fetch and one decode per `(room, version)` of a room's plan image (LAY-08 phase 2); a version change revokes the
 * old blob URL and loads again, a null version clears it. A late reply for an older request is dropped. No React.
 */
export function createPlanImageLoader({ load, create, revoke, decode, onChange }: Options) {
  let current: { roomId: string; version: number } | null = null;
  let url: string | null = null;
  let token = 0;
  let disposed = false;
  let state: PlanImageState = NONE;

  const set = (next: PlanImageState) => {
    state = next;
    onChange();
  };
  const drop = () => {
    if (url) revoke(url);
    url = null;
  };

  async function start() {
    const mine = ++token;
    const want = current;
    if (!want) return;
    drop();
    set({ ...NONE, status: "loading" });
    let made: string | null = null;
    try {
      const blob = await load(want.roomId);
      if (mine !== token || disposed) return;
      if (!blob) throw new Error("no image");
      made = create(blob);
      const source = await decode(made);
      if (!source) throw new Error("not an image");
      if (mine !== token || disposed) {
        revoke(made);
        return;
      }
      url = made;
      set({ status: "ready", source, ...sizeOf(source) });
    } catch {
      if (made) revoke(made);
      if (mine !== token || disposed) return;
      set({ ...NONE, status: "error" });
    }
  }

  return {
    sync(roomId: string, version: number | null) {
      if (disposed) return;
      if (version === null) {
        if (!current && state.status === "none") return;
        token++;
        current = null;
        drop();
        set(NONE);
        return;
      }
      if (current?.roomId === roomId && current.version === version) return;
      current = { roomId, version };
      void start();
    },
    retry() {
      if (!disposed && state.status === "error") void start();
    },
    state: () => state,
    dispose() {
      disposed = true;
      token++;
      current = null;
      drop();
    },
  };
}

export type PlanImageLoader = ReturnType<typeof createPlanImageLoader>;
