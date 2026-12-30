import { Fragment, useState, type ReactNode } from "react";
import { groupByDay, type DayLabel } from "@/lib/chat/days";
import { mentionSegments, mentionsMember } from "@/lib/chat/mentions";
import { muteButtonState } from "@/lib/chat/mute-view";
import { markRuns } from "@/lib/chat/runs";
import { toggleReveal, type DeleteState } from "@/lib/chat/delete";
import type { ChatMessageDto } from "@/lib/chat/types";
import { checkinTime } from "@/lib/presence/whos-here";
import { characterOfWire } from "@/lib/character-look/resolve";
import type { Atlas } from "../roomlayout/loadAtlas";
import { Button } from "../Button";
import { chatCopy } from "../copy/chat";
import { presenceCopy } from "../copy/presence";
import { GiftButton, type GiftControl } from "../gifts/GiftButton";
import { ThanksButton, type ThanksControl } from "../kudos/ThanksButton";
import { MessageActions } from "./MessageActions";
import { ChatAvatar } from "./ChatAvatar";
import { ImageMessage } from "./ImageMessage";
import { MuteVoteButton } from "./MuteVoteButton";
import { MuteVoteCards } from "./MuteVoteCards";
import { MuteVoteDialog } from "./MuteVoteDialog";
import type { ChatImages } from "./useChatImages";
import type { RoomChatMute } from "./useChatMute";
import type { ChatScroll } from "./useChatScroll";

function dayText(day: DayLabel): string {
  if (day.kind === "today") return chatCopy.today;
  if (day.kind === "yesterday") return chatCopy.yesterday;
  return day.text;
}

/** The body is a plain text child (no markdown, no links, PRE-08) in a height-capped box, so a Zalgo message stays in its bubble. */
const BODY_CLASS =
  "max-h-[20lh] overflow-x-hidden overflow-y-auto whitespace-pre-wrap [overflow-wrap:anywhere] [contain:paint] text-label font-normal leading-5 text-text-primary";

/** Mention tokens (D106): tinted for others, filled for the viewer, so the viewer's is not marked by colour alone. */
const MENTION_CLASS = "rounded px-1 font-semibold text-info bg-info-tint";
const MENTION_VIEWER_CLASS = "rounded px-1 font-semibold bg-info text-surface";

/** Plain text nodes with each mention as a highlighted `@name` span (no markup from the body, no links). */
function MessageBody({ message, viewerId }: { message: ChatMessageDto; viewerId: string | null }) {
  return (
    <>
      {mentionSegments(message.body ?? "", message.mentions).map((seg, i) =>
        seg.kind === "text" ? (
          seg.text
        ) : (
          <span
            key={i}
            data-mention=""
            className={seg.memberId === viewerId ? MENTION_VIEWER_CLASS : MENTION_CLASS}
          >
            @
            <bdi>
              {seg.displayName.trim() === "" ? presenceCopy.unnamed : seg.displayName.trim()}
            </bdi>
          </span>
        ),
      )}
    </>
  );
}

/** Delete support of the rows; absent = no Unsend anywhere. */
export type RoomChatActions = {
  canDelete: (m: ChatMessageDto) => boolean;
  state: DeleteState;
  onAsk: (id: string) => void;
  onCancel: () => void;
  onConfirm: (id: string) => void;
};

