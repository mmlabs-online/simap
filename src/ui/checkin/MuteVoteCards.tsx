"use client";

import { useId, useLayoutEffect, useRef, type RefObject } from "react";
import { untilTime, type MuteView } from "@/lib/chat/mute-view";
import { Button } from "../Button";
import { apiErrorMessage } from "../copy/api";
import { chatCopy } from "../copy/chat";
import { presenceCopy } from "../copy/presence";
import type { RoomChatMute } from "./useChatMute";
import { useSecondsLeft } from "./useSecondsLeft";

type ListRef = RefObject<HTMLElement | null>;

/** Focus inside `ref` moves to the message list when the element leaves, as after Unsend. */
function useFocusHandOff(ref: RefObject<HTMLElement | null>, list: ListRef) {
  useLayoutEffect(() => {
    const el = ref.current;
    return () => {
      if (el?.contains(document.activeElement)) list.current?.focus({ preventScroll: true });
    };
  }, [ref, list]);
}

const shownName = (displayName: string) =>
  displayName.trim() === "" ? presenceCopy.unnamed : displayName.trim();

/** One button element in every state, so the focus stays on it. */
function AgreeButton({
  voted,
  busy,
  waiting,
  describedBy,
  list,
  onAgree,
}: {
  voted: boolean;
  busy: boolean;
  /** Another card's agreement or an end of a mute is being sent: one at a time. */
  waiting: boolean;
  /** The card's line, which says whom the button is about. */
  describedBy: string;
  list: ListRef;
  onAgree: () => void;
}) {
  const ref = useRef<HTMLButtonElement>(null);
  useFocusHandOff(ref, list);
  const off = voted || busy || waiting;
  return (
    <button
      ref={ref}
      type="button"
      aria-disabled={off || undefined}
      aria-busy={busy || undefined}
      aria-describedby={describedBy}
      onClick={off ? undefined : onAgree}
      className={`min-h-control shrink-0 rounded-lg border px-4 text-label font-semibold ${
        voted
          ? "cursor-default border-border bg-disabled-bg text-text-secondary"
          : "cursor-pointer border-transparent bg-workspace-action text-on-action"
      } ${busy || (waiting && !voted) ? "opacity-50" : ""}`}
    >
      {voted ? chatCopy.mute.agreed : chatCopy.mute.agree}
    </button>
  );
}

function VoteCard({
  vote,
  mute,
  list,
}: {
  vote: MuteView["votes"][number];
  mute: RoomChatMute;
  list: ListRef;
}) {
  const copy = chatCopy.mute;
  const left = useSecondsLeft(vote.until);
  const lineId = useId();
  const aboutYou = vote.target.memberId === mute.ownId;
  const muted = mute.view.mine !== null;
  const error = mute.agreeError?.voteId === vote.id ? mute.agreeError.code : null;
  return (
    <li className="flex flex-col gap-1 rounded-lg border border-border-strong bg-surface p-2">
      <div className="flex flex-col gap-2 sm:flex-row sm:items-center">
        <div className="min-w-0 flex-1 [overflow-wrap:anywhere]">
          <p id={lineId} className="text-label font-normal">
            {aboutYou ? (
              copy.aboutYou
            ) : (
              <>
                {copy.voteBefore}{" "}
                <bdi className="font-semibold">{shownName(vote.target.displayName)}</bdi>{" "}
                {copy.voteAfter}
              </>
            )}
          </p>
          <p className="flex flex-wrap gap-x-3 text-caption text-text-secondary">
            <span className="font-semibold">{copy.count(vote.count)}</span>
            {left !== null && <span aria-hidden="true">{copy.secondsLeft(left)}</span>}
          </p>
          {muted && !aboutYou && (
            <p className="text-caption text-text-secondary">{copy.cannotAgree}</p>
          )}
        </div>
        {mute.ownId !== null && !aboutYou && !muted && (
          <AgreeButton
            voted={vote.voted}
            busy={mute.agreeingId === vote.id}
            waiting={
              (mute.agreeingId !== null && mute.agreeingId !== vote.id) ||
              (mute.end !== undefined && mute.end.busyId !== null)
            }
            describedBy={lineId}
            list={list}
            onAgree={() => mute.onAgree(vote.id)}
          />
        )}
      </div>
      {error !== null && (
        <p role="alert" className="text-label font-semibold text-danger">
          {apiErrorMessage(error)}
        </p>
      )}
    </li>
  );
}

