import type { MemberPhotoDto } from "./photo";

export type MemberStatus = "active" | "deactivated";

export type MeMemberDto = {
  id: string;
  displayName: string;
  status: MemberStatus;
  /** True until the member saves a display name (first-visit screen). */
  needsProfile: boolean;
};

export const MEMBER_LIMITS = {
  defaultLimit: 50,
  maxLimit: 100,
  q: 80,
  employeeCode: 32,
  listRefs: 20,
  detailRefs: 500,
  invitations: 100,
  groups: 500,
} as const;

export type MemberStatusFilter = "active" | "deactivated" | "all";

export type MemberSeatRef = { id: string; code: string };

export type MemberDeviceRef = {
  id: string;
  name: string;
  inventoryNumber: string;
  role: "primary" | "secondary";
  seatId: string | null;
  seatCode: string | null;
};

export type MemberGroupRef = { id: string; name: string; color: string };

export type MemberDto = MemberPhotoDto & {
  id: string;
  displayName: string;
  /** null: withheld from a User for another member (MEM-02, D69). */
  email: string | null;
  employeeCode: string | null;
  group: MemberGroupRef | null;
  status: MemberStatus;
  /** Set when a members sync no longer lists the person in the org (display marker; seats stay, D34). */
  leftOrgAt: string | null;
  /** Admin removal started (seats released, member deactivated) but Identity has not confirmed it yet. */
  removalPending: boolean;
  /** Display hint from the stored role snapshot (hides actions); never used to authorize (D127). */
  isAdmin: boolean;
  seatCount: number;
  /** null: hidden from a User for another member (MEM-02, D69); `devices` is then []. */
  deviceCount: number | null;
  seats: MemberSeatRef[];
  devices: MemberDeviceRef[];
};

export type MemberListResponse = {
  items: MemberDto[];
  nextCursor: string | null;
  groups: MemberGroupRef[];
};

export type PendingInvitationDto = {
  id: string;
  email: string;
  role: string;
  createdAt: string;
  expiresAt: string | null;
};

export type DeactivationImpact = {
  occupiedSeats: number;
  placedDevices: number;
  primaryDevicesToDemote: number;
  pendingRequests: number;
};

/** `POST /api/members/[id]/removal`: the Identity user id to remove, plus the member after the release. */
export type MemberRemovalResponse = { sub: string; member: MemberDto };

export type MemberSyncResult =
  | "ok"
  | "identity_unavailable"
  | "identity_org_unavailable"
  | "rate_limited";

export type MemberSyncCounts = {
  created: number;
  updated: number;
  left: number;
  returned: number;
  total: number;
};

export type MemberSyncState = {
  enabled: boolean;
  lastSuccessAt: string | null;
  lastAttemptAt: string | null;
  lastResult: MemberSyncResult | null;
  counts: MemberSyncCounts | null;
};

export type MemberSyncMode = "auto" | "now";

export type MemberSyncResponse = { ran: boolean; state: MemberSyncState };
