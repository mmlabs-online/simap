"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { pushStatus, type PushEnv, type PushKeyState, type PushStatus } from "@/lib/push/opt-in";
import { useApiFetch } from "../auth/api-fetch-context";
import { apiErrorMessage } from "../copy/api";
import { pushCopy } from "../copy/push";
import {
  currentSubscription,
  disablePush,
  enablePush,
  fetchPushKey,
  readPushEnv,
  resyncPush,
  type PushDeps,
  type PushResult,
} from "./push-client";

export type PushOptIn = {
  status: PushStatus;
  busy: boolean;
  error: string | null;
  turnOn: () => void;
  turnOff: () => void;
  retry: () => void;
};

/** Reads the browser and the server key on mount (effects only), resyncs once, and runs the on and off actions. */
export function usePushOptIn(): PushOptIn {
  const apiFetch = useApiFetch();
  const [env, setEnv] = useState<PushEnv | null>(null);
  const [key, setKey] = useState<PushKeyState>({ state: "loading" });
  const [subscribed, setSubscribed] = useState<boolean | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [attempt, setAttempt] = useState(0);
  const mounted = useRef(true);

  const deps = useMemo<PushDeps | null>(
    () =>
      env && env.supported
        ? {
            apiFetch,
            sw: navigator.serviceWorker,
            requestPermission: () => Notification.requestPermission(),
            permission: () => Notification.permission,
            userAgent: navigator.userAgent,
          }
        : null,
    [apiFetch, env],
  );

  useEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
    };
  }, []);

  useEffect(() => {
    setEnv(readPushEnv());
  }, []);

  useEffect(() => {
    if (env === null || env.iosTab || !env.supported) return;
    let live = true;
    setKey({ state: "loading" });
    fetchPushKey(apiFetch).then(
      (k) => {
        if (live)
          setKey(k.enabled ? { state: "ready", publicKey: k.publicKey } : { state: "disabled" });
      },
      () => {
        if (live) setKey({ state: "error" });
      },
    );
    return () => {
      live = false;
    };
  }, [apiFetch, env, attempt]);

  useEffect(() => {
    if (!deps || key.state !== "ready") return;
    let live = true;
    void (async () => {
      await resyncPush(deps);
      const sub = await currentSubscription(deps.sw).catch(() => null);
      if (live) setSubscribed(sub !== null);
    })();
    return () => {
      live = false;
    };
  }, [deps, key.state]);

  const run = useCallback(async (action: () => Promise<PushResult>, after: boolean) => {
    setBusy(true);
    setError(null);
    const r = await action();
    if (!mounted.current) return;
    if (r.ok) setSubscribed(after);
    else if (r.code === "permission_denied") setSubscribed(false);
    else setError(r.code === "push_failed" ? pushCopy.failed : apiErrorMessage(r.code));
    setEnv(readPushEnv());
    setBusy(false);
  }, []);

  const turnOn = useCallback(() => {
    if (busy || !deps || key.state !== "ready") return;
    void run(() => enablePush(deps, key.publicKey), true);
  }, [busy, deps, key, run]);

  const turnOff = useCallback(() => {
    if (busy || !deps) return;
    void run(() => disablePush(deps), false);
  }, [busy, deps, run]);

  const retry = useCallback(() => setAttempt((n) => n + 1), []);

  return { status: pushStatus({ env, key, subscribed }), busy, error, turnOn, turnOff, retry };
}
