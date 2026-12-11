"use client";

import { useEffect, useRef, useState } from "react";
import { musicCopy } from "../copy/music";
import type { MusicApi } from "./music-api";
import {
  emptyUploadForm,
  pickFile,
  setTitle,
  uploadGate,
  uploadOutcome,
  uploadQuery,
  type UploadForm,
} from "./music-state";

type Inputs = {
  api: MusicApi;
  reload: () => Promise<void>;
  usedBytes: number;
  limitBytes: number;
  setStatus: (message: string | null) => void;
};

/** Upload dialog state: open/close, pick, submit with an AbortController, cancel, reload after the server answered. */
export function useMusicUpload({ api, reload, usedBytes, limitBytes, setStatus }: Inputs) {
  const [form, setForm] = useState<UploadForm | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [uploading, setUploading] = useState(false);
  const [cancelled, setCancelled] = useState(false);
  const seq = useRef(0);
  const controller = useRef<AbortController | null>(null);
  useEffect(() => () => controller.current?.abort(), []);

  const patch = (f: (form: UploadForm) => UploadForm) => setForm((cur) => (cur ? f(cur) : cur));
  const resetNotes = () => {
    setError(null);
    setCancelled(false);
  };

  const open = () => {
    seq.current++;
    resetNotes();
    setForm(emptyUploadForm());
  };
  const cancel = () => controller.current?.abort();
  /** Closes the dialog; while an upload runs it cancels the upload and keeps the dialog open. */
  const close = () => {
    if (uploading) return cancel();
    seq.current++;
    resetNotes();
    setForm(null);
  };

  const submit = async () => {
    if (!form?.file || uploading) return;
    if (!uploadGate(form, { busy: false, usedBytes, limitBytes }).open) return;
    const id = ++seq.current;
    const ac = new AbortController();
    controller.current = ac;
    resetNotes();
    setStatus(null);
    setUploading(true);
    const result = await api.upload({ file: form.file, query: uploadQuery(form) }, ac.signal);
    controller.current = null;
    setUploading(false);
    const o = uploadOutcome(result);
    // The server may have finished before an abort or refused as full: reload so the bar and list are true.
    if (
      o.kind === "saved" ||
      o.kind === "cancelled" ||
      (o.kind === "message" && o.code === "library_full")
    ) {
      await reload();
    }
    if (id !== seq.current) return;
    if (o.kind === "saved") {
      seq.current++;
      setForm(null);
      setStatus(musicCopy.upload.uploaded);
      return;
    }
    if (o.kind === "cancelled") return setCancelled(true);
    setError(o.message);
  };

  return {
    form,
    error,
    uploading,
    cancelled,
    open,
    close,
    submit,
    pick: (file: File | undefined) => {
      resetNotes();
      patch((f) => pickFile(f, file));
    },
    onTitle: (title: string) => patch((f) => setTitle(f, title)),
    onArtist: (artist: string) => patch((f) => ({ ...f, artist })),
    onLicence: (licence: boolean) => patch((f) => ({ ...f, licence })),
  };
}
