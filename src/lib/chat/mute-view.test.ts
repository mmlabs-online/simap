import { describe, expect, it } from "vitest";
import type { ChatMuteState } from "./mute";
import {
  createMuteStore,
  muteButtonState,
  muteNews,
  nextDeadline,
  untilTime,
  type MuteView,
} from "./mute-view";

const lan = { memberId: "lan", displayName: "Lan" };
const vote = (over: Partial<ChatMuteState["votes"][number]> = {}) => ({
  id: "v1",
  target: lan,
  count: 1,
  voted: false,
  declines: 0,
  declined: false,
  endsInS: 60,
  ...over,
});
const declinedLine = (endsInS = 75) => ({ id: "v1", target: lan, endsInS });
const END = "2026-12-30T07:32:10.000Z";
const muted = (endsInS = 900) => ({ ...lan, endsAt: END, endsInS });
const state = (over: Partial<ChatMuteState> = {}): ChatMuteState => ({
  votes: [],
  muted: [],
  mine: null,
  ...over,
});
const make = (start = 1_000_000) => {
  const clock = { t: start };
  return { clock, store: createMuteStore(() => clock.t) };
};
const list = (store: ReturnType<typeof createMuteStore>, s: ChatMuteState | undefined) =>
  store.listAnswered(store.listStarted(), s);

describe("createMuteStore", () => {
  it("deadline is receipt time plus endsInS, whatever the browser clock says", () => {
    for (const start of [0, 5_000_000_000_000]) {
      const { store } = make(start);
      const v = list(
        store,
        state({
          votes: [vote()],
          muted: [muted()],
          mine: { endsAt: END, endsInS: 30 },
        }),
      )!;
      expect(v.votes[0]!.until).toBe(start + 60_000);
      expect(v.muted[0]!.until).toBe(start + 900_000);
      expect(v.mine!.until).toBe(start + 30_000);
      expect(nextDeadline(v)).toBe(start + 30_000);
    }
  });

  it("a later answer never moves a running deadline later", () => {
    const { store, clock } = make();
    list(store, state({ votes: [vote()], mine: { endsAt: END, endsInS: 60 } }));
    clock.t += 4_500;
    const v = list(
      store,
      state({ votes: [vote({ endsInS: 57 })], mine: { endsAt: END, endsInS: 57 } }),
    )!;
    expect(v.votes[0]!.until).toBe(1_060_000);
    expect(v.mine!.until).toBe(1_060_000);
  });

  it("replaces a passed deadline that the server still reports open", () => {
    const { store, clock } = make();
    list(store, state({ votes: [vote()] }));
    clock.t += 90_000;
    const v = list(store, state({ votes: [vote({ endsInS: 20 })] }))!;
    expect(v.votes[0]!.until).toBe(clock.t + 20_000);
  });

  it("an answer without mute gives null", () => {
    const { store } = make();
    list(store, state({ votes: [vote()] }));
    expect(list(store, undefined)).toBeNull();
  });

  it("a list answer that started before a vote answer does not overwrite it", () => {
    const { store } = make();
    list(store, state({ votes: [vote()] }));
    const stale = store.listStarted();
    store.voteAnswered(state({ votes: [vote({ count: 2, voted: true })] }));
    expect(store.listAnswered(stale, state({ votes: [vote()] }))!.votes[0]!.count).toBe(2);
    expect(list(store, state({ votes: [vote({ count: 3 })] }))!.votes[0]!.count).toBe(3);
    const older = store.listStarted();
    store.dropVote("v1");
    expect(store.listAnswered(older, state({ votes: [vote()] }))!.votes).toEqual([]);
  });

  it("an older list answer that arrives after a newer one is ignored", () => {
    const { store } = make();
    list(store, state());
    const older = store.listStarted();
    const newer = store.listStarted();
    store.listAnswered(newer, state({ mine: { endsAt: END, endsInS: 60 } }));
    expect(store.listAnswered(older, state())!.mine).not.toBeNull();
    expect(store.listAnswered(older, undefined)).not.toBeNull();
  });

  it("a vote that ended here does not come back with an answer asked before that", () => {
    const { store, clock } = make();
    list(store, state({ votes: [vote({ endsInS: 2 })] }));
    const late = store.listStarted();
    clock.t += 2_000;
    store.expire();
    expect(store.listAnswered(late, state({ votes: [vote({ endsInS: 1 })] }))!.votes).toEqual([]);
    // A later request is believed: the browser clock may have been moved forward.
    expect(list(store, state({ votes: [vote({ endsInS: 30 })] }))!.votes).toHaveLength(1);
  });

  it("dropMuted removes the row, the own mute only with `own`, and an older answer does not restore it", () => {
    const { store } = make();
    const both = state({
      muted: [muted(), { ...muted(), memberId: "me" }],
      mine: { endsAt: END, endsInS: 900 },
    });
    list(store, both);
    const older = store.listStarted();
    const other = store.dropMuted("lan", false)!;
    expect(other.muted.map((m) => m.memberId)).toEqual(["me"]);
    expect(other.mine).not.toBeNull();
    expect(store.listAnswered(older, both)!.muted).toHaveLength(1);
    expect(store.dropMuted("me", true)).toMatchObject({ muted: [], mine: null });
  });

  it("removes votes, muted lines and the own mute at their deadline, not 1 ms before", () => {
    const { store, clock } = make();
    const first = list(
      store,
      state({
        votes: [vote({ endsInS: 10 })],
        muted: [muted(20)],
        mine: { endsAt: END, endsInS: 30 },
      }),
    );
    clock.t += 9_999;
    expect(store.expire()).toBe(first);
    clock.t += 1;
    expect(store.expire()!.votes).toEqual([]);
    expect(store.expire()!.muted).toHaveLength(1);
    clock.t += 10_000;
    expect(store.expire()!.muted).toEqual([]);
    clock.t += 9_999;
    expect(store.expire()!.mine).not.toBeNull();
    clock.t += 1;
    expect(store.expire()!.mine).toBeNull();
    expect(nextDeadline(store.expire())).toBeNull();
  });
});

