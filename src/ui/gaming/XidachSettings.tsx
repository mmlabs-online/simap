"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import type { XidachSettingsView } from "@/lib/xidach/settings";
import { useApiFetch } from "../auth/api-fetch-context";
import { useLoaded } from "../characters/useLoaded";
import { apiErrorMessage } from "../copy/api";
import { xidachSettingsCopy as copy } from "../copy/xidach";
import { Button } from "../Button";
import { Card } from "../Card";
import { createXidachApi, type XidachApi } from "./xidach-api";
import { initialForm, setEnabled, settleSave, startSave, type XidachForm } from "./xidach-state";
import { XidachSection } from "./XidachSection";

/** The Xì dách section with its own load, so the other sections' load or error never affects it. */
export function XidachSettings() {
  const apiFetch = useApiFetch();
  const api = useMemo(() => createXidachApi(apiFetch), [apiFetch]);
  const loaded = useLoaded(api.get);
  if (loaded.status === "ready") {
    const data = loaded.data as XidachSettingsView;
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

function FormPanel(props: { initial: XidachSettingsView; api: XidachApi }) {
  const [form, setForm] = useState<XidachForm>(() => initialForm(props.initial));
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
    <XidachSection
      form={form}
      onChange={(enabled) => setForm((f) => setEnabled(f, enabled))}
      onSave={() => void onSave()}
    />
  );
}
