import type { ChatMessageDto } from "./types";
import { compareIds } from "./ids";

/**
 * Merges a page into the loaded messages: dedup by id, ascending by id, and a message that is deleted stays deleted
 * (an older copy never brings the body back). `deletedIds` for messages that are not loaded are ignored.
 */
export function mergeMessages(
  existing: readonly ChatMessageDto[],
  incoming: readonly ChatMessageDto[],
  deletedIds: readonly string[] = [],
): ChatMessageDto[] {
  const byId = new Map<string, ChatMessageDto>();
  for (const m of existing) byId.set(m.id, m);
  for (const m of incoming) {
    const have = byId.get(m.id);
    byId.set(m.id, have?.deleted ? have : m);
  }
  for (const id of deletedIds) {
    const m = byId.get(id);
    if (m && !m.deleted) byId.set(id, { ...m, body: null, deleted: true, mentions: [] });
  }
  return [...byId.values()].sort((a, b) => compareIds(a.id, b.id));
}
