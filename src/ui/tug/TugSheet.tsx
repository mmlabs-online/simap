"use client";

import { useEffect, useRef, useState, type RefObject } from "react";
import { uploadedRefsOf } from "@/lib/sprites/worn-sheets";
import { useApiFetch } from "../auth/api-fetch-context";
import { useMyCharacter } from "../checkin/useMyCharacter";
import { useAtlas } from "../roomlayout/useAtlas";
import { useWornSheets } from "../roomlayout/useWornSheets";
import { createTugPlayApi } from "./play-api";
import type { TugPlayApi, TugTarget } from "./play-flow";
import { TugHost } from "./TugHost";
import { useTug, type Tug } from "./useTug";

export type TugSheetHandle = { open: (target: TugTarget) => void };

/** Mounted only while the sheet is open: a closed sheet loads no art and sends no request. */
function OpenSheet({ tug }: { tug: Tug }) {
  const apiFetch = useApiFetch();
  const { atlas: office } = useAtlas();
  const me = useMyCharacter(apiFetch, true);
  const atlas = useWornSheets(office, uploadedRefsOf([me.character]));
  return <TugHost tug={tug} art={{ atlas, look: me.character }} />;
}

/**
 * The one tug-of-war sheet of the check-in page (GAM-21). It stands beside the page's views, so that nothing on the map
 * or in another room ends a match or a result being sent. The page opens it through `handle`. `onOpenChange` tells
 * whether it is open, and `onMatch` that a match began, ended or was left, so that the machines are read again.
 * `owner` names one organization's member and is also this component's `key`. `api` is for the dev demo.
 */
export function TugSheet(p: {
  handle: RefObject<TugSheetHandle | null>;
  owner: string;
  onOpenChange?: (open: boolean) => void;
  onMatch: () => void;
  api?: TugPlayApi;
}) {
  const apiFetch = useApiFetch();
  const [api] = useState(() => p.api ?? createTugPlayApi(apiFetch));
  const tug = useTug(api, { newId: () => crypto.randomUUID(), owner: p.owner });
  const { phase } = tug.state;

  const { handle } = p;
  useEffect(() => {
    handle.current = { open: tug.open };
    return () => {
      handle.current = null;
    };
  }, [handle, tug.open]);

  const open = phase !== "closed";
  useEffect(() => {
    if (!open) return;
    p.onOpenChange?.(true);
    return () => p.onOpenChange?.(false);
    // The callback is the page's state setter.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open]);

  const last = useRef(phase);
  useEffect(() => {
    if (last.current === phase) return;
    last.current = phase;
    if (phase === "playing" || phase === "result" || phase === "failed" || phase === "closed")
      p.onMatch();
    // Only a change of phase counts.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [phase]);

  return open ? <OpenSheet tug={tug} /> : null;
}
