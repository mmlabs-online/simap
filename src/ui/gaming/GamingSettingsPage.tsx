"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { useApiFetch } from "../auth/api-fetch-context";
import { useLoaded } from "../characters/useLoaded";
import { useSession } from "../session";
import type { LotteryAdminView } from "@/lib/lottery/settings";
import { TUG_AVAILABLE } from "@/lib/tug/settings";
import { XIDACH_AVAILABLE } from "@/lib/xidach/settings";
import { createGamingApi, type GamingApi } from "./gaming-api";
import {
  canManageGaming,
  initialForm,
  setField,
  settingsFromForm,
  settleSave,
  startSave,
  type GamingForm,
} from "./gaming-state";
import { GamingBody, GamingPageFrame, GamingSettingsView } from "./GamingSettingsView";
import { PetBattleSettings } from "./PetBattleSettings";
import { TugSettings } from "./TugSettings";
import { XidachSettings } from "./XidachSettings";

const noop = () => {};

/** Gaming settings page. Below Admin it shows the no-access message and mounts no data hook. */
export function GamingSettingsPage() {
  const session = useSession();
  if (!canManageGaming(session?.tier)) {
    return (
      <GamingSettingsView
        access="forbidden"
        state={{ status: "loading" }}
        onRetry={noop}
        onChange={noop}
        onSave={noop}
      />
    );
  }
  return <GamingAdmin />;
}

function GamingAdmin() {
  return (
    <GamingPageFrame>
      <GamingLoaded />
      <PetBattleSettings />
      {XIDACH_AVAILABLE && <XidachSettings />}
      {TUG_AVAILABLE && <TugSettings />}
    </GamingPageFrame>
  );
}

function GamingLoaded() {
  const apiFetch = useApiFetch();
  const api = useMemo(() => createGamingApi(apiFetch), [apiFetch]);
  const loaded = useLoaded(api.get);
  if (loaded.status === "ready") {
    const data = loaded.data as LotteryAdminView;
    return <GamingFormPanel key={JSON.stringify(data)} initial={data} api={api} />;
  }
  return (
    <GamingBody
      state={
        loaded.status === "error"
          ? { status: "error", errorCode: loaded.errorCode ?? "internal" }
          : { status: "loading" }
      }
      onRetry={() => void loaded.reload()}
      onChange={noop}
      onSave={noop}
    />
  );
}

function GamingFormPanel(props: { initial: LotteryAdminView; api: GamingApi }) {
  const [form, setForm] = useState<GamingForm>(() => initialForm(props.initial));
  const busy = useRef(false);
  const mounted = useRef(true);
  useEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
    };
  }, []);

  const onSave = async () => {
    if (busy.current) return;
    const next = startSave(form);
    const settings = settingsFromForm(form);
    if (!next || !settings.ok) return;
    busy.current = true;
    setForm(next);
    try {
      const result = await props.api.put(settings.value);
      if (mounted.current) setForm(settleSave(next, result));
    } finally {
      busy.current = false;
    }
  };

  return (
    <GamingBody
      state={{ status: "ready", form }}
      onRetry={noop}
      onChange={(key, value) => setForm((f) => setField(f, key, value))}
      onSave={() => void onSave()}
    />
  );
}
