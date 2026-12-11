"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import type { AiSettingView } from "@/lib/ai-settings";
import type { AiSettingState } from "@/lib/layout-editor/ai-gate";
import type { AiSettingsApi, AiSettingsResult } from "../ai-settings/ai-settings-api";

export type AiSettingHook = AiSettingState & { reload: () => void };

export function aiSettingFrom(r: AiSettingsResult<AiSettingView>): AiSettingState {
  return r.ok ? { status: "ready", view: r.value } : { status: "error" };
}

/** The org's AI setting once per mount (the button gate). A stale or unmounted response is dropped. */
export function useAiSetting(api: Pick<AiSettingsApi, "get">): AiSettingHook {
  const [state, setState] = useState<AiSettingState>({ status: "loading" });
  const counter = useRef(0);
  const mounted = useRef(true);

  useEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
    };
  }, []);

  const reload = useCallback(async () => {
    const id = ++counter.current;
    setState({ status: "loading" });
    const result = await api.get();
    if (!mounted.current || id !== counter.current) return;
    setState(aiSettingFrom(result));
  }, [api]);

  useEffect(() => {
    void reload();
  }, [reload]);

  return { ...state, reload: () => void reload() };
}
