"use client";

import { useEffect, useMemo, useRef } from "react";
import { useApiFetch } from "../auth/api-fetch-context";
import { createPointsMemberApi } from "./points-member-api";

/** PTS-04 "on opening My Portal": one fire-and-forget profile check per mount once `enabled` (errors ignored). */
export function useProfileCheckOnce(enabled: boolean): void {
  const apiFetch = useApiFetch();
  const api = useMemo(() => createPointsMemberApi(apiFetch), [apiFetch]);
  const fired = useRef(false);
  useEffect(() => {
    if (!enabled || fired.current) return;
    fired.current = true;
    void api.profileCheck();
  }, [enabled, api]);
}
