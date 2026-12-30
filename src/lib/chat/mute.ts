/** PRE-08 *Vote to mute* (D275): limits and the state the chat list sends. */
export const MUTE_LIMITS = {
  /** Agreements that mute, the starter included. */
  needed: 3,
  voteS: 60,
  muteMin: 15,
  /** After a failed vote, about the same person in the same room. */
  pauseMin: 10,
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
