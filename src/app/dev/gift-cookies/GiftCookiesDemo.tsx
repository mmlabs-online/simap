"use client";

import type { PointsHistoryItem } from "@/lib/points/history";
import type { WhosHereRow } from "@/lib/presence/whos-here";
import { avatarFor } from "@/lib/sprites/avatar";
import { fromAvatarLook } from "@/lib/sprites/character";
import { cookieCelebrationCopy } from "@/ui/copy/cookie-celebration";
import { pointsCopy } from "@/ui/copy/points";
import { WhosHere } from "@/ui/checkin/WhosHere";
import { GiftDialogView } from "@/ui/gifts/GiftDialog";
import { initialGift, type GiftState } from "@/ui/gifts/gift-form";
import { CookieCelebrationDialog } from "@/ui/points/CookieCelebrationDialog";
import { HistoryList } from "@/ui/points/HistoryList";
import { useAtlas } from "@/ui/roomlayout/useAtlas";

const noop = () => {};
const GIFT = { can: () => true, open: noop };
const THANK = { can: () => true, open: noop };

const ROWS: WhosHereRow[] = [
  ["Nguyễn Thị Ánh", "A1", "08:12"],
  ["Trần Đức Bình", "A2", "08:25"],
  ["Lê Hoàng Cường", null, "08:40"],
].map(([name, seatCode, time], i) => ({
  memberId: `demo-${i}`,
  name: name as string,
  unnamed: false,
  seatCode,
  lobby: seatCode === null,
  checkedInAt: `2026-12-18T0${i}:00:00.000Z`,
  time: time as string,
  source: "self",
  status: null,
  character: fromAvatarLook(avatarFor(name as string)),
  hasPhoto: false,
  photoVersion: 1,
  focusable: true,
}));

const STATES: Record<string, Partial<GiftState>> = {
  form: { spend: 120, amount: "20", message: "Thanks for covering my shift!" },
  confirm: {
    spend: 120,
    step: "confirm",
    amount: "20",
    message: "Thanks for covering my shift!",
  },
  error: {
    spend: 120,
    amount: "500",
    error: "You have only 120 cookies.",
    errorField: "amount",
  },
  empty: { spend: 0 },
  sent: { step: "sent", spend: 100, sent: { amount: 20, spend: 100 } },
};

const gift = (id: string, source: "gift_sent" | "gift_received"): PointsHistoryItem => ({
  id,
  amount: source === "gift_sent" ? -20 : 20,
  source,
  reason: "Thanks for covering my shift!",
  date: "2026-12-20",
  createdAt: "2026-12-20T03:04:05.000Z",
  actor: null,
  reverses: null,
  reversed: false,
  earnMonth: "2026-12",
  gift: {
    member: { id: "m", displayName: source === "gift_sent" ? "Trần Đức Bình" : "Nguyễn Thị Ánh" },
  },
});

export function GiftCookiesDemo({ view }: { view: string }) {
  const { atlas } = useAtlas();
  const state = STATES[view];
  if (state) {
    return (
      <GiftDialogView
        recipientName="Trần Đức Bình"
        state={{ ...initialGift, ...state }}
        balanceId="bal"
        hintId="hint"
        confirmId="confirm"
        onAmount={noop}
        onMessage={noop}
        onClose={noop}
        onSubmit={(e) => e.preventDefault()}
      />
    );
  }
  if (view === "history") {
    return (
      <main className="mx-auto max-w-md p-4">
        <HistoryList
          items={[gift("1", "gift_received"), gift("2", "gift_sent")]}
          status="ready"
          errorCode={null}
          hasMore={false}
          loadingMore={false}
          onLoadMore={noop}
          onRetry={noop}
          emptyText={pointsCopy.history.empty}
          liveText=""
          variant="member"
        />
      </main>
    );
  }
  if (view === "celebration") {
    return (
      <CookieCelebrationDialog
        open
        title={cookieCelebrationCopy.title(20)}
        lines={[
          {
            kind: "gift",
            amount: 20,
            from: "Trần Đức Bình",
            reason: "Thanks for covering my shift!",
          },
        ]}
        more={0}
        cutoff={null}
        reducedMotion
        onClose={noop}
      />
    );
  }
  // The chat author header is covered by RoomChat.test.tsx; the Online card shows the two icon buttons.
  return (
    <main className="mx-auto max-w-md p-4">
      <WhosHere
        status="ready"
        rows={ROWS}
        stale={false}
        atlas={atlas}
        onFocus={noop}
        onFocusMember={noop}
        onRetry={noop}
        thank={THANK}
        gift={GIFT}
      />
    </main>
  );
}
