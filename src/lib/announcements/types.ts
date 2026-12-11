export const ANNOUNCEMENT_LIMITS = {
  titleMax: 80,
  versionLabelMax: 20,
  bodyMax: 2000,
  historyDefaultLimit: 20,
  historyMaxLimit: 50,
} as const;

/** What every tier reads (NTF-02): no sender, no counts. `closed` is this account's own close of this announcement. */
export type MemberAnnouncement = {
  id: string;
  title: string;
  versionLabel: string | null;
  body: string;
  /** UTC instant with microseconds, `YYYY-MM-DDTHH:mm:ss.ssssssZ`. */
  publishedAt: string;
  closed: boolean;
};

export type AdminAnnouncement = {
  id: string;
  title: string;
  versionLabel: string | null;
  body: string;
  publishedAt: string;
  publishedBy: { sub: string; displayName: string | null };
  withdrawnAt: string | null;
  /** True only for the org's latest announcement while it is not withdrawn. */
  current: boolean;
  closedCount: number;
};

export type AnnouncementHistoryPage = { items: AdminAnnouncement[]; nextCursor: string | null };

export type AnnouncementHistoryQuery = {
  limit: number;
  cursor?: { at: string; id: string };
};
