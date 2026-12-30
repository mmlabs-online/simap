import { checkinTime } from "@/lib/presence/whos-here";
import type { ChatMuteState } from "./mute";

/** The mute state of one room as this browser holds it: every `until` is a deadline of this browser's clock. */
export type MuteView = {
  votes: (Omit<ChatMuteState["votes"][number], "endsInS"> & { until: number })[];
  /** Votes that declines ended (D277), shown as one line until their deadline. */
  declinedVotes: (Omit<NonNullable<ChatMuteState["declinedVotes"]>[number], "endsInS"> & {
    until: number;
  })[];
  muted: (Omit<ChatMuteState["muted"][number], "endsInS"> & { until: number })[];
  mine: { endsAt: string; until: number } | null;
};

/** A declined vote's line has its own end: the vote's card may have left this browser before. */
const declinedKey = (id: string) => `declined:${id}`;

/**
 * The view of one room's mute state. Server and browser clocks are never compared: a deadline is the receipt time plus
 * the seconds the server reports, and a later answer never moves a running one later.
 */
export function createMuteStore(now: () => number = Date.now) {
  let view: MuteView | null = null;
  // Grows with every answer that is newer than the list requests already under way.
  let era = 0;
  // List requests may answer out of order: each has its number, and an older one is not applied after a newer one.
  let asked = 0;
  let applied = 0;
  // Votes and declined lines that ended here, with the number of the last list request made before that.
  const ended = new Map<string, number>();

  const read = (state: ChatMuteState): MuteView => {
    const at = now();
    const deadline = (endsInS: number, old: number | undefined) => {
      const until = at + endsInS * 1000;
      return old !== undefined && old > at ? Math.min(old, until) : until;
    };
    const mine = state.mine;
    return {
      votes: state.votes.map(({ endsInS, ...v }) => ({
        ...v,
        // A server from before D277 sends neither.
        declines: v.declines ?? 0,
        declined: v.declined ?? false,
        until: deadline(endsInS, view?.votes.find((o) => o.id === v.id)?.until),
      })),
      declinedVotes: (state.declinedVotes ?? []).map(({ endsInS, ...v }) => ({
        ...v,
        until: deadline(endsInS, view?.declinedVotes.find((o) => o.id === v.id)?.until),
      })),
      muted: state.muted.map(({ endsInS, ...m }) => ({
        ...m,
        until: deadline(
          endsInS,
          view?.muted.find((o) => o.memberId === m.memberId && o.endsAt === m.endsAt)?.until,
        ),
      })),
      mine: mine && {
        endsAt: mine.endsAt,
        until: deadline(
          mine.endsInS,
          view?.mine?.endsAt === mine.endsAt ? view.mine.until : undefined,
        ),
      },
    };
  };

  return {
    reset(): null {
      era++;
      view = null;
      return view;
    },
    /** Call before a list request; give the ticket back with its answer. */
    listStarted: () => ({ era, n: ++asked }),
    listAnswered(
      ticket: { era: number; n: number },
      state: ChatMuteState | undefined,
    ): MuteView | null {
      if (ticket.era !== era || ticket.n < applied) return view;
      applied = ticket.n;
      // A request made before a vote ended here may still list it.
      const live = (key: string) => ticket.n > (ended.get(key) ?? 0);
      view = state
        ? read({
            ...state,
            votes: state.votes.filter((v) => live(v.id)),
            declinedVotes: state.declinedVotes?.filter((v) => live(declinedKey(v.id))),
          })
        : null;
      return view;
    },
    voteAnswered(state: ChatMuteState): MuteView {
      era++;
      view = read(state);
      return view;
    },
    dropVote(id: string): MuteView | null {
      era++;
      if (view) view = { ...view, votes: view.votes.filter((v) => v.id !== id) };
      return view;
    },
    /** An Admin ended a mute: its line goes, and the viewer's own mute with `own`. Newer than any list request. */
    dropMuted(memberId: string, own: boolean): MuteView | null {
      era++;
      if (view) {
        const muted = view.muted.filter((m) => m.memberId !== memberId);
        view = { ...view, muted, mine: own ? null : view.mine };
      }
      return view;
    },
    /** Removes what has reached its deadline; the same object when nothing has. */
    expire(): MuteView | null {
      if (!view) return view;
      const at = now();
      const votes = view.votes.filter((v) => v.until > at);
      const declinedVotes = view.declinedVotes.filter((v) => v.until > at);
      const muted = view.muted.filter((m) => m.until > at);
      const mine = view.mine && view.mine.until > at ? view.mine : null;
      const same =
        votes.length === view.votes.length &&
        declinedVotes.length === view.declinedVotes.length &&
        muted.length === view.muted.length &&
        mine === view.mine;
      for (const v of view.votes) if (v.until <= at) ended.set(v.id, asked);
      for (const v of view.declinedVotes) if (v.until <= at) ended.set(declinedKey(v.id), asked);
      if (!same) view = { votes, declinedVotes, muted, mine };
      return view;
    },
  };
}

