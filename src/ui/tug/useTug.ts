"use client";

import {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ButtonHTMLAttributes,
} from "react";
import { createHoldInput, eventTime, type HoldInput } from "@/lib/tug/input";
import type { TugOpponentId } from "@/lib/tug/rules";
import {
  CLOSED_TUG,
  createTugFlow,
  type TugPlayApi,
  type TugState,
  type TugTarget,
} from "./play-flow";

/** How often the match is brought up to the clock. A throttled hidden tab still finishes it. */
const TIMER_MS = 25;

export type TugButtonProps = Pick<
  ButtonHTMLAttributes<HTMLButtonElement>,
  | "onPointerDown"
  | "onPointerUp"
  | "onPointerCancel"
  | "onLostPointerCapture"
  | "onClick"
  | "onKeyDown"
>;

export type Tug = {
  state: TugState;
  /** The big button is down right now. */
  held: boolean;
  button: TugButtonProps;
  open: (target: TugTarget) => void;
  close: () => void;
  again: () => void;
  select: (id: TugOpponentId) => void;
  setHold: (on: boolean) => void;
  pay: () => void;
};

/** The tug-of-war sheet of one member. `api` and `newId` are read once. */
export function useTug(api: TugPlayApi, o: { newId: () => string }): Tug {
  const [state, setState] = useState<TugState>(CLOSED_TUG);
  const [held, setHeld] = useState(false);
  const [flow] = useState(() =>
    createTugFlow({
      api,
      newId: o.newId,
      perfNow: () => performance.now(),
      storage: () => window.localStorage,
      onChange: setState,
    }),
  );
  const input = useRef<HoldInput | null>(null);

  const { phase } = state;
  const timing =
    phase === "playing" || ((phase === "result" || phase === "failed") && !state.ready);
  useEffect(() => {
    if (!timing) return;
    const timer = window.setInterval(() => flow.tick(), TIMER_MS);
    return () => window.clearInterval(timer);
  }, [flow, timing]);

  // Space stays captured while the result is sent, so it neither scrolls nor presses anything.
  const matching = phase === "playing" || phase === "sending";
  useEffect(() => {
    if (!matching) return;
    const held = createHoldInput((down, at) => {
      flow.press(down, at);
      setHeld(down);
    });
    input.current = held;
    const key = (e: KeyboardEvent) => {
      if (e.code !== "Space") return;
      e.preventDefault();
      if (!e.repeat) held.set("space", e.type === "keydown", at(e));
    };
    const release = () => held.releaseAll(performance.now());
    const hidden = () => {
      if (document.visibilityState === "hidden") release();
    };
    window.addEventListener("keydown", key);
    window.addEventListener("keyup", key);
    window.addEventListener("blur", release);
    window.addEventListener("pagehide", release);
    document.addEventListener("visibilitychange", hidden);
    return () => {
      window.removeEventListener("keydown", key);
      window.removeEventListener("keyup", key);
      window.removeEventListener("blur", release);
      window.removeEventListener("pagehide", release);
      document.removeEventListener("visibilitychange", hidden);
      input.current = null;
      setHeld(false);
    };
  }, [flow, matching]);

  const up = useCallback((e: React.PointerEvent) => {
    input.current?.set(`pointer:${e.pointerId}`, false, at(e));
  }, []);
  const button = useMemo<TugButtonProps>(
    () => ({
      onPointerDown: (e) => {
        if (e.button !== 0) return;
        try {
          e.currentTarget.setPointerCapture(e.pointerId);
        } catch {
          // The pointer is already gone.
        }
        input.current?.set(`pointer:${e.pointerId}`, true, at(e));
      },
      onPointerUp: up,
      onPointerCancel: up,
      onLostPointerCapture: up,
      // A click without a pointer comes from assistive technology or Enter: one tap.
      onClick: (e) => {
        if (e.detail !== 0) return;
        input.current?.set("click", true, at(e));
        input.current?.set("click", false, at(e));
      },
      onKeyDown: (e) => {
        if (e.key === "Enter" && e.repeat) e.preventDefault();
      },
    }),
    [up],
  );

  return {
    state,
    held,
    button,
    open: flow.open,
    close: flow.close,
    again: flow.again,
    select: flow.select,
    setHold: flow.setHold,
    pay: () => void flow.pay(),
  };
}

const at = (e: { timeStamp: number }) => eventTime(e.timeStamp, performance.now());
