"use client";

import { useId } from "react";
import { drawPhase, buyGate, type BuyGate, type Viewer } from "@/lib/lottery/panel";
import { pickNumber, type Digit } from "@/lib/lottery/picker";
import type { LotteryStateDto } from "@/lib/lottery/types";
import { Button } from "../Button";
import { Icon } from "../Icon";
import { lotteryCopy } from "../copy/lottery";
import type { PointsMemberApi } from "../points/points-member-api";
import { DigitRow, PickBalls } from "./BallPicker";
import { LotteryDialog } from "./LotteryDialog";
import { DrawCountdown, JackpotBlock, RuleLine } from "./LotteryParts";
import type { LotteryApi } from "./lottery-api";
import type { LotterySnapshot } from "./useLotteryState";
import { useLotteryBuy, type LotteryBuy } from "./useLotteryBuy";
import { useServerNow } from "./useServerNow";

const copy = lotteryCopy;

/** The reason the Buy button is disabled, as visible text. */
export function blockText(
  block: LotteryBuy["block"],
  remaining: number,
  cap: number,
): string | null {
  if (block === null) return null;
  return block === "cap" ? copy.buy.block.cap(remaining, cap) : copy.buy.block[block];
}

const gateText = (gate: BuyGate | null): string | null =>
  gate && !gate.show ? (gate.reason === "closed" ? copy.closed : copy.gate[gate.reason]) : null;

export type LotteryBuySheetViewProps = {
  open: boolean;
  state: LotteryStateDto | null;
  /** The server time now; null before the first read. */
  serverMs: number | null;
  gate: BuyGate | null;
  /** The Buy state; null while there is no draw on sale. */
  buy: LotteryBuy | null;
  onClose: () => void;
};

/** One slip ticket: its three digits as small balls and a remove button, in one pill (GAM-05). */
function SlipChip({
  number,
  issue,
  onRemove,
}: {
  number: string;
  issue: boolean;
  onRemove: () => void;
}) {
  return (
    <span
      className={`flex items-center gap-1 rounded-full border-2 bg-surface py-1 pr-1 pl-2 ${issue ? "border-danger" : "border-border-strong"}`}
    >
      <span className="sr-only">{number}</span>
      {[...number].map((d, k) => (
        <span
          key={k}
          aria-hidden="true"
          className="flex size-7 items-center justify-center rounded-full bg-pixel-primary text-label font-semibold tabular-nums text-on-action"
        >
          {d}
        </span>
      ))}
      <button
        type="button"
        aria-label={copy.buy.remove(number)}
        title={copy.buy.remove(number)}
        onClick={onRemove}
        className="state-layer inline-flex size-8 cursor-pointer items-center justify-center rounded-full text-text-secondary hover:bg-canvas hover:text-text-primary focus-visible:outline-2 focus-visible:outline-pixel-primary"
      >
        <Icon name="close" size={18} />
      </button>
    </span>
  );
}

const DIGIT_ROWS = [
  [0, copy.sheet.digits.first],
  [1, copy.sheet.digits.second],
  [2, copy.sheet.digits.third],
] as const;

