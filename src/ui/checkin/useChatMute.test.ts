import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { ChatMuteState } from "@/lib/chat/mute";
import { createMuteStore, type MuteView } from "@/lib/chat/mute-view";
import { flush, hooks, render, unmount } from "@/test/hook-harness";

vi.mock("react", async () => (await import("@/test/hook-harness")).hookReact);

import { chatCopy } from "../copy/chat";
import type { ChatApi } from "./chat-api";
import { SETTLE_MS, useChatMute, type RoomChatMute } from "./useChatMute";

const copy = chatCopy.mute;
const lan = { memberId: "lan", displayName: "Lan" };
const open = (endsInS = 60): ChatMuteState => ({
  votes: [{ id: "v1", target: lan, count: 2, voted: false, declines: 2, declined: false, endsInS }],
  muted: [],
  mine: null,
});
const after = {
  declined: {
    votes: [],
    declinedVotes: [{ id: "v1", target: lan, endsInS: 70 }],
    muted: [],
    mine: null,
  },
  muted: {
    votes: [],
    muted: [{ ...lan, endsAt: "2026-12-30T07:32:10.000Z", endsInS: 900 }],
    mine: null,
  },
  ended: { votes: [], muted: [], mine: null },
} satisfies Record<string, ChatMuteState>;

type Reload = "answers" | "fails" | "never";

/** The hook over a real mute store; the server refuses the press, and `reload` brings `outcome` when told to. */
function setup(
  outcome: keyof typeof after,
  how: Reload = "answers",
  code = "mute_vote_closed",
  endsInS = 60,
) {
  const store = createMuteStore();
  let view: MuteView | null = store.listAnswered(store.listStarted(), open(endsInS));
  const told: (string | null)[] = [];
  let answer = () => {};
  const press = vi.fn(async () => ({ ok: false as const, code }));
  const api = { agreeMuteVote: press, declineMuteVote: press } as unknown as ChatApi;
  const dropMuteVote = vi.fn((id: string) => {
    view = store.dropVote(id);
    rerender();
  });
  const reload = vi.fn(
    () =>
      new Promise<boolean>((done) => {
        const ticket = store.listStarted();
        answer = () => {
          if (how === "answers") view = store.listAnswered(ticket, after[outcome]);
          rerender();
          done(how === "answers");
        };
      }),
  );
  const refreshNow = vi.fn();
  const hook = () => {
    const mute = useChatMute({
      api,
      roomId: "r",
      view,
      applyMuteVote: () => {},
      dropMuteVote,
      dropMuted: () => {},
      expireMute: () => {
        view = store.expire();
        rerender();
        return view;
      },
      refreshNow,
      reload,
      ownId: "me",
      chatOpen: true,
      canEnd: false,
    });
    if (mute && mute.announce !== told.at(-1)) told.push(mute.announce);
    return mute;
  };
  const rerender = () => {
    render(hook);
  };
  const result = () => hooks.result as RoomChatMute;
  const settle = async (ms = 0) => {
    await vi.advanceTimersByTimeAsync(ms);
    flush();
  };
  rerender();
  return {
    result,
    settle,
    told: () => told.filter((t) => t !== null),
    answer: () => answer(),
    reload,
    refreshNow,
    dropMuteVote,
  };
}

beforeEach(() => {
  vi.useFakeTimers();
  vi.stubGlobal("window", { setTimeout, clearTimeout });
});
afterEach(() => {
  unmount();
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

const outcomes = [
  ["declined", copy.newsDeclinedVote("Lan")],
  ["muted", copy.newsMuted("Lan", "14:33")],
  ["ended", copy.newsEnded("Lan")],
] as const;

describe("useChatMute: a press on a vote that is over", () => {
  it.each(outcomes)("%s: waits with the card, then tells only that", async (outcome, news) => {
    for (const code of ["mute_vote_closed", "not_found"]) {
      const t = setup(outcome, "answers", code);
      t.result().onVote("v1", "decline");
      await t.settle();
      expect(t.reload).toHaveBeenCalledTimes(1);
      expect(t.result().voting).toEqual({ id: "v1", side: "decline" });
      expect(t.result().view.votes).toHaveLength(1);
      expect(t.told()).toEqual([]);
      t.answer();
      await t.settle();
      expect(t.told()).toEqual([news]);
      expect(t.result().voting).toBeNull();
      expect(t.result().view.votes).toEqual([]);
      expect(t.dropMuteVote).not.toHaveBeenCalled();
      unmount();
    }
  });

  it("a card that runs out in this browser during the wait is not told as merely ended", async () => {
    const t = setup("muted", "answers", "mute_vote_closed", 2);
    t.result().onVote("v1", "agree");
    await t.settle(3000);
    expect(t.result().view.votes).toEqual([]);
    expect(t.told()).toEqual([]);
    t.answer();
    await t.settle();
    expect(t.told()).toEqual([copy.newsMuted("Lan", "14:33")]);
  });

  it("a failed reload drops the card and says it ended", async () => {
    const t = setup("declined", "fails");
    t.result().onVote("v1", "agree");
    await t.settle();
    t.answer();
    await t.settle();
    expect(t.dropMuteVote).toHaveBeenCalledWith("v1");
    expect(t.refreshNow).toHaveBeenCalledTimes(1);
    expect(t.result().voting).toBeNull();
    expect(t.told()).toEqual([copy.newsEnded("Lan")]);
  });

  it("a reload that never answers: the same after SETTLE_MS, not before", async () => {
    const t = setup("declined", "never");
    t.result().onVote("v1", "agree");
    await t.settle(SETTLE_MS - 1);
    expect(t.result().voting).not.toBeNull();
    expect(t.dropMuteVote).not.toHaveBeenCalled();
    await t.settle(1);
    expect(t.dropMuteVote).toHaveBeenCalledWith("v1");
    expect(t.result().voting).toBeNull();
    expect(t.told()).toEqual([copy.newsEnded("Lan")]);
  });
});
