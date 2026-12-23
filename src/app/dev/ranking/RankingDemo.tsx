"use client";

import type { AnyRankingBoard, RankingDto, RankingItem } from "@/lib/points/ranking";
import { POINTS_DEFAULTS } from "@/lib/points/settings";
import { avatarFor } from "@/lib/sprites/avatar";
import { fromAvatarLook } from "@/lib/sprites/character";
import { PointsSettingsView } from "@/ui/points/PointsSettingsView";
import { initialForm } from "@/ui/points/points-state";
import { useAtlas } from "@/ui/roomlayout/useAtlas";
import { demoPhotoUrl } from "../demo-photo";
import { RankingView, type RankingBoardState } from "@/ui/points/RankingView";

const noop = () => {};

const NAMES = [
  "Nguyễn Thị Ánh Tuyết",
  "Trần Đức Bình",
  "Lê Hoàng Cường",
  "Phạm Thu Hà",
  "Hà Minh",
  "Võ Quốc Khánh",
  "Đặng Bích Ngọc",
  "Bùi Anh Tuấn",
  "Đỗ Lan Phương",
  "Ngô Văn An",
  "Lý Thanh Mai",
  "Mai",
];

const isWeekly = (board: AnyRankingBoard) => board === "earners" || board === "spenders";

/** Ten rows with Vietnamese names and a tie (ranks 1, 2, 2, 4, ...); `own` puts the viewer in the list or outside it. */
function dto(board: AnyRankingBoard, own: string, scale: number): RankingDto {
  const values = [320, 280, 280, 240, 190, 150, 120, 90, 60, 40, 25, 10].map((v) =>
    Math.max(1, Math.round(v * scale)),
  );
  const ranks = [1, 2, 2, 4, 5, 6, 7, 8, 9, 10, 11, 12];
  const mine = own === "top" ? 3 : own === "outside" ? 11 : -1;
  const items: RankingItem[] = NAMES.slice(0, 10).map((displayName, i) => ({
    rank: ranks[i],
    memberId: `demo-${i}`,
    displayName,
    hasPhoto: PHOTO_DEMO.has(i),
    photoVersion: 1,
    character: fromAvatarLook(avatarFor(displayName)),
    points: values[i],
    isMe: i === mine,
  }));
  return {
    board,
    weekStart: isWeekly(board) ? "2026-12-14" : null,
    items,
    own:
      own === "none"
        ? null
        : own === "top"
          ? { rank: ranks[3], points: values[3] }
          : { rank: ranks[11], points: values[11] },
  };
}

/** Rows (by list index) that have a profile photo in the demo; the photo is a stand-in SVG with a gradient (D227). */
const PHOTO_DEMO = new Set([0, 3, 4]);
const demoPhoto = (memberId: string): string | null => {
  const i = Number(memberId.replace("demo-", ""));
  return PHOTO_DEMO.has(i) ? demoPhotoUrl(i) : null;
};

const SCALE: Record<AnyRankingBoard, number> = {
  richest: 5,
  earners: 1,
  spenders: 0.7,
  eventRichest: 2,
  eventEarners: 0.4,
};

export function RankingDemo({ view, own }: { view: string; own: string }) {
  const { atlas } = useAtlas();
  const state = (board: AnyRankingBoard): RankingBoardState => {
    if (view === "loading")
      return { status: "loading", data: null, errorCode: null, onRetry: noop };
    if (view === "error" && board === "spenders") {
      return { status: "error", data: null, errorCode: "unavailable", onRetry: noop };
    }
    if (view === "empty" || view === "event-empty") {
      return {
        status: "ready",
        data: {
          board,
          weekStart: isWeekly(board) ? "2026-12-14" : null,
          items: [],
          own: { rank: null, points: 0 },
        },
        errorCode: null,
        onRetry: noop,
      };
    }
    return { status: "ready", data: dto(board, own, SCALE[board]), errorCode: null, onRetry: noop };
  };
  if (view === "settings") {
    return (
      <PointsSettingsView
        access="ok"
        state={{
          status: "ready",
          form: initialForm({ ...POINTS_DEFAULTS, enabled: true, eventRankingOn: true }),
        }}
        onRetry={noop}
        onToggle={noop}
        onText={noop}
        onCutoff={noop}
        onSave={noop}
      />
    );
  }
  return (
    <RankingView
      gate={view === "off" ? "off" : "on"}
      boards={
        view === "event" || view === "event-empty"
          ? { eventRichest: state("eventRichest"), eventEarners: state("eventEarners") }
          : { richest: state("richest"), earners: state("earners"), spenders: state("spenders") }
      }
      atlas={atlas}
      photoUrl={demoPhoto}
    />
  );
}
