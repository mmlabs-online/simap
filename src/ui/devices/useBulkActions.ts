"use client";

import { useEffect, useReducer, useRef, useState } from "react";
import type { DeviceDto } from "@/lib/devices/types";
import { apiErrorMessage } from "../copy/api";
import { saveBlob } from "../dashboard/save-blob";
import { exportNotice, settleBulk, type BulkKind, type BulkResultView } from "./bulk-result";
import {
  EMPTY_SELECTION,
  clear,
  filterChanged,
  prune,
  selectedIds,
  selectionReducer,
  toggle,
  toggleAll,
} from "./bulk-selection";
import type { DevicesApi } from "./devices-api";
import type { DevicesViewProps } from "./DevicesView";

/** Admin bulk selection and actions of the Devices page (DEV-14): state, confirm and export flows, result. */
export function useBulkActions({
  api,
  items,
  truncated,
  acting,
  setNotice,
  refreshAll,
}: {
  api: DevicesApi;
  items: DeviceDto[];
  truncated: boolean;
  acting: React.RefObject<boolean>;
  setNotice: (n: DevicesViewProps["notice"]) => void;
  refreshAll: () => Promise<unknown>;
}) {
  const [state, dispatch] = useReducer(selectionReducer, EMPTY_SELECTION);
  const [confirming, setConfirming] = useState<BulkKind | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [dialogError, setDialogError] = useState<string | null>(null);
  const [result, setResult] = useState<BulkResultView | null>(null);
  const [exporting, setExporting] = useState(false);
  const [focusResult, setFocusResult] = useState(false);
  const resultHeadingRef = useRef<HTMLHeadingElement>(null);

  useEffect(() => {
    dispatch(prune(items.map((d) => d.id)));
  }, [items]);

  // Applied after the commit, so the heading exists.
  useEffect(() => {
    if (!focusResult) return;
    resultHeadingRef.current?.focus();
    setFocusResult(false);
  }, [focusResult]);

  const visibleIds = items.map((d) => d.id);
  const ids = selectedIds(state.ids, visibleIds);

  async function confirm() {
    if (confirming === null || acting.current) return;
    const kind = confirming;
    const before = items;
    acting.current = true;
    setNotice(null);
    setResult(null);
    setDialogError(null);
    setSubmitting(true);
    const call = kind === "take_back" ? api.bulkTakeBack(ids) : api.bulkDelete(ids);
    const settled = settleBulk(kind, await call, before);
    if (settled.kind === "error") {
      setDialogError(settled.message);
      if (settled.refresh) await refreshAll();
    } else {
      setConfirming(null);
      setResult(settled.view);
      dispatch(clear());
      await refreshAll();
      setFocusResult(true);
    }
    acting.current = false;
    setSubmitting(false);
  }

  async function exportSelected() {
    if (acting.current) return;
    acting.current = true;
    setNotice(null);
    setExporting(true);
    const r = await api.bulkExport(ids);
    if (r.ok) {
      saveBlob(r.value.blob, r.value.filename);
      setNotice(exportNotice(r.value.skipped));
    } else {
      setNotice({ tone: "error", text: apiErrorMessage(r.code) });
    }
    acting.current = false;
    setExporting(false);
  }

  return {
    filterChanged: () => dispatch(filterChanged()),
    selection: {
      selected: state.ids,
      onToggle: (id: string) => dispatch(toggle(id)),
      onToggleAll: () => dispatch(toggleAll(visibleIds)),
    },
    bar: {
      count: ids.length,
      truncated,
      busy: exporting || submitting,
      onTakeBack: () => {
        setDialogError(null);
        setConfirming("take_back");
      },
      onDelete: () => {
        setDialogError(null);
        setConfirming("delete");
      },
      onExport: () => void exportSelected(),
      onClear: () => dispatch(clear()),
    },
    dialog: {
      kind: confirming,
      count: ids.length,
      submitting,
      error: dialogError,
      onClose: () => setConfirming(null),
      onConfirm: () => void confirm(),
    },
    result,
    resultHeadingRef,
    dismissResult: () => setResult(null),
  };
}
