import { describe, expect, it } from "vitest";
import { musicCopy } from "./music";
import { charactersCopy } from "./characters";
import { kudosCopy } from "./kudos";
import { missionsCopy } from "./missions";
import { notificationsCopy } from "./notifications";
import { pointsCopy } from "./points";
import { portalCopy } from "./portal";
import { rankingCopy } from "./ranking";

const shop = portalCopy.profile.character.shop;
const kinds = notificationsCopy.kinds;

describe("templates agree in number", () => {
  it("notifications", () => {
    expect(kinds.points_granted({ amount: 1 })).toBe("The system gave you 1 cookie.");
    expect(kinds.points_granted({ amount: 10 })).toBe("The system gave you 10 cookies.");
    expect(kinds.points_granted({ amount: 10, excerpt: "Well done" })).toBe(
      'The system gave you 10 cookies: "Well done"',
    );
    expect(kinds.points_granted({ amount: 0 })).toBe("You received cookies.");
    expect(kinds.points_reversed({ amount: 1 })).toBe("1 cookie was taken back.");
    expect(kinds.points_reversed({ amount: 10 })).toBe("10 cookies were taken back.");
    expect(kinds.mission_claim_approved({ amount: 1, mission: "Survey" })).toContain(
      "you received 1 cookie",
    );
    expect(kinds.mission_claim_approved({ amount: 2, mission: "Survey" })).toContain(
      "you received 2 cookies",
    );
    expect(kinds.kudos_received({ amount: 5, sender: "Lan" })).toBe(
      "Lan sent you a cookie: +5 cookies.",
    );
    expect(kinds.kudos_received({ amount: 1, sender: "Lan" })).toBe(
      "Lan sent you a cookie: +1 cookie.",
    );
    expect(kinds.kudos_received({ amount: 5 })).toBe("Someone sent you a cookie: +5 cookies.");
  });

  it("gift_received", () => {
    expect(kinds.gift_received({ amount: 20, sender: "Lan", excerpt: "Thanks" })).toBe(
      'Lan gave you 20 cookies: "Thanks"',
    );
    expect(kinds.gift_received({ amount: 1, sender: "Lan" })).toBe("Lan gave you 1 cookie.");
    expect(kinds.gift_received({ amount: 5 })).toBe("Someone gave you 5 cookies.");
  });

  it("lottery_result", () => {
    expect(kinds.lottery_result({ drawNo: 12, number: "472", amount: 1234 })).toBe(
      "SiLoteri draw #12: 4 7 2. You won 1,234 cookies!",
    );
    expect(kinds.lottery_result({ drawNo: 12, number: "007", amount: 1 })).toBe(
      "SiLoteri draw #12: 0 0 7. You won 1 cookie!",
    );
    expect(kinds.lottery_result({ drawNo: 12, number: "472" })).toBe(
      "SiLoteri draw #12: 4 7 2. No win this time.",
    );
    expect(kinds.lottery_result({ amount: 5 })).toBe("Your SiLoteri draw has a result.");
    const two = { drawNo: 12, number: "472" };
    expect(
      kinds.lottery_result({ ...two, amount: 300, twoDigitCount: 3, twoDigitAmount: 300 }),
    ).toBe("SiLoteri draw #12: 4 7 2. 2 digits on 3 tickets: +300 cookies.");
    expect(
      kinds.lottery_result({ ...two, amount: 100, twoDigitCount: 1, twoDigitAmount: 100 }),
    ).toBe("SiLoteri draw #12: 4 7 2. 2 digits on 1 ticket: +100 cookies.");
    expect(
      kinds.lottery_result({ ...two, amount: 1534, twoDigitCount: 3, twoDigitAmount: 300 }),
    ).toBe("SiLoteri draw #12: 4 7 2. Jackpot +1,234, 2 digits on 3 tickets +300.");
  });

  it("lounge prices", () => {
    const c = musicCopy.lounge;
    expect(c.priced("Add", 1)).toBe("Add · 1 cookie");
    expect(c.priced("Upload and queue", 2)).toBe("Upload and queue · 2 cookies");
    expect(c.priced("Add", 1000)).toBe("Add · 1,000 cookies");
    expect(c.priced("Add", 0)).toBe("Add · free");
    expect(c.addLabelPriced("T", 1)).toBe("Add T to the queue, 1 cookie");
    expect(c.addLabelPriced("T", 0)).toBe("Add T to the queue, free");
    expect(c.needMore(1, 0)).toBe("You need 1 more cookie. You have 0 cookies.");
    expect(c.needMore(2, 1)).toBe("You need 2 more cookies. You have 1 cookie.");
    expect(c.skipConfirm("T", 2, 12)).toBe(
      "Skip T for 2 cookies? You have 12 cookies; 10 cookies left after.",
    );
    expect(c.skipConfirm("T", 1, 1)).toBe(
      "Skip T for 1 cookie? You have 1 cookie; 0 cookies left after.",
    );
    expect(c.skipConfirmGo(1000)).toBe("Skip for 1,000 cookies");
  });

  it("shop", () => {
    expect(shop.needMore(1)).toBe("You need 1 more cookie");
    expect(shop.needMore(40)).toBe("You need 40 more cookies");
    expect(shop.balance(0)).toBe("You have 0 cookies");
    expect(charactersCopy.items.priceTag(1)).toBe("1 cookie");
    expect(charactersCopy.items.priceTag(10000)).toBe("10,000 cookies");
    expect(shop.priceTag(1)).toBe("1 cookie");
    expect(shop.unlockLabel("Hat", 1)).toBe("Unlock Hat for 1 cookie");
  });

  it("kudos and ranking", () => {
    expect(kudosCopy.earns("Lan", 1)).toBe("Lan gets 1 cookie.");
    expect(kudosCopy.earns("Lan", 5)).toBe("Lan gets 5 cookies.");
    expect(kudosCopy.refusals.pair("Lan", 1)).toContain("limit of 1 send.");
    expect(kudosCopy.refusals.pair("Lan", 2)).toContain("limit of 2 sends.");
    expect(kudosCopy.budget(2, 3)).toBe("Sends left this week: 2 of 3.");
    expect(kudosCopy.sentList.showing(1)).toBe("Showing 1 cookie you sent.");
    expect(kudosCopy.sentList.showing(2)).toBe("Showing 2 cookies you sent.");
    expect(rankingCopy.points(0)).toBe("0 cookies");
    expect(rankingCopy.points(1)).toBe("1 cookie");
    expect(rankingCopy.yourRank(3, 2)).toBe("Your rank: 3 · 2 cookies");
  });

  it("gift copy singular/plural", () => {
    const g = pointsCopy.gift;
    expect(g.confirm(1, "An")).toBe("Give 1 cookie to An?");
    expect(g.confirm(20, "An")).toBe("Give 20 cookies to An?");
    expect(g.give(1)).toBe("Give 1 cookie");
    expect(g.give(2)).toBe("Give 2 cookies");
    expect(g.sent(1, "An")).toBe("You gave 1 cookie to An.");
    expect(g.balance(0)).toBe("Your balance: 0 cookies.");
    expect(g.balance(1)).toBe("Your balance: 1 cookie.");
    expect(g.refusals.overBalance(1)).toBe("You have only 1 cookie.");
    expect(g.refusals.overBalance(0)).toBe("You have only 0 cookies.");
    expect(g.refusals.overBalance(2)).toBe("You have only 2 cookies.");
  });

  it("points and missions", () => {
    expect(pointsCopy.history.minus(1)).toBe("minus 1 cookie");
    expect(pointsCopy.history.plus(2)).toBe("plus 2 cookies");
    expect(pointsCopy.history.reverseLabel(1, "Grant", "9 Dec 2026")).toBe(
      "Reverse 1 cookie, Grant, 9 Dec 2026",
    );
    expect(pointsCopy.grant.notice(1, "Lan")).toBe("Granted 1 cookie to Lan.");
    expect(pointsCopy.grant.notice(0, "Lan")).toBe("Granted 0 cookies to Lan.");
    expect(pointsCopy.refusals.weekly(1)).toContain("1 cookie left");
    expect(pointsCopy.refusals.weekly(0)).toContain("0 cookies left");
    expect(pointsCopy.refusals.perGrant(1)).toBe("A single grant can be at most 1 cookie.");
    expect(pointsCopy.crossOrg.total(1250)).toBe("All my orgs: 1,250 cookies earned");
    expect(pointsCopy.grant.managerSummary(250, 1, 1)).toBe(
      "Remaining this week: 250 of 1 cookie. Up to 1 cookie per grant.",
    );
    expect(missionsCopy.card.reward(1)).toBe("+1 cookie");
    expect(missionsCopy.card.reward(50)).toBe("+50 cookies");
    expect(missionsCopy.card.reward(-3)).toBe("−3 cookies");
  });
});
