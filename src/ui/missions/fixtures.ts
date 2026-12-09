import type { MissionListItem, MyClaim } from "@/lib/points/missions";

export const MID = "11111111-1111-4111-8111-111111111111";
export const CID = "22222222-2222-4222-8222-222222222222";

/** A test mission row; the title keeps its Vietnamese diacritics. */
export const item = (over: Partial<MissionListItem> = {}): MissionListItem => ({
  id: MID,
  title: "Khảo sát văn hóa",
  description: "",
  link: null,
  rewardPoints: 50,
  maxClaimants: null,
  dueDate: null,
  status: "open",
  createdBy: { id: "m-1", displayName: "Trần Văn Bình" },
  createdAt: "2026-12-01T03:00:00.000Z",
  closedAt: null,
  takenCount: 0,
  acceptsClaims: true,
  myClaim: null,
  isMine: false,
  canManage: false,
  pendingCount: null,
  ...over,
});

export const myClaim = (over: Partial<MyClaim> = {}): MyClaim => ({
  id: CID,
  status: "pending",
  note: null,
  createdAt: "2026-12-09T03:00:00.000Z",
  decidedAt: null,
  mission: { id: MID, title: "Khảo sát văn hóa", status: "open", rewardPoints: 50 },
  ...over,
});