/** The SiLoteri Buy sheet (GAM-05): a Vietlott Max 3D-style picker, a ticket slip and the Buy button. Pure view. */
export function LotteryBuySheetView(p: LotteryBuySheetViewProps) {
  const reasonId = useId();
  if (!p.open) return null;

  const s = p.state;
  const draw = s?.selling ?? null;
  const buy = p.buy;
  const body = (() => {
    if (!s || p.serverMs === null) return <p className="text-label">{copy.loading}</p>;
    if (!draw || !buy) return <p className="text-body font-semibold">{copy.closed}</p>;
    return null;
  })();
  if (body) {
    return (
      <LotteryDialog open size="lg" title={copy.sheet.title} onClose={p.onClose}>
        {body}
      </LotteryDialog>
    );
  }
  const serverMs = p.serverMs!;
  const phase = drawPhase(draw!, serverMs, s!.settling);
  const header = (
    <div className="sticky top-0 z-10 flex flex-wrap items-start justify-between gap-4 bg-surface pb-2">
      <JackpotBlock draw={draw!} />
      <DrawCountdown draw={draw!} serverMs={serverMs} phase={phase} />
    </div>
  );

  if (buy!.bought) {
    return (
      <LotteryDialog open size="lg" title={copy.sheet.title} onClose={p.onClose}>
        {header}
        <section aria-label={copy.sheet.boughtTitle} className="flex flex-col gap-2">
          <h3 className="text-caption text-text-secondary">{copy.sheet.boughtTitle}</h3>
          {buy!.message && (
            <p role="status" className="text-label text-text-primary">
              {buy!.message.text}
            </p>
          )}
          <ul className="flex flex-wrap gap-2">
            {buy!.bought.map((n) => (
              <li
                key={n}
                className="rounded-md border border-border px-2 py-1 text-label tabular-nums"
              >
                {n}
              </li>
            ))}
          </ul>
        </section>
        <div className="flex flex-wrap gap-2">
          <Button variant="tonal" onClick={buy!.clearBought}>
            {copy.sheet.buyMore}
          </Button>
          <Button variant="pixel" onClick={p.onClose}>
            {copy.sheet.done}
          </Button>
        </div>
      </LotteryDialog>
    );
  }

  const b = buy!;
  const complete = pickNumber(b.pick) !== null;
  const gateReason = gateText(p.gate);
  const reason =
    gateReason ?? (b.block === "empty" ? null : blockText(b.block, b.remaining, b.cap));
  const disabled = gateReason !== null || b.block !== null || b.busy;

  const footer = (
    <>
      <p className="text-label text-text-primary">
        {copy.buy.total(b.slip.length, b.slip.length * b.price)}
      </p>
      {b.balance !== null && (
        <p className="text-caption text-text-secondary">{copy.buy.balance(b.balance)}</p>
      )}
      <Button
        variant="pixel"
        aria-disabled={disabled}
        aria-describedby={reason ? reasonId : undefined}
        onClick={() => {
          if (!disabled) b.submit();
        }}
        className={disabled ? "opacity-50" : ""}
      >
        {b.busy ? copy.buy.buying : copy.buy.submit}
      </Button>
      {reason && (
        <p id={reasonId} className="text-caption text-text-secondary">
          {reason}
        </p>
      )}
      {b.message &&
        (b.message.kind === "error" ? (
          <p role="alert" className="text-label text-danger">
            {b.message.text}
          </p>
        ) : (
          <p role="status" className="text-label text-text-primary">
            {b.message.text}
          </p>
        ))}
    </>
  );

  return (
    <LotteryDialog open size="lg" title={copy.sheet.title} onClose={p.onClose} footer={footer}>
      {header}
      <PickBalls pick={b.pick} />
      <RuleLine draw={draw!} />
      {b.rule === "any_order" && (
        <p className="text-caption text-text-secondary">{copy.sheet.odds}</p>
      )}
      <div className="flex flex-col gap-3">
        {DIGIT_ROWS.map(([pos, label]) => (
          <DigitRow
            key={pos}
            label={label}
            value={b.pick[pos]}
            onPick={(d: Digit) => b.setDigit(pos, d)}
          />
        ))}
      </div>
      <div className="flex flex-wrap gap-2">
        <Button variant="tonal" onClick={b.random}>
          {copy.sheet.random}
        </Button>
        <Button
          variant="pixel"
          aria-disabled={!complete}
          onClick={() => {
            if (complete) b.add();
          }}
          className={complete ? "" : "opacity-50"}
        >
          {copy.sheet.add}
        </Button>
      </div>
      {b.addIssue && (
        <p role="alert" className="text-label text-danger">
          {b.addIssue.reason === "same"
            ? copy.sheet.refused.same(b.addIssue.as, b.addIssue.held)
            : copy.sheet.refused[b.addIssue.reason]}
        </p>
      )}
      <section className="flex flex-col gap-2">
        <h3 className="text-caption text-text-secondary">{copy.sheet.slipTitle}</h3>
        {b.slip.length === 0 ? (
          <p className="text-label text-text-secondary">{copy.sheet.slipEmpty}</p>
        ) : (
          <ul aria-label={copy.sheet.slipTitle} className="flex flex-wrap gap-2">
            {b.slip.map((n, i) => {
              const issue = b.issues[i] ?? null;
              return (
                <li key={n} className="flex flex-col items-start gap-1">
                  <SlipChip number={n} issue={issue !== null} onRemove={() => b.remove(i)} />
                  {issue && (
                    <span className="w-0 min-w-full text-caption text-danger">
                      {copy.buy.issue[issue]}
                    </span>
                  )}
                </li>
              );
            })}
          </ul>
        )}
      </section>
    </LotteryDialog>
  );
}

export type LotteryBuySheetProps = {
  open: boolean;
  snapshot: LotterySnapshot | null;
  refresh: () => void;
  viewer: Viewer;
  lotteryApi: LotteryApi;
  pointsApi: PointsMemberApi;
  onClose: () => void;
};

/** Mounted only while a draw is on sale, so the Buy hook is never called without one. */
function SellingSheet(p: LotteryBuySheetProps & { snapshot: LotterySnapshot; serverMs: number }) {
  const { state } = p.snapshot;
  const selling = state.selling!;
  const buy = useLotteryBuy({
    lotteryApi: p.lotteryApi,
    pointsApi: p.pointsApi,
    selling,
    phase: drawPhase(selling, p.serverMs, state.settling),
    refresh: p.refresh,
  });
  return (
    <LotteryBuySheetView
      open
      state={state}
      serverMs={p.serverMs}
      gate={buyGate(state, p.viewer)}
      buy={buy}
      onClose={p.onClose}
    />
  );
}

function OpenSheet(p: LotteryBuySheetProps) {
  const serverMs = useServerNow(p.snapshot?.clock ?? null, true);
  const state = p.snapshot?.state ?? null;
  if (p.snapshot && state?.selling && serverMs !== null) {
    return <SellingSheet {...p} snapshot={p.snapshot} serverMs={serverMs} />;
  }
  return (
    <LotteryBuySheetView
      open
      state={state}
      serverMs={serverMs}
      gate={state ? buyGate(state, p.viewer) : null}
      buy={null}
      onClose={p.onClose}
    />
  );
}

/** The Buy sheet container: mounts only while open, so the pick, slip and request id reset on close. */
export function LotteryBuySheet(p: LotteryBuySheetProps) {
  return p.open ? <OpenSheet {...p} /> : null;
}
