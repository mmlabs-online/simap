"use client";

import { useId, useLayoutEffect, useRef, type RefObject } from "react";
import { untilTime, type MuteView } from "@/lib/chat/mute-view";
import { Button } from "../Button";
import { apiErrorMessage } from "../copy/api";
import { chatCopy } from "../copy/chat";
import { presenceCopy } from "../copy/presence";
import type { MuteSide, RoomChatMute } from "./useChatMute";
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
function ChoiceButton({
  side,
  chosen,
  busy,
  waiting,
  describedBy,
  list,
  onChoose,
}: {
  side: MuteSide;
  /** The viewer is on this side. */
  chosen: boolean;
  busy: boolean;
  /** A vote or an end of a mute is being sent: one at a time. */
  waiting: boolean;
  /** The card's line, which says whom the button is about. */
  describedBy: string;
  list: ListRef;
  onChoose: () => void;
}) {
  const ref = useRef<HTMLButtonElement>(null);
  useFocusHandOff(ref, list);
  const copy = chatCopy.mute;
  const off = chosen || busy || waiting;
  const colors = chosen
    ? "cursor-default border-border bg-disabled-bg text-text-secondary"
    : side === "agree"
      ? "cursor-pointer border-transparent bg-workspace-action text-on-action"
      : "cursor-pointer border-border-strong bg-surface text-text-primary";
  return (
    <button
      ref={ref}
      type="button"
      aria-disabled={off || undefined}
      aria-busy={busy || undefined}
      aria-describedby={describedBy}
      onClick={off ? undefined : onChoose}
      className={`min-h-control whitespace-nowrap rounded-lg border px-4 text-label font-semibold ${colors} ${
        busy || (waiting && !chosen) ? "opacity-50" : ""
      }`}
    >
      {side === "agree"
        ? chosen
          ? copy.agreed
          : copy.agree
        : chosen
          ? copy.declined
          : copy.decline}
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
  const error = mute.voteError?.voteId === vote.id ? mute.voteError.code : null;
  const { voting } = mute;
  const ending = mute.end !== undefined && mute.end.busyId !== null;
  const choice = (side: MuteSide) => {
    const busy = voting?.id === vote.id && voting.side === side;
    return (
      <ChoiceButton
        side={side}
        chosen={side === "agree" ? vote.voted : vote.declined}
        busy={busy}
        waiting={!busy && (voting !== null || ending)}
        describedBy={lineId}
        list={list}
        onChoose={() => mute.onVote(vote.id, side)}
      />
    );
  };
  return (
    <li className="@container flex flex-col gap-1 rounded-lg border border-border-strong bg-surface p-2">
      {/* By the card's width, not the window's: the chat column of the check-in page is narrow on a desktop too. */}
      <div className="flex flex-col gap-2 @md:flex-row @md:items-center">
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
            <span className="font-semibold">{copy.declineCount(vote.declines)}</span>
            {left !== null && <span aria-hidden="true">{copy.secondsLeft(left)}</span>}
          </p>
          {muted && !aboutYou && (
            <p className="text-caption text-text-secondary">{copy.cannotVote}</p>
          )}
        </div>
        {mute.ownId !== null && !aboutYou && !muted && (
          // Two equal columns; after the choice the one button left takes the row.
          <div className="grid shrink-0 auto-cols-fr grid-flow-col gap-2">
            {!vote.declined && choice("agree")}
            {!vote.voted && choice("decline")}
          </div>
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

/** A vote that declines ended, in place of its card until it leaves. */
function DeclinedLine({
  vote,
  mute,
}: {
  vote: MuteView["declinedVotes"][number];
  mute: RoomChatMute;
}) {
  const copy = chatCopy.mute;
  return (
    <li className="px-1 text-caption text-text-secondary [overflow-wrap:anywhere]">
      {vote.target.memberId === mute.ownId ? (
        copy.declinedAboutYou
      ) : (
        <>
          {copy.declinedBefore}{" "}
          <bdi className="font-semibold">{shownName(vote.target.displayName)}</bdi>{" "}
          {copy.declinedAfter}
        </>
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
  const off = end !== undefined && (end.busyId !== null || mute.voting !== null);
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
      className="max-h-60 shrink-0 overflow-y-auto overscroll-contain rounded-lg"
    >
      <ul className="flex flex-col gap-2">
        {mute.view.votes.map((vote) => (
          <VoteCard key={vote.id} vote={vote} mute={mute} list={list} />
        ))}
        {mute.view.declinedVotes.map((vote) => (
          <DeclinedLine key={vote.id} vote={vote} mute={mute} />
        ))}
        {shownMutes(mute).map((m) => (
          <MutedRow key={m.memberId} muted={m} mute={mute} list={list} />
        ))}
      </ul>
    </div>
  );
}

/** The open votes and mutes of the room (PRE-08), under the messages. Counts only, never who agreed or declined. */
export function MuteVoteCards({ mute, list }: { mute: RoomChatMute; list: ListRef }) {
  const { votes, declinedVotes } = mute.view;
  const any = votes.length > 0 || declinedVotes.length > 0 || shownMutes(mute).length > 0;
  return (
    <>
      {any && <CardBox mute={mute} list={list} />}
      <p role="status" data-mute-news="" className="sr-only">
        {mute.announce}
      </p>
    </>
  );
}
