"use client";

import { useId, useState } from "react";
import { evaluateHand } from "@/lib/xidach/rules";
import {
  bindChoice,
  listOpen,
  type ListChoice,
  type SceneHand,
  type ScenePlayer,
} from "@/lib/xidach/scene";
import { Button } from "../Button";
import { cardName, handText, xidachMapCopy, xidachPlayCopy } from "../copy/xidach";
import { useXidachScene } from "../roomlayout/useXidachScene";
import { useIsDesktop } from "../useIsDesktop";
import { PlayingCard } from "../xidach/PlayingCard";
import type { RoomXidachSnapshot } from "../xidach/useRoomXidach";

const copy = xidachMapCopy.list;
/** Card width in the list, CSS px: five fit side by side. */
const CARD_W = 30;

function Row({ who, hand }: { who: string; hand: SceneHand | ScenePlayer }) {
  const value = hand.cards ? evaluateHand(hand.cards) : null;
  const result = "result" in hand ? hand.result : undefined;
  return (
    <li className="flex flex-col gap-1 border-t border-divider py-2 first:border-t-0">
      <p className="flex min-w-0 justify-between gap-2 text-label text-text-primary">
        <span className="min-w-0 truncate">
          {who} · <span className="font-semibold">{hand.name}</span>
        </span>
        <span className="shrink-0">
          {value ? (
            <>
              <span lang={value.kind === "points" ? undefined : "vi"}>{handText(value)}</span>
              {result && <span className="font-semibold"> · {xidachPlayCopy.results[result]}</span>}
            </>
          ) : (
            // Nothing before the deal.
            hand.cardCount > 0 && xidachPlayCopy.cardCount(hand.cardCount)
          )}
        </span>
      </p>
      {hand.cards && (
        <span className="flex gap-1">
          {hand.cards.map((card) => (
            <PlayingCard key={card} card={card} width={CARD_W} label={cardName(card)} />
          ))}
        </span>
      )}
    </li>
  );
}

/**
 * The list beside the map (GAM-16 *On the map*): who is at the table and, at the reveal, every hand, readable at any
 * zoom. No bet, bank or amount for anyone. It ends with the reveal. Remount it (`key`) for another room.
 */
export function XidachTableList({
  snapshot,
  roomId,
}: {
  snapshot: RoomXidachSnapshot | null;
  /** The shown room. */
  roomId: string;
}) {
  const read = snapshot?.roomId === roomId ? snapshot : null;
  const scene = useXidachScene(read);
  const desktop = useIsDesktop() === true;
  const [choice, setChoice] = useState<ListChoice | null>(null);
  const panel = useId();
  const bound = bindChoice(choice, scene?.roundId ?? null);
  // Set while rendering, so the choice is never shown against the wrong round.
  if (bound !== choice) setChoice(bound);
  if (!read || !(read.state.enabled || scene)) return null;
  const roundId = scene?.roundId ?? null;
  const open = listOpen(bound, {
    roundId,
    phase: scene?.phase ?? null,
    you: scene?.you ?? null,
    desktop,
  });
  return (
    <div
      data-map-xidach-list=""
      // The lights-off terminal covers the map (`data-covered` on the slot).
      className="flex max-w-full flex-col items-end gap-1 [[data-covered]_&]:hidden"
    >
      <Button
        type="button"
        variant="tonal"
        size="sm"
        aria-expanded={open}
        aria-controls={panel}
        onClick={() => setChoice({ roundId, open: !open })}
      >
        {copy.button}
      </Button>
      <div
        id={panel}
        hidden={!open}
        className="max-h-[60vh] w-65 max-w-full overflow-auto rounded-md border border-divider bg-surface px-2 py-1 shadow-pixel"
      >
        {!scene ? (
          <p className="text-label text-text-secondary">{copy.none}</p>
        ) : (
          <ul aria-label={copy.button}>
            <Row who={copy.banker} hand={scene.banker} />
            {scene.players.map((p) => (
              <Row key={p.seat} who={String(p.seat)} hand={p} />
            ))}
          </ul>
        )}
      </div>
    </div>
  );
}
