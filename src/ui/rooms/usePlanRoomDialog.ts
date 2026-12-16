"use client";

import { useEffect, useMemo, useReducer, useRef, useState } from "react";
import {
  initialPlanDialog,
  planDialogReducer,
  type PlanDialogState,
  type PlanForm,
} from "@/lib/rooms/plan-dialog";
import { preparePlanImage } from "../plan-image/prepare";
import type { PlanRoomApi } from "./plan-room-api";
import {
  newPlanRunLock,
  runAnalyse,
  runClose,
  runCreate,
  runPick,
  runStop,
  type PlanBytes,
  type PlanRunDeps,
} from "./plan-room-run";

export type PlanRoomActions = ReturnType<typeof usePlanRoomDialog>["actions"];

/** State and actions of the "New room from floor plan" dialog; calls and tokens live in `plan-room-run.ts`. */
export function usePlanRoomDialog(api: PlanRoomApi) {
  const [s, dispatch] = useReducer(planDialogReducer, initialPlanDialog, (init) =>
    planDialogReducer(init, { type: "open" }),
  );
  const lockRef = useRef(newPlanRunLock());
  const holder = useRef<PlanBytes | null>(null);
  const stateRef = useRef<PlanDialogState>(s);
  stateRef.current = s;
  const apiRef = useRef(api);
  apiRef.current = api;

  // The preview is a blob URL of the prepared bytes; it is revoked when replaced, on close and on unmount.
  const [previewUrl, setPreviewUrl] = useState<string | null>(null);
  const imageKey = s.image?.status === "ready" ? s.image : null;
  useEffect(() => {
    const held = holder.current;
    if (!imageKey || !held) {
      setPreviewUrl(null);
      return;
    }
    const url = URL.createObjectURL(new Blob([held.bytes as BlobPart], { type: held.mime }));
    setPreviewUrl(url);
    return () => URL.revokeObjectURL(url);
  }, [imageKey]);

  useEffect(() => {
    const lock = lockRef.current;
    return () => {
      lock.token++;
      lock.abort?.abort();
      holder.current = null;
    };
  }, []);

  const actions = useMemo(() => {
    const deps = (): PlanRunDeps => ({
      api: apiRef.current,
      prepare: preparePlanImage,
      lock: lockRef.current,
      holder,
      getState: () => stateRef.current,
      dispatch,
    });
    return {
      pick: (file: Blob) => void runPick(deps(), file),
      editPrompt: (text: string) => dispatch({ type: "editPrompt", text }),
      editForm: (field: keyof PlanForm, text: string) =>
        dispatch({ type: "editForm", field, text }),
      analyse: () => void runAnalyse(deps()),
      stop: () => runStop(deps()),
      back: () => dispatch({ type: "back" }),
      create: () => void runCreate(deps()),
      /** False (nothing done) while the room is being created. */
      close: () => runClose(deps()),
    };
  }, []);

  return { s, previewUrl, actions };
}
