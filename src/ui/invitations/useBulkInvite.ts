"use client";

import { useCallback, useEffect, useMemo, useReducer, useRef, useState } from "react";
import {
  classify,
  collectKnown,
  copyText,
  failedRows,
  summary,
  type Known,
  type PreviewRow,
  type PreviewSummary,
} from "@/lib/invitations/bulk-preview";
import { bulkReducer, runBatch, type BulkState } from "@/lib/invitations/bulk-send";
import { parseAddresses, type ParsedAddresses } from "@/lib/invitations/parse-addresses";
import { BULK_ROLE } from "@/lib/invitations/roles";
import { useApiFetch } from "../auth/api-fetch-context";
import { getAuthRuntime } from "../auth/runtime";
import { invitationsBulkCopy } from "../copy/invitations-bulk";
import { createMembersApi } from "../members/members-api";
import { createInvitationsApi } from "./invitations-api";

export type BulkStage = "edit" | "preview" | "running" | "done";
export type KnownState =
  | { status: "idle" | "loading" }
  | { status: "error"; code: string }
  | { status: "ready"; known: Known };

const EMPTY: BulkState = { rows: [], phase: "done", waiting: null, stopCode: null };

/** Resolves after `ms`, or as soon as `signal` aborts. */
function sleep(ms: number, signal: AbortSignal): Promise<void> {
  return new Promise((resolve) => {
    if (signal.aborted) return resolve();
    const finish = () => {
      clearTimeout(timer);
      signal.removeEventListener("abort", finish);
      resolve();
    };
    const timer = setTimeout(finish, ms);
    signal.addEventListener("abort", finish);
  });
}

export type BulkInvite = {
  text: string;
  setText: (v: string) => void;
  parsed: ParsedAddresses;
  stage: BulkStage;
  known: KnownState;
  preview: PreviewRow[];
  counts: PreviewSummary;
  state: BulkState;
  copyNotice: string | null;
  review: () => void;
  back: () => void;
  reloadKnown: () => void;
  send: () => void;
  stop: () => void;
  retry: () => void;
  copyFailed: () => void;
  reset: () => void;
};

/** State and wiring of the bulk invite dialog. Closing the tab or leaving the page stops the run (AUT-07). */
export function useBulkInvite(): BulkInvite {
  const apiFetch = useApiFetch();
  const members = useMemo(() => createMembersApi(apiFetch), [apiFetch]);
  const api = useMemo(() => createInvitationsApi(apiFetch), [apiFetch]);
  const [text, setText] = useState("");
  const [stage, setStage] = useState<BulkStage>("edit");
  const [known, setKnown] = useState<KnownState>({ status: "idle" });
  const [state, dispatch] = useReducer(bulkReducer, EMPTY);
  const [copyNotice, setCopyNotice] = useState<string | null>(null);
  const batch = useRef<string | null>(null);
  const ctl = useRef<AbortController | null>(null);
  const loadId = useRef(0);

  const parsed = useMemo(() => parseAddresses(text), [text]);
  const preview = useMemo(
    () => (known.status === "ready" ? classify(parsed.rows, known.known) : []),
    [parsed, known],
  );
  const counts = useMemo(() => summary(preview), [preview]);

  useEffect(() => () => ctl.current?.abort(), []);

  const reloadKnown = useCallback(() => {
    const id = (loadId.current += 1);
    setKnown({ status: "loading" });
    void collectKnown(
      (cursor) => members.list({ q: "", status: "all", limit: 100 }, cursor),
      () => members.invitations(),
    ).then((r) => {
      if (id !== loadId.current) return;
      setKnown(r.ok ? { status: "ready", known: r.known } : { status: "error", code: r.code });
    });
  }, [members]);

  const run = useCallback(
    (items: { key: number; email: string }[]) => {
      const rt = getAuthRuntime();
      const accountId = rt.store.accountId();
      const orgId = rt.store.orgId();
      const c = new AbortController();
      ctl.current = c;
      setStage("running");
      void runBatch({
        items,
        batch: batch.current!,
        invite: async (email, signal) => {
          if (!accountId || !orgId) throw { code: "session_invalid" };
          return rt.client.invite({ accountId, orgId, email, role: BULK_ROLE, signal });
        },
        record: (v) => api.record(v),
        now: Date.now,
        sleep,
        signal: c.signal,
        onEvent: (event) => dispatch({ type: "event", event }),
      }).then(() => {
        if (ctl.current !== c) return;
        dispatch({ type: "finish" });
        setStage("done");
      });
    },
    [api],
  );

  return {
    text,
    setText,
    parsed,
    stage,
    known,
    preview,
    counts,
    state,
    copyNotice,
    review: () => {
      setStage("preview");
      reloadKnown();
    },
    back: () => {
      loadId.current += 1;
      setKnown({ status: "idle" });
      setStage("edit");
    },
    reloadKnown,
    send: () => {
      if (known.status !== "ready" || counts.will === 0 || parsed.tooMany) return;
      batch.current = crypto.randomUUID();
      setCopyNotice(null);
      dispatch({ type: "start", rows: preview });
      run(
        preview.flatMap((r, key) =>
          r.status === "will" && r.email ? [{ key, email: r.email }] : [],
        ),
      );
    },
    stop: () => ctl.current?.abort(),
    retry: () => {
      setCopyNotice(null);
      const items = failedRows(state.rows).flatMap((r) =>
        r.email ? [{ key: r.key, email: r.email }] : [],
      );
      if (items.length === 0) return;
      dispatch({ type: "retry" });
      run(items);
    },
    copyFailed: () => {
      const value = copyText(failedRows(state.rows));
      void (async () => {
        try {
          await navigator.clipboard.writeText(value);
          setCopyNotice(invitationsBulkCopy.copied);
        } catch {
          setCopyNotice(invitationsBulkCopy.copyError);
        }
      })();
    },
    reset: () => {
      ctl.current?.abort();
      ctl.current = null;
      loadId.current += 1;
      batch.current = null;
      setText("");
      setStage("edit");
      setKnown({ status: "idle" });
      setCopyNotice(null);
      dispatch({ type: "start", rows: [] });
    },
  };
}
