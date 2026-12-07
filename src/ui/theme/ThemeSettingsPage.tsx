"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { useApiFetch } from "../auth/api-fetch-context";
import { useLoaded } from "../characters/useLoaded";
import { useSession } from "../session";
import { publishSeason } from "../shell/publishSeason";
import type { SeasonState } from "@/lib/season";
import { createThemeApi, type ThemeApi } from "./theme-api";
import {
  canManageTheme,
  initialForm,
  runSave,
  selectDraft,
  startSave,
  toggleEffect,
  type ThemeForm,
} from "./theme-state";
import { ThemeSettingsView } from "./ThemeSettingsView";

const noop = () => {};

/** Theme page. Below Admin it shows the no-access message and mounts no data hook. */
export function ThemeSettingsPage() {
  const session = useSession();
  if (!canManageTheme(session?.tier)) {
    return (
      <ThemeSettingsView
        access="forbidden"
        state={{ status: "loading" }}
        onRetry={noop}
        onSelect={noop}
        onToggleEffect={noop}
        onSave={noop}
      />
    );
  }
  return <ThemeLoaded orgId={session?.orgId} />;
}

function ThemeLoaded({ orgId }: { orgId: string | undefined }) {
  const apiFetch = useApiFetch();
  const api = useMemo(() => createThemeApi(apiFetch), [apiFetch]);
  const loaded = useLoaded(api.get);
  if (loaded.status === "ready") {
    const data = loaded.data as SeasonState;
    return (
      <ThemeFormPanel
        key={`${data.season ?? ""}:${data.effects.join(",")}`}
        initial={data}
        api={api}
        orgId={orgId}
      />
    );
  }
  return (
    <ThemeSettingsView
      access="ok"
      state={
        loaded.status === "error"
          ? { status: "error", errorCode: loaded.errorCode ?? "internal" }
          : { status: "loading" }
      }
      onRetry={() => void loaded.reload()}
      onSelect={noop}
      onToggleEffect={noop}
      onSave={noop}
    />
  );
}

function ThemeFormPanel(props: { initial: SeasonState; api: ThemeApi; orgId: string | undefined }) {
  const [form, setForm] = useState<ThemeForm>(() => initialForm(props.initial));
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
    if (!next) return;
    busy.current = true;
    setForm(next);
    try {
      const settled = await runSave({
        form: next,
        put: props.api.put,
        publish: publishSeason,
        orgId: props.orgId,
      });
      if (mounted.current) setForm(settled);
    } finally {
      busy.current = false;
    }
  };

  return (
    <ThemeSettingsView
      access="ok"
      state={{ status: "ready", form }}
      onRetry={noop}
      onSelect={(value) => setForm((f) => selectDraft(f, value))}
      onToggleEffect={(k, on) => setForm((f) => toggleEffect(f, k, on))}
      onSave={() => void onSave()}
    />
  );
}
