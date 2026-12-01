import type { PixelLook } from "@/lib/sprites/pixel-look";

/** One chat message as the API sends it; `id` is a decimal string (bigint). `body` is null iff `deleted`. */
export type ChatMessageDto = {
  id: string;
  author: { memberId: string; displayName: string; pixelLook: PixelLook | null };
  createdAt: string;
  body: string | null;
  deleted: boolean;
};

export type ChatListResponse = {
  roomId: string;
  messages: ChatMessageDto[];
  hasMore: boolean;
  canPost: boolean;
};

export type ChatPostResponse = { message: ChatMessageDto };
