"use client";

import { useEffect, useRef, useState } from "react";
import type { LoungeApi } from "./lounge-api";
import {
  loungeUploadEffects,
  loungeUploadGate,
  type LoungeUploadEffects,
  type MemberQuota,
} from "./lounge-upload";
import { emptyUploadForm, pickFile, setTitle, uploadQuery, type UploadForm } from "./music-state";

/**
 * Lounge upload form state: pick, submit with an AbortController (aborted on unmount), cancel. The effects of the answer
 * go to `after`, also after unmount; the form's own result (reset, note, error) only while it is still the latest run.
 */
export function useLoungeUpload(o: {
  api: LoungeApi;
  roomId: string;
  quota: MemberQuota | null;
  full: boolean;
  after: (e: LoungeUploadEffects) => void;
}) {
  const [form, setForm] = useState<UploadForm>(emptyUploadForm);
  const [error, setError] = useState<string | null>(null);
  const [uploading, setUploading] = useState(false);
  const [cancelled, setCancelled] = useState(false);
  const seq = useRef(0);
  const controller = useRef<AbortController | null>(null);
  useEffect(() => () => controller.current?.abort(), []);

  const resetNotes = () => {
    setError(null);
    setCancelled(false);
  };

  const submit = async () => {
    if (!form.file || uploading) return;
    if (!loungeUploadGate(form, { busy: false, quota: o.quota, full: o.full }).open) return;
    const id = ++seq.current;
    const ac = new AbortController();
    controller.current = ac;
    resetNotes();
    setUploading(true);
    const result = await o.api.upload(
      o.roomId,
      { file: form.file, query: uploadQuery(form) },
      ac.signal,
    );
    controller.current = null;
    setUploading(false);
    const effects = loungeUploadEffects(result);
    o.after(effects);
    if (id !== seq.current) return;
    if (effects.saved) setForm(emptyUploadForm());
    else if (effects.cancelled) setCancelled(true);
    else setError(effects.error);
  };

  return {
    form,
    error,
    uploading,
    cancelled,
    submit,
    cancel: () => controller.current?.abort(),
    /** Collapse: clears the form and the notes. */
    reset: () => {
      seq.current++;
      resetNotes();
      setForm(emptyUploadForm());
    },
    pick: (file: File | undefined) => {
      resetNotes();
      setForm((f) => pickFile(f, file, { mp3Only: true }));
    },
    onTitle: (title: string) => setForm((f) => setTitle(f, title)),
    onArtist: (artist: string) => setForm((f) => ({ ...f, artist })),
    onLicence: (licence: boolean) => setForm((f) => ({ ...f, licence })),
  };
}
