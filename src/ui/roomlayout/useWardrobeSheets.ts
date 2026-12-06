"use client";

import { useEffect, useMemo, useState } from "react";
import { decodeSheet } from "../characters/sheet-decode";
import { useApiFetch } from "../auth/api-fetch-context";
import { loadImage } from "./loadAtlas";
import { createWardrobeSheetApi } from "./wardrobe-sheet-api";
import { createWardrobeSheets } from "./wardrobe-sheets";

/** The wardrobe sheet store of a page, with a `version` that changes whenever a sheet settles. Revoked on unmount. */
export function useWardrobeSheets() {
  const apiFetch = useApiFetch();
  const api = useMemo(() => createWardrobeSheetApi(apiFetch), [apiFetch]);
  const [version, setVersion] = useState(0);
  const [store, setStore] = useState<ReturnType<typeof createWardrobeSheets> | null>(null);

  useEffect(() => {
    const controller = new AbortController();
    const s = createWardrobeSheets({
      load: (id) => api.getSheet(id).then((r) => (r.ok ? r.value : null)),
      create: (b) => URL.createObjectURL(b),
      revoke: (u) => URL.revokeObjectURL(u),
      loadImage: (url) =>
        loadImage({ createImage: () => new Image(), signal: controller.signal }, url),
      decodePixels: async (blob) => decodeSheet(new Uint8Array(await blob.arrayBuffer())),
      onChange: () => setVersion((n) => n + 1),
    });
    setStore(s);
    return () => {
      controller.abort();
      s.dispose();
      setStore(null);
    };
  }, [api]);

  return { store, version };
}
