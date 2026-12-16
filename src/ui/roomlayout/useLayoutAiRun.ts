"use client";

import { useEffect, useMemo, useReducer, useRef, useState } from "react";
import {
  aiDialogReducer,
  initialAiDialog,
  isBusy,
  type AiDialogState,
} from "@/lib/layout-editor/ai-dialog";
import type { EditorAction, EditorState } from "@/lib/layout-editor/editor-state";
import { AI_MIN_GRID } from "@/lib/layout-ai/size-fit";
import {
  newAiRunLock,
  runClose,
  runConfirm,
  runDraw,
  runReload,
  runSelect,
  runStop,
  runSubmitPrompt,
  type AiRunDeps,
  type ReloadRoom,
} from "./ai-run";
import type { LayoutAiApi } from "./layout-ai-api";

/** Waiting copy changes once at 20 s and once at 60 s (no ticking clock). */
const PHASE_MS = [20_000, 60_000] as const;

export type LayoutAiActions = ReturnType<typeof useLayoutAiRun>["actions"];

/** The AI dialog's state and actions; calls, tokens and the editor hand-off live in `ai-run.ts`. */
export function useLayoutAiRun(i: {
  roomId: string;
  api: LayoutAiApi;
  editor: { state: EditorState; dispatch: (a: EditorAction) => void };
  onReload: ReloadRoom;
  /** The room's floor plan image, if any. */
  planImage: { version: number } | null;
}) {
  const [s, dispatch] = useReducer(aiDialogReducer, initialAiDialog);
  const [phase, setPhase] = useState<{ key: string; n: 0 | 1 | 2 }>({ key: "", n: 0 });
  const lockRef = useRef(newAiRunLock());
  const dialogRef = useRef<AiDialogState>(s);
  const editorRef = useRef(i.editor.state);
  const propsRef = useRef(i);
  dialogRef.current = s;
  editorRef.current = i.editor.state;
  propsRef.current = i;

  const busy = isBusy(s);
  const runKey = `${s.step}:${s.token}`;
  useEffect(() => {
    if (!busy) return;
    const timers = PHASE_MS.map((ms, k) =>
      setTimeout(() => setPhase({ key: runKey, n: (k + 1) as 1 | 2 }), ms),
    );
    return () => timers.forEach(clearTimeout);
  }, [busy, runKey]);
  // A phase belongs to one run: a new run reads as phase 0 until its own timers fire.
  const waitPhase = busy && phase.key === runKey ? phase.n : 0;

  // An upload from inside the open dialog changes the room's image: show it.
  const planVersion = i.planImage?.version ?? null;
  useEffect(() => {
    dispatch({ type: "setImage", image: planVersion === null ? null : { version: planVersion } });
  }, [planVersion]);

  useEffect(() => {
    const lock = lockRef.current;
    return () => lock.abort?.abort();
  }, []);

  const actions = useMemo(() => {
    const deps = (): AiRunDeps => ({
      roomId: propsRef.current.roomId,
      api: propsRef.current.api,
      lock: lockRef.current,
      getDialog: () => dialogRef.current,
      getEditor: () => editorRef.current,
      dispatch,
      dispatchEditor: (a) => propsRef.current.editor.dispatch(a),
      onReload: () => propsRef.current.onReload(),
    });
    return {
      open: () =>
        dispatch({
          type: "open",
          image: propsRef.current.planImage
            ? { version: propsRef.current.planImage.version }
            : null,
        }),
      /** Continue at step 2 with a floor plan analysis made before the room existed (SIM-119.7c). */
      resume: (runId: string) => {
        const { planImage } = propsRef.current;
        const e = editorRef.current;
        if (!planImage) return;
        dispatch({
          type: "resume",
          runId,
          imageVersion: planImage.version,
          room: {
            w: e.baseline.w,
            h: e.baseline.h,
            minW: AI_MIN_GRID.w,
            minH: AI_MIN_GRID.h,
            layoutVersion: e.baseVersion,
          },
        });
      },
      toggleImage: () => dispatch({ type: "toggleImage" }),
      close: (opts?: { reload?: boolean }) => runClose(deps(), opts),
      stop: () => runStop(deps()),
      editPrompt: (text: string) => dispatch({ type: "editPrompt", text }),
      editSize: (field: "w" | "h", text: string) => dispatch({ type: "editSize", field, text }),
      useMin: () => dispatch({ type: "useMin" }),
      changePrompt: () => dispatch({ type: "changePrompt" }),
      submitPrompt: () => void runSubmitPrompt(deps()),
      confirm: () => void runConfirm(deps()),
      draw: () => void runDraw(deps()),
      select: (index: number) => runSelect(deps(), index),
      reload: () => void runReload(deps()),
    };
  }, []);

  return { s, waitPhase, running: busy || lockRef.current.inFlight, actions };
}
