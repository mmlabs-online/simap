import type { ChatMessageDto } from "./types";

/** Marks the first message of each same-author run. Call it per day group so a day separator starts a new run. */
export function markRuns(
  messages: readonly ChatMessageDto[],
): { message: ChatMessageDto; first: boolean }[] {
  return messages.map((message, i) => ({
    message,
    first: i === 0 || messages[i - 1].author.memberId !== message.author.memberId,
  }));
}
