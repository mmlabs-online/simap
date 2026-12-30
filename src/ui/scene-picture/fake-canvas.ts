/** For tests: a canvas that records what is drawn on it. */
export type FakeCanvas = HTMLCanvasElement & { calls: [string, unknown[]][]; texts: string[] };

export function fakeCanvas(blob: Blob | null | Error = new Blob(["png"])): FakeCanvas {
  const calls: [string, unknown[]][] = [];
  const texts: string[] = [];
  const ctx = new Proxy<Record<string | symbol, unknown>>(
    {
      measureText: (t: string) => ({ width: [...t].length * 10 }),
      getImageData: () => ({ data: new Uint8ClampedArray(4) }),
    },
    {
      get: (target, name) =>
        target[name] ??
        ((...args: unknown[]) => {
          calls.push([String(name), args]);
          if (name === "fillText") texts.push(String(args[0]));
        }),
      set: () => true,
    },
  );
  return {
    width: 0,
    height: 0,
    calls,
    texts,
    getContext: () => ctx,
    toBlob: (done: (b: Blob | null) => void) => {
      if (blob instanceof Error) throw blob;
      done(blob);
    },
  } as unknown as FakeCanvas;
}