const view = (over: Partial<MuteView> = {}): MuteView => ({
  votes: [],
  declinedVotes: [],
  muted: [],
  mine: null,
  ...over,
});
const open = (over: Partial<MuteView["votes"][number]> = {}) => ({
  id: "v1",
  target: lan,
  count: 1,
  voted: false,
  declines: 0,
  declined: false,
  until: 60_000,
  ...over,
});
const gone = { ...lan, endsAt: END, until: 900_000 };
const ended = { id: "v1", target: lan, until: 75_000 };
const mine = { endsAt: END, until: 900_000 };

describe("createMuteStore declined votes (D277)", () => {
  it("a declined line leaves at its deadline and an older answer does not bring it back", () => {
    const { store, clock } = make();
    const first = list(store, state({ declinedVotes: [declinedLine(10)] }))!;
    expect(first.declinedVotes).toEqual([{ id: "v1", target: lan, until: clock.t + 10_000 }]);
    expect(nextDeadline(first)).toBe(clock.t + 10_000);
    const late = store.listStarted();
    clock.t += 9_999;
    expect(store.expire()).toBe(first);
    clock.t += 1;
    expect(store.expire()!.declinedVotes).toEqual([]);
    expect(
      store.listAnswered(late, state({ declinedVotes: [declinedLine(1)] }))!.declinedVotes,
    ).toEqual([]);
  });

  it("the line is kept when this browser's card of the same vote had already run out", () => {
    const { store, clock } = make();
    list(store, state({ votes: [vote({ endsInS: 2 })] }));
    clock.t += 2_000;
    store.expire();
    const v = list(store, state({ declinedVotes: [declinedLine(13)] }))!;
    expect(v.declinedVotes).toHaveLength(1);
  });

  it("an answer without the new fields reads as no declines and no line", () => {
    const { store } = make();
    const { declines, declined, ...old } = vote();
    const v = list(store, state({ votes: [old as ChatMuteState["votes"][number]] }))!;
    expect(v.votes[0]).toMatchObject({ declines: 0, declined: false });
    expect(v.declinedVotes).toEqual([]);
  });
});

