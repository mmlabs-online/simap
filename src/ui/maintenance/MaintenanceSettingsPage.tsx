"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { atLeastTier } from "@/lib/tier";
import { useApiFetch } from "../auth/api-fetch-context";
import { useLoaded } from "../characters/useLoaded";
import { apiErrorMessage } from "../copy/api";
import { useSession, useShellActions } from "../session";
import { createMaintenanceApi } from "./maintenance-api";
import { runSave } from "./maintenance-state";
import { MaintenanceDialog } from "./MaintenanceDialog";
import { MaintenanceSettingsView } from "./MaintenanceSettingsView";

const noop = () => {};

/** Maintenance page (SHL-08). Below Admin it shows the no-access message and mounts no data hook. */
export function MaintenanceSettingsPage() {
  const session = useSession();
  if (!session || !atLeastTier(session.tier, "admin")) {
    return (
      <MaintenanceSettingsView
        access="forbidden"
        state={{ status: "loading" }}
        onRetry={noop}
        onTurnOn={noop}
        onTurnOff={noop}
        onCheckAgain={noop}
      />
    );
  }
  return <MaintenanceLoaded orgId={session.orgId} enabled={session.maintenance === true} />;
}

type Progress = {
  busy: boolean;
  unconfirmed: boolean;
  errorCode: string | null;
  done: "on" | "off" | null;
};

const IDLE: Progress = { busy: false, unconfirmed: false, errorCode: null, done: null };

/** `enabled` is the session's value, which the shell notice reads too: reads and saves write it there. */
function MaintenanceLoaded({ orgId, enabled }: { orgId: string | undefined; enabled: boolean }) {
  const apiFetch = useApiFetch();
  const api = useMemo(() => createMaintenanceApi(apiFetch), [apiFetch]);
  // The gates make a new actions object on every render; `load` must stay stable.
  const { setMaintenance } = useShellActions();
  const setRef = useRef(setMaintenance);
  setRef.current = setMaintenance;

  const load = useCallback(async () => {
    const r = await api.get();
    if (r.ok) setRef.current?.(orgId, r.value);
    return r;
  }, [api, orgId]);
  const loaded = useLoaded(load);

  const [progress, setProgress] = useState<Progress>(IDLE);
  const [confirming, setConfirming] = useState(false);
  const busy = useRef(false);
  const mounted = useRef(true);
  useEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
    };
  }, []);

  const save = async (value: boolean) => {
    if (busy.current) return;
    busy.current = true;
    setProgress({ ...IDLE, busy: true });
    try {
      const out = await runSave({ enabled: value, put: api.put, get: api.get });
      // Also after an unmount: the setter ignores another org.
      if (out.status !== "unconfirmed" && out.enabled !== undefined) {
        setRef.current?.(orgId, out.enabled);
      }
      if (!mounted.current) return;
      setProgress({
        busy: false,
        unconfirmed: out.status === "unconfirmed",
        errorCode: out.status === "failed" ? out.code : null,
        done: out.status === "saved" ? (out.enabled ? "on" : "off") : null,
      });
      if (out.status !== "failed") setConfirming(false);
    } finally {
      busy.current = false;
    }
  };

  const checkAgain = async () => {
    if (busy.current) return;
    busy.current = true;
    setProgress({ ...IDLE, unconfirmed: true, busy: true });
    try {
      const r = await load();
      if (mounted.current) {
        setProgress(r.ok ? IDLE : { ...IDLE, unconfirmed: true, errorCode: r.code });
      }
    } finally {
      busy.current = false;
    }
  };

  return (
    <>
      <MaintenanceSettingsView
        access="ok"
        state={
          loaded.status === "ready"
            ? {
                status: "ready",
                enabled,
                ...progress,
                // While the dialog is open it shows the error itself.
                errorCode: confirming ? null : progress.errorCode,
              }
            : loaded.status === "error"
              ? { status: "error", errorCode: loaded.errorCode ?? "internal" }
              : { status: "loading" }
        }
        onRetry={() => void loaded.reload()}
        onTurnOn={() => {
          if (busy.current) return;
          setProgress(IDLE);
          setConfirming(true);
        }}
        onTurnOff={() => void save(false)}
        onCheckAgain={() => void checkAgain()}
      />
      <MaintenanceDialog
        open={confirming}
        submitting={progress.busy}
        error={progress.errorCode === null ? null : apiErrorMessage(progress.errorCode)}
        onClose={() => {
          setConfirming(false);
          setProgress(IDLE);
        }}
        onSubmit={() => void save(true)}
      />
    </>
  );
}
