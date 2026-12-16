"use client";

import { useId } from "react";
import { lotteryCopy } from "../copy/lottery";
import type { LotteryBuy } from "./useLotteryBuy";
import { Button, IconButton } from "../Button";

const copy = lotteryCopy.buy;

/** The reason the Buy button is disabled, as visible text. */
export function blockText(block: LotteryBuy["block"], remaining: number): string | null {
  if (block === null) return null;
  return block === "cap" ? copy.block.cap(remaining) : copy.block[block];
}

/** The Buy area (GAM-05 *Buy*): number fields, Random, the total and balance, and the Buy button. Pure view. */
export function LotteryBuyForm({ buy }: { buy: LotteryBuy }) {
  const reasonId = useId();
  const filled = buy.rows.filter((r) => r !== "").length;
  const reason = blockText(buy.block, buy.remaining);
  // An empty form needs no reason line; the placeholder state is obvious.
  const showReason = reason !== null && buy.block !== "empty";
  const disabled = buy.block !== null || buy.busy;
  return (
    <section aria-label={copy.title} className="flex flex-col gap-3">
      <h3 className="text-caption text-text-secondary">{copy.title}</h3>
      <ul className="flex flex-col gap-2">
        {buy.rows.map((value, i) => {
          const issue = buy.issues[i] ?? null;
          const inputId = `${reasonId}-n${i}`;
          return (
            <li key={i} className="flex flex-col gap-1">
              <label htmlFor={inputId} className="text-caption text-text-secondary">
                {copy.numberLabel(i + 1)}
              </label>
              <div className="grid grid-cols-[1fr_auto] items-center gap-2">
                <input
                  id={inputId}
                  type="text"
                  inputMode="numeric"
                  pattern="[0-9]{3}"
                  maxLength={3}
                  autoComplete="off"
                  value={value}
                  aria-invalid={issue !== null}
                  aria-describedby={issue ? `${inputId}-issue` : undefined}
                  onChange={(e) => buy.setRow(i, e.target.value)}
                  className="min-h-11 rounded-lg border border-border bg-surface px-3 text-body tabular-nums"
                />
                {buy.rows.length > 1 ? (
                  <IconButton
                    icon="close"
                    label={copy.remove(i + 1)}
                    onClick={() => buy.removeRow(i)}
                  />
                ) : (
                  <span aria-hidden="true" />
                )}
              </div>
              {issue && (
                <p id={`${inputId}-issue`} className="text-caption text-danger">
                  {copy.issue[issue]}
                </p>
              )}
            </li>
          );
        })}
      </ul>
      <div className="flex flex-wrap gap-2">
        <Button variant="tonal" onClick={buy.addRow}>
          {copy.add}
        </Button>
        <Button variant="tonal" onClick={buy.random}>
          {copy.random}
        </Button>
      </div>
      <p className="text-label text-text-primary">{copy.total(filled, filled * buy.price)}</p>
      {buy.balance !== null && (
        <p className="text-caption text-text-secondary">{copy.balance(buy.balance)}</p>
      )}
      <Button
        variant="pixel"
        aria-disabled={disabled}
        aria-describedby={showReason ? reasonId : undefined}
        onClick={() => {
          if (!disabled) buy.submit();
        }}
        className={disabled ? "opacity-50" : ""}
      >
        {buy.busy ? copy.buying : copy.submit}
      </Button>
      {showReason && (
        <p id={reasonId} className="text-caption text-text-secondary">
          {reason}
        </p>
      )}
      {buy.message &&
        (buy.message.kind === "error" ? (
          <p role="alert" className="text-label text-danger">
            {buy.message.text}
          </p>
        ) : (
          <p role="status" className="text-label text-text-primary">
            {buy.message.text}
          </p>
        ))}
    </section>
  );
}
