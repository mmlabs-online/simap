"use client";

import { useEffect, useRef } from "react";
import { TUG_POSE_SIZE, TUG_POSES, TUG_SHEET_URL, tugPoseRect } from "@/lib/sprites/tug";
import { TUG_OPPONENTS, type TugOpponentId } from "@/lib/tug/rules";
import { tugOpponentNames, tugSheetCopy as copy } from "../copy/tug";
import { Button } from "../Button";
import { Icon } from "../Icon";
import { payBlock, type TugState } from "./play-flow";
import { needsReload, tugRefusal } from "./refusals";

function Face({ id, sheetUrl }: { id: TugOpponentId; sheetUrl: string }) {
  const rect = tugPoseRect(id, "pull.0")!;
  const rows = Object.values(TUG_POSES);
  const columns = Math.max(...rows.map((r) => r.length));
  return (
    <span
      aria-hidden="true"
      className="block flex-none"
      style={{
        width: TUG_POSE_SIZE,
        height: TUG_POSE_SIZE,
        backgroundImage: `url(${sheetUrl})`,
        backgroundPosition: `${-rect.x}px ${-rect.y}px`,
        backgroundSize: `${columns * TUG_POSE_SIZE}px ${rows.length * TUG_POSE_SIZE}px`,
        imageRendering: "pixelated",
      }}
    />
  );
}

/** The opponents with reward and state, the balance and the Hold to play switch (GAM-21 *Sheet*). */
export function TugChoose(p: {
  state: TugState;
  sheetUrl?: string;
  onSelect: (id: TugOpponentId) => void;
  onHold: (on: boolean) => void;
  onRetry: () => void;
}) {
  const { me, loadFailed, selected, hold } = p.state;
  const locked = p.state.phase === "paying";
  const list = useRef<HTMLFieldSetElement>(null);
  const loaded = me !== null;
  useEffect(() => {
    if (!loaded) return;
    // With all five beaten nothing is checked: the first choice then.
    const radios = list.current;
    const to =
      radios?.querySelector<HTMLInputElement>("input:checked") ??
      radios?.querySelector<HTMLInputElement>("input:not(:disabled)");
    to?.focus();
  }, [loaded]);

  if (loadFailed)
    return (
      <div className="flex flex-col items-start gap-3">
        <p role="alert" className="text-body">
          {copy.loadFailed}
        </p>
        <Button variant="outlined" onClick={p.onRetry}>
          {copy.retry}
        </Button>
      </div>
    );
  if (!me) return <p className="text-body text-text-secondary">{copy.loading}</p>;

  return (
    <>
      <fieldset ref={list} disabled={locked} className="m-0 flex flex-col gap-2 border-0 p-0">
        <legend className="mb-2 flex w-full flex-wrap items-baseline justify-between gap-x-2 p-0">
          <span className="text-label">{copy.choose}</span>
          {me.balance !== null && (
            <span className="text-caption text-text-secondary">{copy.balance(me.balance)}</span>
          )}
        </legend>
        {TUG_OPPONENTS.map(({ id }, i) => {
          const rung = me.opponents.find((o) => o.id === id);
          if (!rung) return null;
          const shut = rung.state === "locked";
          return (
            <label
              key={id}
              data-tug-rung={`${id} ${rung.state}`}
              className={`flex flex-none items-center gap-3 rounded-xl border-2 py-1 pr-3 pl-2 ${
                selected === id ? "border-workspace-action bg-ink-tint" : "border-border"
              } ${shut ? "cursor-not-allowed" : "cursor-pointer"}`}
            >
              <span className={shut ? "opacity-40 grayscale" : ""}>
                <Face id={id} sheetUrl={p.sheetUrl ?? TUG_SHEET_URL} />
              </span>
              <span className="flex min-w-0 flex-1 flex-col">
                <span className="text-label">{tugOpponentNames[id]}</span>
                <span
                  className={`text-caption ${
                    rung.state === "open" ? "font-semibold text-success" : "text-text-secondary"
                  }`}
                >
                  {shut
                    ? copy.locked(TUG_OPPONENTS[i - 1]!.id)
                    : rung.state === "beaten"
                      ? copy.beaten
                      : copy.pays(rung.reward)}
                </span>
              </span>
              {shut && <Icon name="lock" size={18} className="text-text-secondary" />}
              {rung.state === "beaten" && (
                <Icon name="check" size={18} className="text-text-secondary" />
              )}
              <input
                type="radio"
                name="tug-opponent"
                className="size-5 flex-none"
                checked={selected === id}
                disabled={shut}
                onChange={() => p.onSelect(id)}
              />
            </label>
          );
        })}
      </fieldset>
      <label className="flex min-h-control flex-none cursor-pointer items-center justify-between gap-3">
        <span className="flex flex-col">
          <span className="text-label">{copy.hold.label}</span>
          <span className="text-caption text-text-secondary">{copy.hold.hint}</span>
        </span>
        <input
          type="checkbox"
          role="switch"
          className="size-6 flex-none"
          checked={hold}
          disabled={locked}
          onChange={(e) => p.onHold(e.target.checked)}
        />
      </label>
      <p className="flex-none text-caption text-text-secondary">{copy.fun}</p>
    </>
  );
}

/** How to play, why Pay is off and Pay itself; a beaten opponent says here that it pays nothing. */
export function TugChooseFooter(p: { state: TugState; onPay: () => void; onRetry: () => void }) {
  const { me, selected, hold, error, phase, net, busySeconds } = p.state;
  const pay = useRef<HTMLDivElement>(null);
  // Pay is off while paying, so the browser drops the focus: give it back with the refusal.
  useEffect(() => {
    if (phase === "choosing" && error) pay.current?.querySelector("button")?.focus();
  }, [phase, error]);
  const stuck = phase === "paying" && net === "stuck";
  useEffect(() => {
    if (stuck) pay.current?.querySelector("button")?.focus();
  }, [stuck]);
  if (!me) return null;
  const blocked = payBlock(me);
  const why = blocked ?? error;
  const beaten = me.opponents.some((o) => o.id === selected && o.state === "beaten");
  return (
    <>
      <p className="text-label text-balance">{copy.howTo[hold ? "hold" : "tap"]}</p>
      {selected && <p className="text-caption text-text-secondary">{copy.tips[selected]}</p>}
      {why && (
        <p role="alert" className="text-label text-danger">
          {tugRefusal(why, busySeconds)}
        </p>
      )}
      {!why && !selected && <p className="text-label text-warning">{copy.allBeaten}</p>}
      {beaten && selected && (
        <p data-tug-pays-nothing="" className="text-label text-warning">
          {copy.paysNothing(selected)}
        </p>
      )}
      {phase === "paying" && net !== "ok" && (
        <p className="text-label text-warning">{stuck ? copy.payOnce : copy.unconfirmedStart}</p>
      )}
      <div ref={pay} className="contents">
        {stuck ? (
          <Button size="lg" fullWidth data-tug-first="" onClick={p.onRetry}>
            {copy.retry}
          </Button>
        ) : why && needsReload(why) ? (
          <Button size="lg" fullWidth onClick={() => window.location.reload()}>
            {copy.reload}
          </Button>
        ) : (
          <Button
            size="lg"
            fullWidth
            disabled={blocked !== null || !selected || phase === "paying"}
            onClick={p.onPay}
          >
            {phase === "paying" ? copy.paying : copy.pay}
          </Button>
        )}
      </div>
    </>
  );
}