describe("muteButtonState", () => {
  it("is hidden on own messages, for a super-admin or unknown viewer and without mute state", () => {
    expect(muteButtonState(view(), "me", "me")).toBe("hidden");
    expect(muteButtonState(view(), "lan", null)).toBe("hidden");
    expect(muteButtonState(null, "lan", "me")).toBe("hidden");
  });
  it("is ready, or says why not", () => {
    expect(muteButtonState(view(), "lan", "me")).toBe("ready");
    expect(muteButtonState(view({ votes: [open()] }), "lan", "me")).toBe("voteOpen");
    expect(muteButtonState(view({ muted: [gone] }), "lan", "me")).toBe("muted");
    expect(muteButtonState(view({ votes: [open()], mine }), "lan", "me")).toBe("selfMuted");
  });
});

describe("muteNews", () => {
  const kinds = (prev: MuteView | null, next: MuteView | null) =>
    muteNews(prev, next, "me").map((n) => n.kind);
  it("tells a new vote, a vote about the viewer and the own agreement", () => {
    expect(kinds(view(), view({ votes: [open()] }))).toEqual(["vote"]);
    const me = { memberId: "me", displayName: "Me" };
    expect(kinds(view(), view({ votes: [open({ target: me })] }))).toEqual(["voteAboutYou"]);
    expect(
      muteNews(view({ votes: [open()] }), view({ votes: [open({ count: 2, voted: true })] }), "me"),
    ).toEqual([{ kind: "agreed", count: 2 }]);
  });
  it("tells an ended vote, or the mute it made", () => {
    expect(muteNews(view({ votes: [open()] }), view(), "me")).toEqual([
      { kind: "ended", name: "Lan" },
    ]);
    const me = { memberId: "me", displayName: "Me" };
    expect(muteNews(view({ votes: [open({ target: me })] }), view(), "me")).toEqual([
      { kind: "ended", name: null },
    ]);
    expect(kinds(view({ votes: [open()] }), view({ muted: [gone] }))).toEqual(["muted"]);
    // A mute never seen as a vote here (an Admin's other rooms) is silent.
    expect(kinds(view(), view({ muted: [gone] }))).toEqual([]);
  });
  it("tells the own decline with its count, not another person's", () => {
    expect(
      muteNews(
        view({ votes: [open()] }),
        view({ votes: [open({ declines: 1, declined: true })] }),
        "me",
      ),
    ).toEqual([{ kind: "declinedOwn", count: 1 }]);
    expect(kinds(view({ votes: [open()] }), view({ votes: [open({ declines: 2 })] }))).toEqual([]);
  });
  it("tells a vote that declines ended once, with the reason", () => {
    const after = view({ declinedVotes: [ended] });
    expect(muteNews(view({ votes: [open()] }), after, "me")).toEqual([
      { kind: "declinedVote", name: "Lan" },
    ]);
    expect(kinds(after, after)).toEqual([]);
    expect(kinds(after, view())).toEqual([]);
    expect(kinds(null, after)).toEqual([]);
    // The reason may arrive after the card was dropped on a refusal.
    expect(kinds(view(), after)).toEqual(["declinedVote"]);
    const me = { memberId: "me", displayName: "Me" };
    expect(
      muteNews(
        view({ votes: [open({ target: me })] }),
        view({ declinedVotes: [{ ...ended, target: me }] }),
        "me",
      ),
    ).toEqual([{ kind: "declinedVote", name: null }]);
  });
  it("tells the start and end of the own mute once", () => {
    const me = { memberId: "me", displayName: "Me" };
    expect(kinds(view({ votes: [open({ target: me })] }), view({ mine }))).toEqual(["selfMuted"]);
    expect(kinds(view({ mine }), view())).toEqual(["selfEnded"]);
  });
  it("is silent for a passing second, a repeated answer, another agreement and the first view", () => {
    const a = view({ votes: [open()], muted: [gone], mine });
    expect(kinds(a, a)).toEqual([]);
    expect(kinds(a, { ...a, votes: [open({ until: 59_000, count: 2 })] })).toEqual([]);
    expect(kinds(null, a)).toEqual([]);
    expect(kinds(a, null)).toEqual([]);
  });
});

describe("untilTime", () => {
  it("rounds up to the next minute, UTC+7", () => {
    expect(untilTime("2026-12-30T07:32:10.000Z")).toBe("14:33");
    expect(untilTime("2026-12-30T07:33:00.000Z")).toBe("14:33");
    expect(untilTime("2026-12-30T16:59:00.001Z")).toBe("00:00");
  });
});
