import { describe, expect, it } from "vitest";
import { announce, type Said } from "@/lib/xidach/announce";
import type { RoundView } from "@/lib/xidach/view";
import { xidachSaidText } from "../copy/xidach";
import * as fx from "./xidach-fixtures";

const minh = (o: Parameters<typeof fx.dealtFixture>[0] = {}) =>
  fx.viewFixture(fx.MINH.memberId, fx.dealtFixture(o));
const lan = (o: Parameters<typeof fx.dealtFixture>[0] = {}) =>
  fx.viewFixture(fx.LAN.memberId, fx.dealtFixture(o));

/** One sheet over several reads: what each read adds. */
function listener() {
  const said = new Set<string>();
  return (round: RoundView, seconds: number | null): Said[] => {
    const { events, keys } = announce({ said, round, seconds });
    for (const key of keys) said.add(key);
    return events;
  };
}

describe("announce", () => {
  it("says the dealt hand once over repeated polls", () => {
    const hear = listener();
    expect(hear(minh(), 40)).toEqual([{ kind: "dealt", cards: ["AS", "7H"], seconds: 40 }]);
    expect(hear(minh(), 39)).toEqual([]);
    expect(hear(minh(), 20)).toEqual([]);
  });

  it("says each new card, two at once in one message, and the whole hand after a reload", () => {
    const hear = listener();
    hear(minh({ mine: ["2S", "3H"] }), 40);
    expect(hear(minh({ mine: ["2S", "3H", "4D"] }), 30)).toEqual([{ kind: "drew", cards: ["4D"] }]);
    expect(hear(minh({ mine: ["2S", "3H", "4D", "5C", "AS"] }), 20)).toEqual([
      { kind: "drew", cards: ["5C", "AS"] },
    ]);
    expect(listener()(minh({ mine: ["2S", "3H", "4D"] }), 12)).toMatchObject([
      { kind: "dealt", cards: ["2S", "3H", "4D"] },
    ]);
  });

  it("says who drew, but nobody once the time had ended: it may have been the member elsewhere", () => {
    const after = minh({ status: "banker", mine: ["2S", "3H", "4D"] });
    for (const serverDrew of [true, false]) {
      const said = new Set([`${after.id}:card:0`, `${after.id}:card:1`]);
      const { events } = announce({ said, round: after, seconds: 30, serverDrew });
      expect(events).toEqual([
        { kind: "drew", cards: ["4D"], ...(serverDrew && { byServer: true }) },
      ]);
      expect(xidachSaidText(events, after)).toMatch(
        serverDrew
          ? /^Time was up\. New cards: four of diamonds\. /
          : /^You drew four of diamonds\. /,
      );
    }
  });

  it("says ten seconds once, and only while the member can act", () => {
    const hear = listener();
    hear(minh(), 40);
    expect(hear(minh(), 10)).toEqual([{ kind: "ten" }]);
    expect(hear(minh(), 9)).toEqual([]);
    for (const round of [minh({ ended: true }), lan(), minh({ status: "banker" })]) {
      expect(listener()(round, 8).map((e) => e.kind)).not.toContain("ten");
    }
    expect(listener()(minh(), 0).map((e) => e.kind)).not.toContain("ten");
  });

  it("tells the banker their turn once", () => {
    const hear = listener();
    hear(lan({ players: 6 }), 40);
    expect(hear(lan({ players: 6, status: "banker" }), 30)).toEqual([
      { kind: "turn", seconds: 30 },
    ]);
    expect(hear(lan({ players: 6, status: "banker" }), 29)).toEqual([]);
    expect(listener()(minh({ status: "banker" }), 30).map((e) => e.kind)).toEqual(["dealt"]);
  });

  it("says the result once, covering a card that was missed", () => {
    const hear = listener();
    hear(minh({ mine: ["2S", "3H"] }), 40);
    const done = minh({ status: "finished", mine: ["2S", "3H", "KD"] });
    expect(hear(done, 9)).toEqual([{ kind: "result" }]);
    expect(hear(done, 8)).toEqual([]);
  });
});