/** The earliest deadline of the view, or null. */
export function nextDeadline(view: MuteView | null): number | null {
  if (!view) return null;
  const all = [
    ...view.votes,
    ...view.declinedVotes,
    ...view.muted,
    ...(view.mine ? [view.mine] : []),
  ];
  return all.length === 0 ? null : Math.min(...all.map((e) => e.until));
}

export type MuteButtonState = "hidden" | "ready" | "voteOpen" | "muted" | "selfMuted";

/** The mute button beside the author of a message; `ownId` is null for a super-admin or while unknown. */
export function muteButtonState(
  view: MuteView | null,
  authorId: string,
  ownId: string | null,
): MuteButtonState {
  if (!view || ownId === null || authorId === ownId) return "hidden";
  if (view.mine) return "selfMuted";
  if (view.votes.some((v) => v.target.memberId === authorId)) return "voteOpen";
  return view.muted.some((m) => m.memberId === authorId) ? "muted" : "ready";
}

export type MuteNews =
  | { kind: "vote"; name: string; count: number; until: number }
  | { kind: "voteAboutYou"; until: number }
  | { kind: "agreed"; count: number }
  | { kind: "declinedOwn"; count: number }
  /** Declines ended the vote; `name` is null for a vote about the viewer. */
  | { kind: "declinedVote"; name: string | null }
  /** `name` is null for a vote about the viewer. */
  | { kind: "ended"; name: string | null }
  | { kind: "muted"; name: string; endsAt: string }
  | { kind: "selfMuted"; endsAt: string }
  | { kind: "selfEnded" };

/**
 * What is worth saying about a change of the view. Nothing for the first view of a room, a passing second or another
 * person's agreement or decline; "muted" only for a person whose vote was in the earlier view.
 */
export function muteNews(
  prev: MuteView | null,
  next: MuteView | null,
  ownId: string | null,
): MuteNews[] {
  if (!prev || !next) return [];
  const news: MuteNews[] = [];
  if (next.mine && !prev.mine) news.push({ kind: "selfMuted", endsAt: next.mine.endsAt });
  if (!next.mine && prev.mine) news.push({ kind: "selfEnded" });
  for (const v of next.votes) {
    const old = prev.votes.find((o) => o.id === v.id);
    if (old) {
      if (v.voted && !old.voted) news.push({ kind: "agreed", count: v.count });
      if (v.declined && !old.declined) news.push({ kind: "declinedOwn", count: v.declines });
    } else if (v.target.memberId === ownId) {
      news.push({ kind: "voteAboutYou", until: v.until });
    } else {
      news.push({ kind: "vote", name: v.target.displayName, count: v.count, until: v.until });
    }
  }
  for (const v of next.declinedVotes) {
    if (prev.declinedVotes.some((o) => o.id === v.id)) continue;
    const name = v.target.memberId === ownId ? null : v.target.displayName;
    news.push({ kind: "declinedVote", name });
  }
  for (const v of prev.votes) {
    if (next.votes.some((o) => o.id === v.id)) continue;
    if (next.declinedVotes.some((o) => o.id === v.id)) continue;
    // A vote about the viewer that muted them is told by "selfMuted".
    if (v.target.memberId === ownId && next.mine) continue;
    const muted = next.muted.find((m) => m.memberId === v.target.memberId);
    news.push(
      muted
        ? { kind: "muted", name: muted.displayName, endsAt: muted.endsAt }
        : { kind: "ended", name: v.target.memberId === ownId ? null : v.target.displayName },
    );
  }
  return news;
}

const MINUTE_MS = 60_000;

/** The clock time shown for an end (UTC+7), rounded up to a minute so it is never before the real one. */
export function untilTime(endsAt: string): string {
  const t = Date.parse(endsAt);
  return Number.isNaN(t)
    ? endsAt
    : checkinTime(new Date(Math.ceil(t / MINUTE_MS) * MINUTE_MS).toISOString());
}