function MessageRow({
  message,
  own,
  viewerId,
  first,
  atlas,
  photoUrl,
  actions,
  thank,
  gift,
  mute,
  revealed,
  onReveal,
  images,
  lobby,
}: {
  images?: ChatImages;
  lobby: boolean;
  message: ChatMessageDto;
  own: boolean;
  viewerId: string | null;
  first: boolean;
  atlas: Atlas | null;
  photoUrl?: (author: ChatMessageDto["author"]) => string | null;
  actions?: RoomChatActions;
  thank?: ThanksControl;
  gift?: GiftControl;
  mute?: RoomChatMute;
  revealed: boolean;
  onReveal: (id: string) => void;
}) {
  const { author } = message;
  const name = own
    ? chatCopy.you
    : author.displayName.trim() === ""
      ? presenceCopy.unnamed
      : author.displayName;
  const forViewer = mentionsMember(message, viewerId);
  const muting = mute ? muteButtonState(mute.view, author.memberId, mute.ownId) : "hidden";
  const deletable = actions?.canDelete(message) === true;
  const confirming =
    actions !== undefined && actions.state.kind !== "idle" && actions.state.id === message.id;
  return (
    <li
      className={`group/msg flex items-start gap-2 ${own ? "flex-row-reverse" : ""} ${first ? "mt-3" : "mt-1"}`}
      data-revealed={revealed ? "" : undefined}
    >
      {first ? (
        <div className="flex w-11 shrink-0 flex-col items-center gap-1">
          {author.hasSeat === false && !lobby ? (
            // Authors without a seat in this room post too; their avatar is dimmed, with a text cue (D100).
            // A lobby has no seats, so nobody is dimmed there.
            <span data-slot="no-seat" title={chatCopy.noSeatHere} className="flex-none opacity-50">
              <ChatAvatar
                photoUrl={photoUrl?.(author) ?? null}
                atlas={atlas}
                character={characterOfWire(author.character, author.memberId)}
              />
              <span className="sr-only">{chatCopy.noSeatHere}</span>
            </span>
          ) : (
            <ChatAvatar
              photoUrl={photoUrl?.(author) ?? null}
              atlas={atlas}
              character={characterOfWire(author.character, author.memberId)}
            />
          )}
          <time
            dateTime={message.createdAt}
            className="whitespace-nowrap text-center text-caption text-text-secondary"
          >
            {checkinTime(message.createdAt)}
          </time>
        </div>
      ) : (
        <span aria-hidden className="w-11 shrink-0" />
      )}
      <div
        className={`flex min-w-0 max-w-[85%] flex-col gap-1 ${own ? "items-end" : "items-start"}`}
      >
        {first ? (
          <p className="flex max-w-full items-center gap-1 text-caption text-text-secondary">
            <bdi className="truncate font-semibold text-text-primary">{name}</bdi>
            {!own && thank?.can(author.memberId) && (
              <ThanksButton
                variant="inline"
                name={name}
                onClick={() => thank.open({ id: author.memberId, displayName: name })}
              />
            )}
            {!own && gift?.can(author.memberId) && (
              <GiftButton
                variant="inline"
                name={name}
                onClick={() => gift.open({ id: author.memberId, displayName: name })}
              />
            )}
            {!own && muting !== "hidden" && (
              <MuteVoteButton
                state={muting}
                name={name}
                onClick={() =>
                  mute!.onAsk({ messageId: message.id, memberId: author.memberId, name })
                }
              />
            )}
          </p>
        ) : (
          <span className="sr-only">
            {name}, {checkinTime(message.createdAt)}
          </span>
        )}
        <div
          className={`flex max-w-full items-center gap-1 ${
            // The Unsend button stays beside the bubble; only the inline confirm wraps to its own line.
            confirming ? "flex-wrap" : "flex-nowrap"
          } ${own ? "flex-row-reverse" : ""}`}
        >
          <div
            data-mentions-viewer={forViewer ? "" : undefined}
            className={`min-w-0 max-w-full rounded-lg border ${message.image && !message.deleted ? "p-1" : "px-3 py-2"} ${
              message.deleted ? "border-dashed " : ""
            }${
              forViewer
                ? `border-info ${own ? "bg-tile" : "bg-surface"}`
                : own
                  ? "border-border-strong bg-tile"
                  : "border-border bg-surface"
            }`}
            onClick={deletable ? () => onReveal(message.id) : undefined}
          >
            {message.deleted ? (
              <p className="text-label italic text-text-secondary">{chatCopy.deleted}</p>
            ) : message.image ? (
              <ImageMessage
                messageId={message.id}
                width={message.image.width}
                height={message.image.height}
                label={chatCopy.imageLabel(name, checkinTime(message.createdAt))}
                images={images}
              />
            ) : (
              <p className={BODY_CLASS}>
                {forViewer && <span className="sr-only">{chatCopy.mentionsYou}</span>}
                <MessageBody message={message} viewerId={viewerId} />
              </p>
            )}
          </div>
          {actions !== undefined && deletable && (
            // The visible group time is the first message's; the label time is this message's own.
            <MessageActions
              own={own}
              id={message.id}
              name={name}
              time={checkinTime(message.createdAt)}
              state={actions.state}
              onAsk={actions.onAsk}
              onCancel={actions.onCancel}
              onConfirm={actions.onConfirm}
            />
          )}
        </div>
      </div>
    </li>
  );
}

