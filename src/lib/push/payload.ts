export const PUSH_BODY_MAX = 80;

export type MentionPushInput = {
  orgId: string;
  roomId: string;
  roomName: string;
  messageId: string;
  senderName: string;
  body: string;
  /** The message is an image: the excerpt is "[Image]" (OQ-225). */
  hasImage?: boolean;
};

export type MentionPushPayload = {
  v: 1;
  type: "chat_mention";
  org: string;
  roomId: string;
  roomName: string;
  messageId: string;
  sender: string;
  body: string;
};

/** Whitespace runs collapse to one space; over 80 code points it is cut at a grapheme boundary and ends in `…`. */
export function excerpt(body: string): string {
  const t = body.replace(/\s+/g, " ").trim();
  if ([...t].length <= PUSH_BODY_MAX) return t;
  let out = "";
  let n = 0;
  for (const { segment } of new Intl.Segmenter(undefined, { granularity: "grapheme" }).segment(t)) {
    const len = [...segment].length;
    if (n + len > PUSH_BODY_MAX - 1) break;
    out += segment;
    n += len;
  }
  return `${out}…`;
}

export const IMAGE_EXCERPT = "[Image]";

/** The excerpt of a message: "[Image]" for an image message, else `excerpt(body)`. */
export function messageExcerpt(body: string, hasImage = false): string {
  return hasImage ? IMAGE_EXCERPT : excerpt(body);
}

/** Built once per message; the same for every recipient, so it carries no recipient data. */
export function buildMentionPayload(i: MentionPushInput): MentionPushPayload {
  return {
    v: 1,
    type: "chat_mention",
    org: i.orgId,
    roomId: i.roomId,
    roomName: i.roomName,
    messageId: i.messageId,
    sender: i.senderName,
    body: messageExcerpt(i.body, i.hasImage),
  };
}