/** One muted person, with **End mute** for an Admin. */
function MutedRow({
  muted,
  mute,
  list,
}: {
  muted: MuteView["muted"][number];
  mute: RoomChatMute;
  list: ListRef;
}) {
  const copy = chatCopy.mute;
  const ref = useRef<HTMLLIElement>(null);
  useFocusHandOff(ref, list);
  const { end } = mute;
  const own = muted.memberId === mute.ownId;
  const name = shownName(muted.displayName);
  const time = untilTime(muted.endsAt);
  const busy = end?.busyId === muted.memberId;
  const off = end !== undefined && (end.busyId !== null || mute.agreeingId !== null);
  const error = end?.error?.memberId === muted.memberId ? end.error.code : null;
  return (
    <li ref={ref} className="flex flex-col gap-1 px-1">
      <div className="flex flex-wrap items-center justify-end gap-2">
        <p className="min-w-40 flex-1 text-caption text-text-secondary [overflow-wrap:anywhere]">
          {own ? (
            copy.newsSelfMuted(time).replace(/\.$/, "")
          ) : (
            <>
              <bdi className="font-semibold">{name}</bdi> {copy.mutedUntil(time)}
            </>
          )}
        </p>
        {end && (
          <Button
            variant="tonal"
            size="sm"
            aria-label={copy.endLabel(own ? copy.endYou : name)}
            // `aria-disabled`, never `disabled`: the focus stays on the button.
            aria-disabled={off || undefined}
            aria-busy={busy || undefined}
            onClick={off ? undefined : () => end.onEnd(muted.memberId, muted.displayName)}
            className={`shrink-0 ${off ? "opacity-50" : ""}`}
          >
            {copy.end}
          </Button>
        )}
      </div>
      {error !== null && (
        <p role="alert" className="text-label font-semibold text-danger">
          {apiErrorMessage(error)}
        </p>
      )}
    </li>
  );
}

/** An Admin also sees the own mute in the list, to end it; everyone else only other people's. */
const shownMutes = ({ view, ownId, end }: RoomChatMute) =>
  view.muted.filter((m) => end !== undefined || m.memberId !== ownId);

/** At most two cards tall, then it scrolls. */
function CardBox({ mute, list }: { mute: RoomChatMute; list: ListRef }) {
  const ref = useRef<HTMLDivElement>(null);
  useFocusHandOff(ref, list);
  return (
    <div
      ref={ref}
      role="region"
      aria-label={chatCopy.mute.cardsLabel}
      tabIndex={0}
      className="max-h-60 shrink-0 overflow-y-auto overscroll-contain rounded-lg sm:max-h-44"
    >
      <ul className="flex flex-col gap-2">
        {mute.view.votes.map((vote) => (
          <VoteCard key={vote.id} vote={vote} mute={mute} list={list} />
        ))}
        {shownMutes(mute).map((m) => (
          <MutedRow key={m.memberId} muted={m} mute={mute} list={list} />
        ))}
      </ul>
    </div>
  );
}

/** The open votes and mutes of the room (PRE-08), under the messages. Counts only, never who agreed. */
export function MuteVoteCards({ mute, list }: { mute: RoomChatMute; list: ListRef }) {
  const any = mute.view.votes.length > 0 || shownMutes(mute).length > 0;
  return (
    <>
      {any && <CardBox mute={mute} list={list} />}
      <p role="status" data-mute-news="" className="sr-only">
        {mute.announce}
      </p>
    </>
  );
}
