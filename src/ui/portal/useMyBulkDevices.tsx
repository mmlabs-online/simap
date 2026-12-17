"use client";

import { useRef, useState, type ReactNode } from "react";
import type { ApiFetch } from "@/lib/api/fetch";
import type { BulkAction } from "@/lib/devices/bulk";
import type { DeviceDto } from "@/lib/devices/types";
import type { BulkApi, BulkCall, BulkRefresh } from "../devices/bulk-api";
import { snapshotOf, type BulkSummary, type Snapshot } from "../devices/bulk-result";
import { BulkResult } from "../devices/BulkResult";
import type { SeatsApi } from "../seats/seats-api";
import { BulkPlaceDialog, BulkReturnDialog, BulkTransferDialog } from "./MyBulkDialogs";
import { MyBulkBar } from "./MyBulkBar";
import { afterBulk, keepRows, ownerIdOf, type MyDevicesSelection } from "./my-bulk";

type Dialog = "return" | "transfer" | "place";
const ACTION: Record<Dialog, BulkAction> = {
  return: "return",
  transfer: "transfer",
  place: "place",
};

/** Selection, bulk bar, dialogs and result of My devices (POR-03, D145). Every tier. */
export function useMyBulkDevices({
  items,
  status,
  truncated,
  api,
  apiFetch,
  seatsApi,
  refreshAll,
  headingRef,
  resultRef,
}: {
  items: DeviceDto[];
  status: "loading" | "error" | "ready";
  truncated: boolean;
  api: BulkApi;
  apiFetch: ApiFetch;
  seatsApi: SeatsApi;
  refreshAll: () => BulkRefresh;
  headingRef: React.RefObject<HTMLHeadingElement | null>;
  resultRef: React.RefObject<HTMLHeadingElement | null>;
}): { selection?: MyDevicesSelection; bar: ReactNode; result: ReactNode; dialogs: ReactNode } {
  const [ids, setIds] = useState<ReadonlySet<string>>(new Set());
  const [busy, setBusy] = useState(false);
  const running = useRef(false);
  const [open, setOpen] = useState<Dialog | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [reloadToken, setReloadToken] = useState(0);
  const [snapshot, setSnapshot] = useState<Snapshot>(new Map());
  const [summary, setSummary] = useState<BulkSummary | null>(null);

  const selected = keepRows(ids, items);
  const selection: MyDevicesSelection | undefined =
    status === "ready" && items.length > 0
      ? { ids: selected, disabled: busy, truncated, onChange: setIds }
      : undefined;

  function begin(dialog: Dialog) {
    setSummary(null);
    setError(null);
    setSnapshot(snapshotOf(items, selected));
    setOpen(dialog);
  }

  async function run(call: () => BulkCall, dialog: Dialog) {
    if (running.current) return;
    running.current = true;
    setBusy(true);
    setError(null);
    const outcome = afterBulk(await call(), snapshot, ACTION[dialog]);
    if (outcome.kind === "report") {
      setOpen(null);
      setSummary(outcome.summary);
      await refreshAll();
      setIds(new Set());
      resultRef.current?.focus();
    } else {
      setError(outcome.message);
      if (outcome.reloadMembers || outcome.reloadSeats) setReloadToken((t) => t + 1);
      if (outcome.refresh) void refreshAll();
    }
    setBusy(false);
    running.current = false;
  }

  const close = () => setOpen(null);
  const frozen = [...snapshot.keys()];
  const count = selected.size;
  const bar =
    count > 0 ? (
      <MyBulkBar
        count={count}
        busy={busy}
        onReturn={() => begin("return")}
        onTransfer={() => begin("transfer")}
        onPlace={() => begin("place")}
        onClear={() => {
          setIds(new Set());
          headingRef.current?.focus();
        }}
      />
    ) : null;
  const result = summary ? (
    <BulkResult
      summary={summary}
      headingRef={resultRef}
      onDismiss={() => {
        setSummary(null);
        headingRef.current?.focus();
      }}
    />
  ) : null;
  const common = { count: frozen.length, submitting: busy, error, onClose: close };
  const dialogs =
    open === "return" ? (
      <BulkReturnDialog
        {...common}
        onSubmit={(note) => void run(() => api.mineReturn({ ids: frozen, note }), "return")}
      />
    ) : open === "transfer" ? (
      <BulkTransferDialog
        {...common}
        selfId={ownerIdOf(items, new Set(frozen))}
        seatsApi={seatsApi}
        reloadToken={reloadToken}
        onSubmit={(v) => void run(() => api.mineTransfer({ ids: frozen, ...v }), "transfer")}
      />
    ) : open === "place" ? (
      <BulkPlaceDialog
        {...common}
        apiFetch={apiFetch}
        seatsApi={seatsApi}
        reloadToken={reloadToken}
        ids={frozen}
        onSubmit={(v) => void run(() => api.minePlace({ ids: frozen, ...v }), "place")}
      />
    ) : null;
  return { selection, bar, result, dialogs };
}
