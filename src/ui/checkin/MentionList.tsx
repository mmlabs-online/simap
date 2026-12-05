import { characterOfWire } from "@/lib/character-look/resolve";
import type { MentionableMember } from "@/lib/chat/types";
import type { Atlas } from "../roomlayout/loadAtlas";
import { chatCopy } from "../copy/chat";
import { ChatAvatar } from "./ChatAvatar";

export const mentionOptionId = (listId: string, i: number) => `${listId}-opt-${i}`;

const HINT = "px-3 py-2 text-label text-text-secondary";

/**
 * The @ suggestion popup above the composer row. Options are divs, not buttons: focus stays in the textarea
 * (pointerdown is cancelled) and the pick happens on click, so scrolling the list by touch does not pick.
 */
export function MentionList({
  id,
  rows,
  active,
  loading,
  empty,
  limit,
  onPick,
  photoUrl,
  atlas,
}: {
  id: string;
  rows: MentionableMember[];
  active: number;
  loading: boolean;
  empty: boolean;
  limit: boolean;
  onPick: (m: MentionableMember) => void;
  photoUrl?: (memberId: string) => string | null;
  atlas: Atlas | null;
}) {
  return (
    <div className="absolute inset-x-0 bottom-full z-10 mb-1 max-h-44 overflow-y-auto rounded-lg border border-border bg-surface shadow-card">
      {rows.length > 0 && (
        <div
          id={id}
          role="listbox"
          aria-label={chatCopy.mentionListLabel}
          onPointerDown={(e) => e.preventDefault()}
        >
          {rows.map((m, i) => (
            <div
              key={m.id}
              id={mentionOptionId(id, i)}
              role="option"
              aria-selected={i === active}
              className={`flex min-h-11 cursor-pointer items-center gap-2 border-l-4 px-3 ${i === active ? "border-pixel-primary bg-tile" : "border-transparent"}`}
              onClick={() => onPick(m)}
            >
              <ChatAvatar
                photoUrl={photoUrl?.(m.id) ?? null}
                atlas={atlas}
                character={characterOfWire(m.character, m.id)}
              />
              <span className="min-w-0 flex-1 truncate text-base text-text-primary">
                {m.displayName}
              </span>
            </div>
          ))}
        </div>
      )}
      {loading && <p className={HINT}>{chatCopy.mentionLoading}</p>}
      {empty && <p className={HINT}>{chatCopy.mentionEmpty}</p>}
      {limit && <p className={HINT}>{chatCopy.mentionLimit}</p>}
    </div>
  );
}
