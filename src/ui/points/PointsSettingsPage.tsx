"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { useApiFetch } from "../auth/api-fetch-context";
import { useLoaded } from "../characters/useLoaded";
import { useSession } from "../session";
import { EventHoldCard } from "./EventHoldCard";
import type { PointsSettings } from "@/lib/points/settings";
import { createPointsApi, type PointsApi } from "./points-api";
import {
  canManagePoints,
  initialForm,
  setField,
  settingsFromForm,
  settleSave,
  startSave,
  type PointsForm,
} from "./points-state";
import { PointsSettingsView } from "./PointsSettingsView";

const noop = () => {};

/** Points settings page. Below Admin it shows the no-access message and mounts no data hook. */
export function PointsSettingsPage() {
  const session = useSession();
  if (!canManagePoints(session?.tier)) {
    return (
      <PointsSettingsView
        access="forbidden"
        state={{ status: "loading" }}
        onRetry={noop}
        onToggle={noop}
        onText={noop}
        onCutoff={noop}
        onSave={noop}
      />
    );
  }
  return <PointsLoaded />;
}

function PointsLoaded() {
  const apiFetch = useApiFetch();
  const api = useMemo(() => createPointsApi(apiFetch), [apiFetch]);
  const loaded = useLoaded(api.get);
  if (loaded.status === "ready") {
    const data = loaded.data as PointsSettings;
    return <PointsFormPanel key={JSON.stringify(data)} initial={data} api={api} />;
  }
  return (
    <PointsSettingsView
      access="ok"
      state={
        loaded.status === "error"
          ? { status: "error", errorCode: loaded.errorCode ?? "internal" }
          : { status: "loading" }
      }
      onRetry={() => void loaded.reload()}
      onToggle={noop}
      onText={noop}
      onCutoff={noop}
      onSave={noop}
    />
  );
}

function PointsFormPanel(props: { initial: PointsSettings; api: PointsApi }) {
  const [form, setForm] = useState<PointsForm>(() => initialForm(props.initial));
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
    const settings = settingsFromForm(form.draft);
    if (!next || !settings.ok) return;
    busy.current = true;
    setForm(next);
    try {
      const result = await props.api.put(settings.value, form.saved);
      if (mounted.current) setForm(settleSave(next, result));
    } finally {
      busy.current = false;
    }
  };

  return (
    <PointsSettingsView
      access="ok"
      state={{ status: "ready", form }}
      onRetry={noop}
      onToggle={(key, on) => setForm((f) => setField(f, key, on))}
      onText={(key, text) => setForm((f) => setField(f, key, text))}
      onCutoff={(minutes) => setForm((f) => setField(f, "checkinCutoffMinutes", minutes))}
      onSave={() => void onSave()}
      footer={<EventHoldCard />}
    />
  );
}
