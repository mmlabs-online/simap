"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import type { WardrobeItemDto, WardrobeSlot } from "@/lib/wardrobe/types";
import { charactersCopy } from "../copy/characters";
import { holdLock, type ItemError } from "./characters-state";
import { decodeSheet } from "./sheet-decode";
import type { WardrobeApi } from "./wardrobe-api";
import {
  createForm,
  createQuery,
  formVerdict,
  readSheetFile,
  replaceForm,
  uploadGate,
  uploadOutcome,
  type UploadForm,
} from "./wardrobe-upload";

type Inputs = {
  wardrobeApi: WardrobeApi;
  reloadItems: () => Promise<void>;
  busy: string | null;
  setBusy: (key: string | null) => void;
  setStatus: (message: string | null) => void;
  setItemError: (error: ItemError | null) => void;
  /** Called with the item id after a replace was saved, before the list reloads. */
  onReplaced?: (id: string) => void;
};

/** Upload and replace dialog state. Logic lives in `wardrobe-upload.ts`; this wires it to the page's write lock. */
export function useItemUpload({
  wardrobeApi,
  reloadItems,
  busy,
  setBusy,
  setStatus,
  setItemError,
  onReplaced,
}: Inputs) {
  const [form, setForm] = useState<UploadForm | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const seq = useRef(0);
  const url = useRef<string | null>(null);

  const revoke = useCallback(() => {
    if (url.current) URL.revokeObjectURL(url.current);
    url.current = null;
  }, []);
  useEffect(() => revoke, [revoke]);

  const open = (next: UploadForm) => {
    seq.current++;
    revoke();
    setError(null);
    setForm(next);
  };
  const close = () => {
    seq.current++;
    revoke();
    setForm(null);
    setError(null);
  };
  const patch = (p: Partial<UploadForm>) => setForm((f) => (f ? { ...f, ...p } : f));

  const pick = async (file: File | undefined) => {
    if (!form || !file) return;
    const id = ++seq.current;
    revoke();
    setError(null);
    patch({ file: { kind: "checking", name: file.name } });
    const r = await readSheetFile(file, form.slot, decodeSheet);
    if (id !== seq.current) return;
    if (!r.ok) {
      return patch({
        file: { kind: "refused", name: file.name, code: r.code, ...(r.px ? { px: r.px } : {}) },
      });
    }
    url.current = URL.createObjectURL(new Blob([r.bytes], { type: "image/png" }));
    patch({
      file: { kind: "ready", name: file.name, bytes: r.bytes, pixels: r.pixels, url: url.current },
    });
  };

  const submit = async () => {
    if (!form || form.file.kind !== "ready") return;
    if (!uploadGate(form, formVerdict(form), busy !== null || submitting).open) return;
    const { bytes } = form.file;
    const { slot } = form;
    setBusy("upload");
    setSubmitting(true);
    setError(null);
    setItemError(null);
    setStatus(null);
    await holdLock(
      () => {
        setBusy(null);
        setSubmitting(false);
      },
      async () => {
        const result = await (form.mode === "replace" && form.itemId
          ? wardrobeApi.replaceSheet(form.itemId, bytes)
          : wardrobeApi.createItem(createQuery(form), bytes));
        const o = uploadOutcome(result, slot);
        if (o.kind === "saved") {
          setStatus(
            form.mode === "replace"
              ? charactersCopy.status.replaced(o.item.name)
              : charactersCopy.status.added(o.item.name),
          );
          if (form.mode === "replace" && form.itemId) onReplaced?.(form.itemId);
          await reloadItems();
          return close();
        }
        if (o.kind === "gone") {
          await reloadItems();
          close();
          return setItemError({ slot, rowId: null, message: o.message });
        }
        if (o.kind === "reload") await reloadItems();
        setError(o.message);
      },
    );
  };

  return {
    form,
    error,
    submitting,
    openCreate: (slot: WardrobeSlot) => open(createForm(slot)),
    openReplace: (item: WardrobeItemDto) => open(replaceForm(item)),
    close,
    pick,
    patch,
    submit,
  };
}
