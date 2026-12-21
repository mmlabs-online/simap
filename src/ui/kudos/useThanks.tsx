"use client";

import { useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { canThank } from "@/lib/points/can-thank";
import { useApiFetch } from "../auth/api-fetch-context";
import { GiftDialog, type GiftRecipient } from "../gifts/GiftDialog";
import type { GiftControl } from "../gifts/GiftButton";
import { createPointsMemberApi } from "../points/points-member-api";
import { usePointsGate } from "../points/points-gate";
import { createKudosApi } from "./kudos-api";
import type { ThanksControl } from "./ThanksButton";
import { ThanksDialog, type ThanksRecipient } from "./ThanksDialog";

/** Mount once per page: the Thanks control for its entry points and the one dialog to render at the page's top level. */
export function useThanks(): { control: ThanksControl; gift: GiftControl; dialog: ReactNode } {
  const apiFetch = useApiFetch();
  const api = useMemo(() => createKudosApi(apiFetch), [apiFetch]);
  const pointsApi = useMemo(() => createPointsMemberApi(apiFetch), [apiFetch]);
  const gate = usePointsGate();
  const [viewerId, setViewerId] = useState<string | null>(null);
  const [recipient, setRecipient] = useState<ThanksRecipient | null>(null);
  const [giftRecipient, setGiftRecipient] = useState<GiftRecipient | null>(null);
  const asked = useRef(false);
  const on = gate.on;

  useEffect(() => {
    if (!on || asked.current) return;
    asked.current = true;
    let live = true;
    void api.viewer().then((r) => {
      if (live && r.ok) setViewerId(r.value);
    });
    return () => {
      live = false;
      asked.current = false;
    };
  }, [on, api]);

  const control = useMemo<ThanksControl>(
    () => ({
      can: (id, active) =>
        canThank({ pointsOn: on, viewerId, recipientId: id, recipientActive: active }),
      open: (r) => setRecipient({ id: r.id, displayName: r.displayName }),
    }),
    [on, viewerId],
  );
  const gift = useMemo<GiftControl>(
    () => ({
      can: (id, active) =>
        canThank({ pointsOn: on, viewerId, recipientId: id, recipientActive: active }),
      open: (r) => setGiftRecipient({ id: r.id, displayName: r.displayName }),
    }),
    [on, viewerId],
  );
  const dialog = (
    <>
      <ThanksDialog recipient={recipient} api={api} onClose={() => setRecipient(null)} />
      <GiftDialog
        recipient={giftRecipient}
        api={pointsApi}
        onClose={() => setGiftRecipient(null)}
      />
    </>
  );
  return { control, gift, dialog };
}
