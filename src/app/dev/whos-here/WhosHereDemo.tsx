"use client";

import type { WhosHereRow } from "@/lib/presence/whos-here";
import { avatarFor } from "@/lib/sprites/avatar";
import { fromAvatarLook } from "@/lib/sprites/character";
import { WhosHere } from "@/ui/checkin/WhosHere";
import { useAtlas } from "@/ui/roomlayout/useAtlas";
import { demoPhotoUrl } from "../demo-photo";

const noop = () => {};

const PEOPLE: [string, string | null, string][] = [
  ["Nguyễn Thị Ánh", "A1", "08:12"],
  ["Trần Đức Bình", "A2", "08:25"],
  ["Lê Hoàng Cường", null, "08:40"],
  ["Phạm Thu Hà", "B3", "09:02"],
  ["Võ Quốc Khánh", "B4", "09:15"],
];
/** Rows (by index) with a stand-in profile photo. */
const WITH_PHOTO = new Set([0, 3]);

const ROWS: WhosHereRow[] = PEOPLE.map(([name, seatCode, time], i) => ({
  memberId: `demo-${i}`,
  name,
  unnamed: false,
  seatCode,
  lobby: seatCode === null,
  checkedInAt: `2026-12-18T0${i}:00:00.000Z`,
  time,
  source: "self",
  status: null,
  character: fromAvatarLook(avatarFor(name)),
  hasPhoto: WITH_PHOTO.has(i),
  photoVersion: 1,
  focusable: true,
}));

export function WhosHereDemo() {
  const { atlas } = useAtlas();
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
        photoUrl={(id) => {
          const i = Number(id.replace("demo-", ""));
          return WITH_PHOTO.has(i) ? demoPhotoUrl(i) : null;
        }}
      />
    </main>
  );
}
