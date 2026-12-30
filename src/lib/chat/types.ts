import type { ChatMention } from "./mentions";
import type { ChatMuteState } from "./mute";
import type { MemberPhotoDto } from "@/lib/members/photo";
import type { CharacterLook } from "@/lib/sprites/character";

/** One chat message as the API sends it; `id` is a decimal string (bigint). `body` is null iff `deleted`. */
export type ChatMessageDto = {
  id: string;
  author: {
    memberId: string;
    displayName: string;
    /** Resolved by the server (derived from the member id when no look is stored). */
    character: CharacterLook;
    /** The author occupies a seat in this room now (D100); false dims the avatar. Missing = treated as true. */
    hasSeat?: boolean;
  } & MemberPhotoDto;
  createdAt: string;
  body: string | null;
  deleted: boolean;
  /** Mentions sorted by `start` with current display names; missing or `[]` = none (always `[]` once unsent). */
  mentions?: ChatMention[];
  /** Pixel size of the message's image; `null` for text and unsent messages. The server always sends it. */
  image?: { width: number; height: number } | null;
};

export type ChatListResponse = {
  roomId: string;
  messages: ChatMessageDto[];
  hasMore: boolean;
  canPost: boolean;
  /** Ids deleted since `deletedAfter`, in deletion order (at most 200); `[]` without `deletedAfter`. */
  deletedIds: string[];
  /** Pass back as `deletedAfter` on the next poll. */
  deletedCursor: string;
  unread: number;
  lastReadId: string | null;
  /** Turnstile site key of the post check (D272); absent when the server uses none. */
  postCheckSiteKey?: string;
  /** Mute votes and mutes (D275); absent on `before` pages. Optional, so either side can be older. */
  mute?: ChatMuteState;
};

export type ChatPostResponse = { message: ChatMessageDto };
export type ChatDeleteResponse = { message: ChatMessageDto };

export type ChatMarkReadResponse = { lastReadId: string | null; unread: number };

/** One suggestion for @ in the composer: an active member of the org, with the photo state and no contact data. */
export type MentionableMember = {
  id: string;
  displayName: string;
  character: CharacterLook;
} & MemberPhotoDto;

export type MentionableResponse = { members: MentionableMember[] };
