"use client";

import type { SeatBubble } from "@/lib/chat/bubbles";
import { useLayoutEffect } from "react";
import {
  applyFollow,
  type ChairSlot,
  type FollowAvoid,
  type FollowEls,
  type FollowPoint,
} from "@/lib/sprites/follow";
import type { Emote } from "@/lib/realtime/emotes";
import { EMOTE_BOX } from "@/lib/sprites/emote-layout";
import { PRESENCE_DOT } from "@/lib/sprites/overlay";
import { PILL_COMPACT_W, pillWidth, TAG_H, tagWidth } from "@/lib/sprites/tag-layout";
import type { PresenceStatus } from "@/lib/presence/status";
import { presenceCopy } from "../copy/presence";
import { StatusPill } from "../presence/StatusPill";
import { Confetti } from "./Confetti";
import { EmoteBadge } from "./EmoteBadge";
import { BUBBLE_H, CloudBody, CloudTail, bubbleWidth } from "./SeatOverlay";

/** What the per-frame callback writes into: the elements by seat id, and the last known positions. */
export type FollowStore = {
  els: Map<string, FollowEls>;
  points: FollowPoint[];
  avoid?: FollowAvoid;
};

export const newFollowStore = (): FollowStore => ({ els: new Map(), points: [] });

/**
 * The name tag and chat bubble of members whose character is off its seat (PRE-06, PRE-09). Display-only like the
 * always-visible tag: the seat button stays the keyboard and click target. React renders the markup once; the
 * positions are written to the elements by `applyFollow` (no state per frame), and re-applied after each render so a
 * newly mounted element gets the last known position. A sitter on a xì dách chair (`chair`) has their name drawn by
 * `XidachNames`: here only a hidden element registers their pill, bubble and emote.
 */
export function FollowTags({
  seats,
  store,
  area,
}: {
  seats: readonly {
    id: string;
    name: string;
    bubble?: SeatBubble;
    status?: PresenceStatus;
    emote?: { emote: Emote; seq: number };
    confetti?: { drawId: string };
    chair?: ChairSlot;
  }[];
  store: FollowStore;
  area: { w: number; h: number };
}) {
  useLayoutEffect(() => {
    applyFollow(store.els, store.points, area, store.avoid);
  });

  return (
    <>
      {seats.map((s) => {
        const width = s.bubble ? bubbleWidth(s.bubble.text, s.bubble.image) : 0;
        const tagW = tagWidth(s.name).width;
        const compact = s.chair?.pill?.w === PILL_COMPACT_W;
        const pillW = !s.status
          ? 0
          : compact
            ? PILL_COMPACT_W
            : pillWidth(presenceCopy.status.pill[s.status]);
        const register = (el: HTMLSpanElement | null) => {
          if (el)
            store.els.set(s.id, {
              tag: el,
              bubble: null,
              bubbleW: width,
              bubbleH: BUBBLE_H,
              tagW,
              pill: null,
              pillW,
              emote: null,
              confetti: null,
              ...(s.chair ? { chair: s.chair } : {}),
            });
          else store.els.delete(s.id);
        };
        return (
          <span key={s.id} className="contents">
            {s.chair ? (
              <span key="chair" hidden ref={register} />
            ) : (
              <span
                key="tag"
                aria-hidden="true"
                data-follow-tag={s.id}
                ref={register}
                className="pointer-events-none absolute top-0 left-0 z-10 flex invisible -translate-x-1/2 -translate-y-full items-center gap-1 rounded-full bg-text-primary px-3 py-1 text-caption font-semibold whitespace-nowrap text-surface"
                style={{ height: TAG_H }}
              >
                <span
                  data-marker="dot"
                  className="size-2 shrink-0 rounded-full ring-1 ring-surface"
                  style={{ backgroundColor: PRESENCE_DOT.present }}
                />
                <span>{s.name}</span>
              </span>
            )}
            {s.status && (!s.chair || s.chair.pill) ? (
              <StatusPill
                status={s.status}
                width={pillW}
                compact={compact}
                data-follow-pill={s.id}
                ref={(el) => {
                  const e = store.els.get(s.id);
                  if (e) e.pill = el;
                }}
                className="invisible top-0 left-0 -translate-x-1/2 -translate-y-full"
              />
            ) : null}
            {s.bubble ? (
              <span
                aria-hidden="true"
                data-follow-bubble={s.id}
                ref={(el) => {
                  const e = store.els.get(s.id);
                  if (e) e.bubble = el;
                }}
                className="pointer-events-none absolute top-0 left-0 z-20 flex invisible -translate-y-full flex-col"
                style={{ width }}
              >
                <CloudBody text={s.bubble.text} image={s.bubble.image} />
                <CloudTail x={Math.max(16, Math.min(width / 2 - 3, width - 22))} below />
              </span>
            ) : null}
            {s.emote ? (
              <span
                data-follow-emote={s.id}
                ref={(el) => {
                  const e = store.els.get(s.id);
                  if (e) e.emote = el;
                }}
                className="pointer-events-none absolute top-0 left-0 z-[5] invisible"
                style={{ width: EMOTE_BOX, height: EMOTE_BOX }}
              >
                <EmoteBadge
                  key={s.emote.seq}
                  emote={s.emote.emote}
                  name={s.name}
                  style={{ left: 0, top: 0 }}
                />
              </span>
            ) : null}
            {s.confetti ? (
              <span
                data-follow-confetti={s.id}
                ref={(el) => {
                  const e = store.els.get(s.id);
                  if (e) e.confetti = el;
                }}
                className="pointer-events-none absolute top-0 left-0 z-[5] invisible"
              >
                <Confetti key={s.confetti.drawId} seed={`${s.confetti.drawId}:${s.id}`} />
              </span>
            ) : null}
          </span>
        );
      })}
    </>
  );
}
