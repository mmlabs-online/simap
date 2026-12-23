"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import type { PetBattleView } from "@/lib/pet-battle/settings";
import { useApiFetch } from "../auth/api-fetch-context";
import { useLoaded } from "../characters/useLoaded";
import { apiErrorMessage } from "../copy/api";
import { petBattleCopy as copy } from "../copy/pet-battle";
import { Button } from "../Button";
import { Card } from "../Card";
import { createPetBattleApi, type PetBattleApi } from "./pet-battle-api";
import {
  initialForm,
  setField,
  settingsFromDraft,
  settleSave,
  startSave,
  type PetBattleForm,
} from "./pet-battle-state";
import { PetBattleSection } from "./PetBattleSection";

/** The Pet battles section with its own load, so the SiLoteri load or error never affects it. */
export function PetBattleSettings() {
  const apiFetch = useApiFetch();
  const api = useMemo(() => createPetBattleApi(apiFetch), [apiFetch]);
  const loaded = useLoaded(api.get);
  if (loaded.status === "ready") {
    const data = loaded.data as PetBattleView;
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

function FormPanel(props: { initial: PetBattleView; api: PetBattleApi }) {
  const [form, setForm] = useState<PetBattleForm>(() => initialForm(props.initial));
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
    const settings = settingsFromDraft(form);
    if (!next || !settings) return;
    busy.current = true;
    setForm(next);
    try {
      const result = await props.api.put(settings);
      if (mounted.current) setForm(settleSave(next, result));
    } finally {
      busy.current = false;
    }
  };

  return (
    <PetBattleSection
      form={form}
      onChange={(key, value) => setForm((f) => setField(f, key, value))}
      onSave={() => void onSave()}
    />
  );
}
