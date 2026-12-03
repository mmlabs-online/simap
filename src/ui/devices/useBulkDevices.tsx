"use client";

import { useRef, useState, type ReactNode } from "react";
import type { AssignValue, DeviceDto, PlacementFilter } from "@/lib/devices/types";
import { apiErrorMessage } from "../copy/api";
import { devicesCopy } from "../copy/devices";
import { saveBlob } from "../dashboard/save-blob";
import type { SeatsApi } from "../seats/seats-api";
import type { BulkApi, BulkCall, BulkRefresh } from "./bulk-api";
import {
  bulkSummary,
  exportNotice,
  settleBulk,
  snapshotOf,
  type BulkSummary,
  type Snapshot,
} from "./bulk-result";
import { BulkActionBar } from "./BulkActionBar";
import { BulkAssignDialog, BulkConfirmDialog } from "./BulkDialogs";
import { BulkResult } from "./BulkResult";
import type { DeviceSelection } from "./DeviceTable";
import {
  EMPTY_SELECTION,
  headerState,
  toggleAll,
  toggleOne,
  visibleSelection,
  type SelectionState,
} from "./device-selection";
import type { DevicesViewProps } from "./DevicesView";

type Dialog = "assign" | "take_back" | "delete";

/** Selection, bulk bar, dialogs and result of the Devices page (DEV-14). `enabled` is Admin only. */
export function useBulkDevices({
  enabled,
  filter,
  items,
  status,
  truncated,
  api,
  seatsApi,
  refreshAll,
  setNotice,
  headingRef,
  resultRef,
}: {
  enabled: boolean;
  filter: PlacementFilter;
  items: DeviceDto[];
  status: "loading" | "error" | "ready";
  truncated: boolean;
  api: BulkApi;
  seatsApi: SeatsApi;
  refreshAll: () => BulkRefresh;
  setNotice: (n: DevicesViewProps["notice"]) => void;
  headingRef: React.RefObject<HTMLHeadingElement | null>;
  resultRef: React.RefObject<HTMLHeadingElement | null>;
}): { selection?: DeviceSelection; bar: ReactNode; result: ReactNode; dialogs: ReactNode } {
  const [state, setState] = useState<SelectionState>(EMPTY_SELECTION(filter));
  const [busy, setBusy] = useState(false);
  const running = useRef(false);
  const [open, setOpen] = useState<Dialog | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [reloadToken, setReloadToken] = useState(0);
  const [snapshot, setSnapshot] = useState<Snapshot>(new Map());
  const [summary, setSummary] = useState<BulkSummary | null>(null);

  const visible = visibleSelection(state, filter, items);
  const ids = [...visible];
  const none = { bar: null, result: null, dialogs: null };
  if (!enabled) return none;

  const header = headerState(visible, items);
  const selection: DeviceSelection | undefined =
    status === "ready" && items.length > 0
      ? {
          ids: visible,
          header,
          selectAllLabel: devicesCopy.bulk.selectAll(items.length, truncated),
          disabled: busy,
          onToggle: (id) => setState(toggleOne(state, filter, visible, id)),
          onToggleAll: () => setState(toggleAll(state, filter, visible, items)),
        }
      : undefined;

  function begin(dialog: Dialog | null) {
    setNotice(null);
    setSummary(null);
    setError(null);
    setSnapshot(snapshotOf(items, visible));
    setOpen(dialog);
  }

  async function runReport(call: () => BulkCall) {
    if (running.current) return;
    running.current = true;
    setBusy(true);
    setError(null);
    const outcome = settleBulk(await call());
    if (outcome.kind === "report") {
      setOpen(null);
      setSummary(bulkSummary(outcome.report, snapshot));
      await refreshAll();
      setState(EMPTY_SELECTION(filter));
      resultRef.current?.focus();
    } else {
      setError(
        outcome.written ? `${outcome.message} ${devicesCopy.bulk.retrySafe}` : outcome.message,
      );
      if (outcome.reloadMembers) setReloadToken((t) => t + 1);
      if (outcome.written) void refreshAll();
    }
    setBusy(false);
    running.current = false;
  }

  async function onExport() {
    if (running.current) return;
    running.current = true;
    setBusy(true);
    setNotice(null);
    setSummary(null);
    const r = await api.exportCsv(ids);
    if (r.ok) {
      saveBlob(r.blob, r.filename);
      setNotice({ tone: "status", text: exportNotice(ids.length, r.skipped) });
    } else {
      setNotice({ tone: "error", text: apiErrorMessage(r.code) });
    }
    setBusy(false);
    running.current = false;
  }

  const close = () => setOpen(null);
  const frozen = [...snapshot.keys()];
  const bar =
    ids.length > 0 ? (
      <BulkActionBar
        count={ids.length}
        busy={busy}
        onAssign={() => begin("assign")}
        onTakeBack={() => begin("take_back")}
        onDelete={() => begin("delete")}
        onExport={() => void onExport()}
        onClear={() => {
          setState(EMPTY_SELECTION(filter));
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
  const dialogs =
    open === "assign" ? (
      <BulkAssignDialog
        count={frozen.length}
        seatsApi={seatsApi}
        reloadToken={reloadToken}
        error={error}
        submitting={busy}
        onClose={close}
        onSubmit={(v: AssignValue) => void runReport(() => api.assign({ ids: frozen, ...v }))}
      />
    ) : open ? (
      <BulkConfirmDialog
        kind={open}
        count={frozen.length}
        submitting={busy}
        error={error}
        onClose={close}
        onSubmit={() =>
          void runReport(() => (open === "delete" ? api.remove(frozen) : api.takeBack(frozen)))
        }
      />
    ) : null;
  return { selection, bar, result, dialogs };
}
