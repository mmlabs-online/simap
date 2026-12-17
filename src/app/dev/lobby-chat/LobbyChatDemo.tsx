"use client";

import { fromAvatarLook } from "@/lib/sprites/character";
import { derivedChoice, lookFromChoice } from "@/lib/sprites/pixel-look";
import type { ChatMessageDto } from "@/lib/chat/types";
import { RoomChat } from "@/ui/checkin/RoomChat";
import { useAtlas } from "@/ui/roomlayout/useAtlas";

const author = (id: string, displayName: string) => ({
  memberId: id,
  displayName,
  character: fromAvatarLook(lookFromChoice(derivedChoice(id))),
  hasPhoto: false,
  photoVersion: 0,
  hasSeat: false,
});
const MESSAGES: ChatMessageDto[] = [
  {
    id: "1",
    author: author("m1", "Nguyễn An"),
    createdAt: "2026-12-17T02:10:00.000Z",
    body: "Chào cả nhà, sáng nay ai lên văn phòng?",
    deleted: false,
  },
  {
    id: "2",
    author: author("m2", "Trần Bình"),
    createdAt: "2026-12-17T02:12:00.000Z",
    body: "Mình đang ở sảnh nè",
    deleted: false,
  },
  {
    id: "3",
    author: author("m3", "Lê Chi"),
    createdAt: "2026-12-17T02:13:00.000Z",
    body: "Đợi mình 5 phút",
    deleted: false,
  },
];

export function LobbyChatDemo({ lobby }: { lobby: boolean }) {
  const { atlas } = useAtlas();
  return (
    <main className="mx-auto flex h-dvh max-w-md flex-col p-4">
      <RoomChat
        status="ready"
        messages={MESSAGES}
        hasMore={false}
        loadingOlder={false}
        olderError={null}
        stale={false}
        ownMemberId="me"
        atlas={atlas}
        now={new Date("2026-12-17T03:00:00.000Z")}
        scroll={{
          ref: { current: null },
          onScroll: () => {},
          atBottom: true,
          newBelow: false,
          jumpToNew: () => {},
          pinNext: () => {},
        }}
        announce={null}
        lobby={lobby}
        onRetry={() => {}}
        onLoadOlder={() => {}}
      />
    </main>
  );
}
