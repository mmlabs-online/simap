"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import type { SeatSetArtRole, SeatSetDto } from "@/lib/seat-sets/types";
import { parseSetImageId, setImageId } from "@/lib/sprites/item-art";
import type { Direction } from "@/lib/sprites/types";
import { createImageUrlCache, type ImageUrlCache } from "../deviceTypes/image-url-cache";
import type { SeatSetsApi } from "./seat-sets-api";
import { setArtImageEntries, setArtOf } from "./seat-set-art";

/** Blob URLs for one set's custom images. The cache lives from mount to unmount and revokes every URL then. */
export function useSeatSetImages(
  api: SeatSetsApi,
  set: SeatSetDto,
): (role: SeatSetArtRole, dir: Direction) => string | null {
  const [cache, setCache] = useState<ImageUrlCache | null>(null);
  const [, bump] = useState(0);
  const entries = useMemo(() => setArtImageEntries(set), [set]);

  useEffect(() => {
    const c = createImageUrlCache({
      load: (id) => {
        const p = parseSetImageId(id);
        return p
          ? api.getArtImage(p.setId, p.role, p.dir).then((r) => (r.ok ? r.value : null))
          : Promise.resolve(null);
      },
      create: (b) => URL.createObjectURL(b),
      revoke: (u) => URL.revokeObjectURL(u),
      onChange: () => bump((n) => n + 1),
    });
    setCache(c);
    return () => {
      c.dispose();
      setCache(null);
    };
  }, [api]);

  useEffect(() => {
    cache?.sync(entries);
  }, [cache, entries]);

  return useCallback(
    (role: SeatSetArtRole, dir: Direction) =>
      cache?.url({ id: setImageId(set.id, role, dir), ...setArtOf(set)[role][dir] }) ?? null,
    [cache, set],
  );
}