/** The Chat tab body: the room's messages, oldest first. Pure: data, scroll state and handlers come from props. */
export function RoomChat({
  status,
  messages,
  hasMore,
  loadingOlder,
  olderError,
  stale,
  ownMemberId,
  atlas,
  now,
  scroll,
  announce,
  composer,
  hint,
  actions,
  thank,
  gift,
  mute,
  photoUrl,
  images,
  onRetry,
  onLoadOlder,
  lobby = false,
}: {
  status: "loading" | "ready" | "error";
  messages: readonly ChatMessageDto[];
  hasMore: boolean;
  loadingOlder: boolean;
  olderError: string | null;
  stale: boolean;
  /** The viewer's member id; null for a super-admin or while unknown (no row is "own"). */
  ownMemberId: string | null;
  atlas: Atlas | null;
  now: Date;
  scroll: ChatScroll;
  /** Text for the polite status region ("2 new messages"); null = silent. */
  announce: string | null;
  /** The composer, rendered under the list and outside its scroll region. */
  composer?: ReactNode;
  /** A one-time tip shown in the ready state, between the list and the composer. */
  hint?: ReactNode;
  actions?: RoomChatActions;
  /** Thanks (PTS-07): a Thank button after another author's name. */
  thank?: ThanksControl;
  /** Gift cookies (PTS-16): a Gift button after the Thank button. */
  gift?: GiftControl;
  /** Vote to mute (PRE-08): the button, the cards and the confirm. Absent = none of them. */
  mute?: RoomChatMute;
  /** The author's photo URL, or null; absent = the pixel head everywhere. */
  photoUrl?: (author: ChatMessageDto["author"]) => string | null;
  /** Blob URLs of image messages; absent = placeholders only. */
  images?: ChatImages;
  onRetry: () => void;
  onLoadOlder: () => void;
  /** The room is a lobby (no seats): avatars are never dimmed for "no seat here". */
  lobby?: boolean;
}) {
  const [revealedId, setRevealedId] = useState<string | null>(null);
  if (status === "loading") {
    return (
      <p aria-busy="true" role="status" className="text-label font-normal text-text-secondary">
        {chatCopy.loading}
      </p>
    );
  }
  if (status === "error") {
    return (
      <div className="flex flex-col items-start gap-3">
        <p role="alert" className="text-label font-semibold text-danger">
          {chatCopy.error}
        </p>
        <Button variant="tonal" size="sm" onClick={onRetry}>
          {chatCopy.retry}
        </Button>
      </div>
    );
  }
  const groups = groupByDay(messages, now);
  return (
    <div className="flex min-h-0 flex-1 flex-col gap-2">
      {stale && (
        <p role="status" className="text-label font-semibold text-text-secondary">
          {chatCopy.stale}
        </p>
      )}
      <div
        ref={scroll.ref}
        onScroll={scroll.onScroll}
        role="region"
        aria-label={chatCopy.messagesLabel}
        tabIndex={0}
        className="relative min-h-48 max-h-[60dvh] overflow-x-hidden overflow-y-auto overscroll-contain rounded-lg lg:max-h-none lg:flex-1"
      >
        <div className="flex flex-col items-start gap-2 pb-1">
          {hasMore && (
            <div className="flex flex-col items-start gap-1 self-center">
              <Button variant="tonal" size="sm" onClick={onLoadOlder} disabled={loadingOlder}>
                {loadingOlder ? chatCopy.loadingOlder : chatCopy.loadOlder}
              </Button>
              {olderError && (
                <p role="alert" className="text-caption text-danger">
                  {chatCopy.olderError}
                </p>
              )}
            </div>
          )}
          {!hasMore && messages.length > 0 && (
            <p className="self-center text-caption text-text-secondary">{chatCopy.endOfHistory}</p>
          )}
          {messages.length === 0 && (
            <p className="text-label font-normal text-text-secondary">{chatCopy.empty}</p>
          )}
        </div>
        <ol aria-label={chatCopy.messagesLabel} className="flex flex-col px-1">
          {groups.map((g) => (
            <Fragment key={g.dayKey}>
              <li
                role="presentation"
                className="mt-3 self-center text-caption font-semibold text-text-secondary first:mt-0"
              >
                {dayText(g.day)}
              </li>
              {markRuns(g.messages).map(({ message: m, first }) => (
                <MessageRow
                  key={m.id}
                  message={m}
                  own={ownMemberId !== null && m.author.memberId === ownMemberId}
                  viewerId={ownMemberId}
                  first={first}
                  atlas={atlas}
                  photoUrl={photoUrl}
                  actions={actions}
                  thank={thank}
                  gift={gift}
                  mute={mute}
                  images={images}
                  lobby={lobby}
                  revealed={revealedId === m.id}
                  onReveal={(id) => setRevealedId((cur) => toggleReveal(cur, id))}
                />
              ))}
            </Fragment>
          ))}
        </ol>
      </div>
      {scroll.newBelow && (
        <Button variant="tonal" size="sm" onClick={scroll.jumpToNew} className="self-center">
          {chatCopy.newMessages}
        </Button>
      )}
      <p role="status" className="sr-only">
        {announce}
      </p>
      {mute && <MuteVoteCards mute={mute} list={scroll.ref} />}
      {hint}
      {composer}
      {mute?.dialog && (
        <MuteVoteDialog dialog={mute.dialog} onClose={mute.onClose} onStart={mute.onStart} />
      )}
    </div>
  );
}
