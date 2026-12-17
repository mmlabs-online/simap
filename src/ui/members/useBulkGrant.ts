"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import type { MemberDto } from "@/lib/members/types";
import { BULK_GRANT_MAX_IDS } from "@/lib/points/bulk-grant";
import { apiErrorMessage } from "../copy/api";
import { usePointsGate } from "../points/points-gate";
import type { BulkDialogTarget } from "../points/BulkGrantDialog";
import type { PointsMemberApi } from "../points/points-member-api";
import type { BulkControl } from "./BulkGrantBar";
import type { MemberQuery } from "./members-state";
import {
  EMPTY_SELECTION,
  atCap,
  headerState,
  hiddenCount,
  isSelectable,
  reconcile,
  toggleLoaded,
  toggleOne,
  type Selection,
} from "./member-selection";

type Preview =
  | { kind: "loading" }
  | { kind: "ready"; recipients: number; ownMemberId: string | null }
  | { kind: "error"; code: string }
  | { kind: "off" };

/**
 * PTS-15 (Admin, points on): the selection, the recipient count and the dialog target for the Members page.
 * `control` is null when the viewer cannot bulk grant or the count has not loaded yet.
 */
export function useBulkGrant(
  api: PointsMemberApi,
  enabled: boolean,
  members: { status: "loading" | "error" | "ready"; items: MemberDto[] },
  query: MemberQuery,
) {
  const markOff = usePointsGate().markOff;
  const [preview, setPreview] = useState<Preview>({ kind: "loading" });
  const [selection, setSelection] = useState<Selection>(EMPTY_SELECTION);
  const [target, setTarget] = useState<BulkDialogTarget | null>(null);
  const lastQuery = useRef<MemberQuery | null>(null);
  const counter = useRef(0);

  const refresh = useCallback(async () => {
    const id = ++counter.current;
    const r = await api.bulkGrantPreview();
    if (id !== counter.current) return;
    if (r.ok) return setPreview({ kind: "ready", ...r.value });
    if (r.code === "points_off") markOff();
    setPreview(r.code === "not_allowed" ? { kind: "off" } : { kind: "error", code: r.code });
  }, [api, markOff]);

  useEffect(() => {
    if (!enabled) return;
    setPreview({ kind: "loading" });
    void refresh();
  }, [enabled, refresh]);

  const selfId = preview.kind === "ready" ? preview.ownMemberId : null;

  // A reload of the same query drops ticks that are gone; a new query keeps them (settled 3).
  useEffect(() => {
    if (members.status !== "ready") return;
    const changed = lastQuery.current !== query;
    lastQuery.current = query;
    setSelection((s) => reconcile(s, members.items, selfId, changed));
  }, [members.status]);

  const names = (items: MemberDto[]) => new Map(items.map((m) => [m.id, m.displayName]));

  const control: BulkControl | null =
    !enabled || preview.kind === "loading" || preview.kind === "off"
      ? null
      : {
          status: preview.kind === "ready" ? "ready" : "error",
          errorText: preview.kind === "error" ? apiErrorMessage(preview.code) : null,
          header: headerState(selection, members.items, selfId),
          tickedCount: selection.ids.size,
          hiddenCount: hiddenCount(selection, members.items),
          recipients: preview.kind === "ready" ? preview.recipients : 0,
          atCap: atCap(selection),
          isTicked: (m) => selection.ids.has(m.id),
          isSelectable: (m) => isSelectable(m, selfId),
          isSelf: (m) => selfId !== null && m.id === selfId,
          onToggle: (m) => setSelection((s) => toggleOne(s, m, selfId)),
          onToggleLoaded: () => setSelection((s) => toggleLoaded(s, members.items, selfId)),
          onGiveSelected: () =>
            setTarget({
              mode: "ids",
              ids: [...selection.ids.keys()].slice(0, BULK_GRANT_MAX_IDS),
              names: new Map(selection.ids),
            }),
          onGiveAll: () => setTarget({ mode: "all", names: names(members.items) }),
          onRetry: () => {
            setPreview({ kind: "loading" });
            void refresh();
          },
        };

  return {
    control,
    target,
    close: () => setTarget(null),
    /** After the result is closed: clear the ticks and re-read the count. */
    finish: () => {
      setTarget(null);
      setSelection(EMPTY_SELECTION);
      void refresh();
    },
  };
}
