"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import {
  ROUND_PAUSE_MS,
  TYPE_MS,
  buildRound,
  revealPlan,
  type TerminalPart,
} from "@/lib/fake-terminal";
import { lightsCopy, terminalData } from "../copy/lights";
import { useReducedMotion } from "./useReducedMotion";

const TONE: Record<NonNullable<TerminalPart["tone"]>, string> = {
  prompt: "text-[#5fd7ff]",
  was: "text-[#ff6b6b]",
  now: "text-[#5af78e]",
};

/**
 * The decorative terminal that covers the map while the lights are off (D211): a dark window, fixed colours in
 * both themes, that types a command, streams warnings, prints the subset lines and starts the next round.
 * Reduced motion shows one whole round and does not loop.
 */
export function FakeTerminal() {
  const reduced = useReducedMotion();
  const [round, setRound] = useState(0);
  const [shown, setShown] = useState(1);
  const [typed, setTyped] = useState(0);
  const lines = useMemo(() => buildRound(round, terminalData), [round]);
  const bodyRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (reduced) return;
    const at = revealPlan(lines, false);
    const timers: ReturnType<typeof setTimeout>[] = [];
    const commandLength = lines[0].parts.map((p) => p.text).join("").length;
    let n = 0;
    const typer = setInterval(() => {
      n += 1;
      setTyped(n);
      if (n >= commandLength) clearInterval(typer);
    }, TYPE_MS);
    for (let i = 1; i < lines.length; i++) timers.push(setTimeout(() => setShown(i + 1), at[i]));
    timers.push(
      setTimeout(
        () => {
          setRound((r) => r + 1);
          setShown(1);
          setTyped(0);
        },
        at[lines.length - 1] + ROUND_PAUSE_MS,
      ),
    );
    return () => {
      clearInterval(typer);
      timers.forEach(clearTimeout);
    };
  }, [lines, reduced]);

  useEffect(() => {
    const el = bodyRef.current;
    if (el) el.scrollTop = el.scrollHeight;
  }, [shown, typed]);

  const count = reduced ? lines.length : shown;
  return (
    <div className="flex h-full min-h-0 w-full flex-col overflow-hidden rounded-md border border-divider bg-[#1e1f22] font-mono text-label text-[#d8dadf]">
      <p className="sr-only">{lightsCopy.terminalNote}</p>
      <div aria-hidden className="flex shrink-0 items-center gap-2 bg-[#2b2d31] px-3 py-2">
        <span className="size-3 rounded-full bg-[#ff5f56]" />
        <span className="size-3 rounded-full bg-[#ffbd2e]" />
        <span className="size-3 rounded-full bg-[#27c93f]" />
      </div>
      <div
        ref={bodyRef}
        aria-hidden
        className="min-h-0 flex-1 overflow-hidden px-3 pt-3 pb-16 whitespace-pre-wrap"
      >
        {lines.slice(0, count).map((line, i) => {
          const typing = !reduced && i === 0;
          let budget = typing ? typed : Infinity;
          return (
            <div key={i} className="break-words">
              {line.parts.map((p, j) => {
                const text = p.text.slice(0, budget);
                budget -= text.length;
                return text === "" ? null : (
                  <span key={j} className={p.tone ? TONE[p.tone] : undefined}>
                    {text}
                  </span>
                );
              })}
              {line.kind === "cursor" && (
                <span className="ml-1 inline-block h-[1em] w-[0.6em] translate-y-[0.15em] bg-[#d8dadf]" />
              )}
            </div>
          );
        })}
      </div>
    </div>
  );
}
