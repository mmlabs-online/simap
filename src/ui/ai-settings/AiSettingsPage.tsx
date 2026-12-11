"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { useApiFetch } from "../auth/api-fetch-context";
import { useLoaded } from "../characters/useLoaded";
import { useSession } from "../session";
import type { AiSettingView } from "@/lib/ai-settings";
import { createAiSettingsApi, type AiSettingsApi } from "./ai-settings-api";
import {
  applyModels,
  applyTest,
  canManageAi,
  initialForm,
  isBusy,
  runLoadModels,
  runRemove,
  runSave,
  runTest,
  selectProvider,
  setKey,
  setModel,
  startLoadModels,
  startTest,
  type AiCall,
  type AiForm,
  type AiJob,
} from "./ai-settings-state";
import { AiSettingsView } from "./AiSettingsView";

const noop = () => {};
const idle = {
  onRetry: noop,
  onProvider: noop,
  onModel: noop,
  onKey: noop,
  onKeyBlur: noop,
  onLoadModels: noop,
  onTest: noop,
  onSave: noop,
  onAskRemove: noop,
  onRemove: noop,
};

/** AI settings page. Below Admin it shows the no-access message and mounts no data hook. */
export function AiSettingsPage() {
  const session = useSession();
  if (!canManageAi(session?.tier)) {
    return <AiSettingsView access="forbidden" state={{ status: "loading" }} {...idle} />;
  }
  return <AiLoaded />;
}

function AiLoaded() {
  const apiFetch = useApiFetch();
  const api = useMemo(() => createAiSettingsApi(apiFetch), [apiFetch]);
  const loaded = useLoaded(api.get);
  if (loaded.status === "ready") {
    return <AiFormPanel initial={loaded.data as AiSettingView} api={api} />;
  }
  return (
    <AiSettingsView
      access="ok"
      state={
        loaded.status === "error"
          ? { status: "error", errorCode: loaded.errorCode ?? "internal" }
          : { status: "loading" }
      }
      {...idle}
      onRetry={() => void loaded.reload()}
    />
  );
}

function AiFormPanel(props: { initial: AiSettingView; api: AiSettingsApi }) {
  const [form, setForm] = useState<AiForm>(() => initialForm(props.initial));
  const busy = useRef(false);
  const mounted = useRef(true);
  useEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
    };
  }, []);

  const run = async (start: AiForm, job: AiJob) => {
    if (busy.current) return;
    busy.current = true;
    setForm(start);
    try {
      const settled = await job(start);
      if (mounted.current) setForm(settled);
    } finally {
      busy.current = false;
    }
  };

  /** Load / test: the answer is applied to the latest form, so a stale answer can be dropped. */
  const runCall = async (start: AiForm, job: AiCall) => {
    if (busy.current) return;
    busy.current = true;
    setForm(start);
    try {
      const apply = await job(start);
      if (mounted.current) setForm(apply);
    } finally {
      busy.current = false;
    }
  };
  const loadModels = () =>
    void runCall(startLoadModels(form), async (f) => {
      const o = await runLoadModels(f, props.api.listModels);
      return (cur) => applyModels(cur, o);
    });

  return (
    <AiSettingsView
      access="ok"
      state={{ status: "ready", form }}
      onRetry={noop}
      onProvider={(p) => setForm((f) => selectProvider(f, p))}
      onModel={(model) => setForm((f) => setModel(f, model))}
      onKey={(apiKey) => setForm((f) => setKey(f, apiKey))}
      onKeyBlur={() => {
        if (form.models.dirty && form.apiKey !== "" && !isBusy(form)) loadModels();
      }}
      onLoadModels={loadModels}
      onTest={() =>
        void runCall(startTest(form), async (f) => {
          const o = await runTest(f, props.api.testConnection);
          return (cur) => applyTest(cur, o);
        })
      }
      onSave={() =>
        void run({ ...form, status: "saving", errorCode: null }, (f) => runSave(f, props.api.put))
      }
      onAskRemove={(confirmRemove) => setForm((f) => ({ ...f, confirmRemove }))}
      onRemove={() =>
        void run({ ...form, status: "removing", errorCode: null }, (f) =>
          runRemove(f, props.api.remove),
        )
      }
    />
  );
}
