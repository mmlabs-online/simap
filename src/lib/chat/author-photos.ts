import type { MemberPhotoDto } from "@/lib/members/photo";
import type { ChatMessageDto } from "./types";

type PhotoRef = { id: string } & MemberPhotoDto;

/** The distinct authors' photo refs (higher version wins), with a value key that is stable across polls. */
export function chatPhotoRefs(
  messages: readonly ChatMessageDto[],
  extra: readonly PhotoRef[] = [],
): { refs: PhotoRef[]; key: string; byId: Map<string, PhotoRef> } {
  const byId = new Map<string, PhotoRef>();
  const add = (r: PhotoRef) => {
    const cur = byId.get(r.id);
    if (!cur || r.photoVersion > cur.photoVersion) byId.set(r.id, r);
  };
  for (const m of messages) {
    add({
      id: m.author.memberId,
      hasPhoto: m.author.hasPhoto,
      photoVersion: m.author.photoVersion,
    });
  }
  extra.forEach(add);
  const refs = [...byId.values()];
  const key = refs
    .map((r) => `${r.id}:${r.hasPhoto}:${r.photoVersion}`)
    .sort()
    .join("|");
  return { refs, key, byId };
}
