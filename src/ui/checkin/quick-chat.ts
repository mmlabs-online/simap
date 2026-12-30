import type { ComposerMode } from "@/lib/chat/composer";
import type { PostTokenSource } from "@/lib/chat/post-token";
import type { QuickChat } from "../xidach/quick-lines";
import type { SidePanelTab } from "./CheckinSidePanel";

/**
 * The quick lines' use of the shown room's chat (GAM-16); null when the member may not post. A post needs a member row
 * and the site key is the server's, so both also hold for the round's room.
 */
export function quickChat({
  composer,
  post,
  tab,
  setTab,
}: {
  composer: {
    mode: ComposerMode;
    sending: boolean;
    check: { siteKey: string | null; source: PostTokenSource; open: boolean };
  };
  post: (
    roomId: string,
    body: string,
    mentions: [],
    token: string | null,
  ) => ReturnType<QuickChat["post"]>;
  tab: SidePanelTab;
  setTab: (tab: SidePanelTab) => void;
}): QuickChat | null {
  if (composer.mode !== "compose") return null;
  const { siteKey, source, open } = composer.check;
  // The widget sits under the message field: it never runs, and the line is never sent, from a hidden tab.
  const show = () => setTab("chat");
  return {
    post: (roomId, body, token) => {
      if (!siteKey) show();
      return post(roomId, body, [], token);
    },
    takeToken: siteKey
      ? () => {
          show();
          return source.take();
        }
      : null,
    warm: siteKey && tab === "chat" ? () => source.warm() : null,
    challenge: open,
    busy: composer.sending,
  };
}

/**
 * Sends to `roomId`; `apply` runs only if that room is still the shown one when the answer comes. `muted` runs when the
 * post is refused for a mute, whatever the room: a mute covers them all.
 */
export async function postToRoom<R extends { ok: boolean; code?: string }>(
  roomId: string,
  send: () => Promise<R>,
  shownRoomId: () => string | null,
  apply: (answer: Extract<R, { ok: true }>) => void,
  muted: () => void,
): Promise<R> {
  const r = await send();
  if (!r.ok && r.code === "chat_muted") muted();
  if (r.ok && shownRoomId() === roomId) apply(r as Extract<R, { ok: true }>);
  return r;
}
