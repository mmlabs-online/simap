"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { createPlanImageLoader, type PlanImageLoader, type PlanImageState } from "./image-loader";
import type { PlanImageApi } from "./plan-image-api";

function decodeImage(url: string): Promise<CanvasImageSource | null> {
  const img = new Image();
  img.src = url;
  return img.decode().then(() => img);
}

/** A room's plan image as a decoded source: fetched once per version through `api`, revoked on a change and on unmount. */
export function usePlanImage(
  api: PlanImageApi | undefined,
  roomId: string,
  version: number | null,
): PlanImageState & { retry: () => void } {
  const [tick, setTick] = useState(0);
  const ref = useRef<PlanImageLoader | null>(null);
  const [loader, setLoader] = useState<PlanImageLoader | null>(null);

  useEffect(() => {
    if (!api) return;
    const l = createPlanImageLoader({
      load: (id) => api.get(id).then((r) => (r.ok ? r.value : null)),
      create: (b) => URL.createObjectURL(b),
      revoke: (u) => URL.revokeObjectURL(u),
      decode: decodeImage,
      onChange: () => setTick((n) => n + 1),
    });
    ref.current = l;
    setLoader(l);
    return () => {
      l.dispose();
      ref.current = null;
      setLoader(null);
    };
  }, [api]);

  useEffect(() => {
    loader?.sync(roomId, version);
  }, [loader, roomId, version]);

  return useMemo(
    () => ({
      ...(loader?.state() ?? { status: "none" as const, source: null, width: 0, height: 0 }),
      retry: () => ref.current?.retry(),
    }),
    // `tick` changes whenever the loader's state does.
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [loader, tick],
  );
}
