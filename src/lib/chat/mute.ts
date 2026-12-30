/** PRE-08 *Vote to mute* (D275): limits and the state the chat list sends. */
export const MUTE_LIMITS = {
  /** Agreements that mute, the starter included; also the declines that end a vote (D277). */
  needed: 3,
  voteS: 60,
  muteMin: 15,
  /** After a failed vote, about the same person in the same room. */
  pauseMin: 10,
  /** After its 60 seconds, how long a vote that declines ended is still listed. */
  declinedShowS: 15,
  voteKeepDays: 7,
  muteKeepDays: 1,
  /** Old rows of each kind deleted by one vote start. */
  sweepBatch: 100,
} as const;

export type ChatMuteState = {
  /** Open votes of the room about active members. */
  votes: {
    id: string;
    target: { memberId: string; displayName: string };
    count: number;
    /** The caller has agreed. */
    voted: boolean;
    declines: number;
    /** The caller has declined. */
    declined: boolean;
    endsInS: number;
  }[];
  /**
   * Votes of the room that declines ended, until `declinedShowS` after their 60 seconds (`endsInS` counts to then).
   * Absent when there is none. Not part of `votes`: a tab from before D277 would show them as open.
   */
  declinedVotes?: {
    id: string;
    target: { memberId: string; displayName: string };
    endsInS: number;
  }[];
  /** Mutes voted in this room; an Admin gets the whole org's. */
  muted: { memberId: string; displayName: string; endsAt: string; endsInS: number }[];
  /** The caller's own mute, in every room. */
  mine: { endsAt: string; endsInS: number } | null;
};

/** Whole seconds until `endsAt`, rounded up; 0 at and after it. */
export function secondsLeft(endsAt: Date, now: Date): number {
  return Math.max(0, Math.ceil((endsAt.getTime() - now.getTime()) / 1000));
}
