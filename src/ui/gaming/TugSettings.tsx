"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import type { TugSettingsView } from "@/lib/tug/settings";
import { useApiFetch } from "../auth/api-fetch-context";
import { useLoaded } from "../characters/useLoaded";
import { apiErrorMessage } from "../copy/api";
import { tugSettingsCopy as copy } from "../copy/tug";
import { Button } from "../Button";
import { Card } from "../Card";
import { createTugApi, type TugApi } from "./tug-api";
import { TugSection } from "./TugSection";
import { initialForm, setEnabled, settleSave, startSave, type SwitchForm } from "./xidach-state";

/** The Tug-of-war section with its own load, so the other sections' load or error never affects it. */
export function TugSettings() {
  const apiFetch = useApiFetch();
  const api = useMemo(() => createTugApi(apiFetch), [apiFetch]);
  const loaded = useLoaded(api.get);
  if (loaded.status === "ready") {
    const data = loaded.data as TugSettingsView;
    return <FormPanel key={JSON.stringify(data)} initial={data} api={api} />;
  }
  if (loaded.status === "error") {
    return (
      <Card className="flex max-w-3xl flex-col items-start gap-4 p-6">
        <p role="alert" className="text-label font-semibold text-danger">
          {apiErrorMessage(loaded.errorCode ?? "internal")}
        </p>
        <Button variant="tonal" onClick={() => void loaded.reload()}>
          {copy.retry}
        </Button>
      </Card>
    );
  }
  return (
    <Card className="max-w-3xl p-6">
      <p aria-busy="true" className="text-label text-text-secondary">
        {copy.loading}
      </p>
    </Card>
  );
}

function FormPanel(props: { initial: TugSettingsView; api: TugApi }) {
  const [form, setForm] = useState<SwitchForm<TugSettingsView>>(() => initialForm(props.initial));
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
      const result = await props.api.put(next.enabled);
      if (mounted.current) setForm(settleSave(next, result));
    } finally {
      busy.current = false;
    }
  };

  return (
    <TugSection
      form={form}
      onChange={(enabled) => setForm((f) => setEnabled(f, enabled))}
      onSave={() => void onSave()}
    />
  );
}
