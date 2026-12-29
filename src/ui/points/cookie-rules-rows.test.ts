import { describe, expect, it } from "vitest";
import { toPublicSettings, type PointsPublicSettings } from "@/lib/points/history";
import { POINTS_DEFAULTS, type PointsSettings } from "@/lib/points/settings";
import { TUG_FEE } from "@/lib/tug/rules";
import {
  battleRule,
  buildCookieRules,
  type CookieRules,
  tugRule,
  xidachRule,
} from "./cookie-rules-rows";
import { readPublicSettings } from "./points-member-api";

const base: PointsPublicSettings = {
  ...toPublicSettings(POINTS_DEFAULTS),
  enabled: true,
  checkinOn: true,
  checkinPoints: 2,
  checkinEarlyOn: true,
  checkinEarlyPoints: 5,
  deviceReturnOnTimeOn: true,
  deviceReturnOnTimePoints: 5,
  profileCompleteOn: true,
  profileCompletePoints: 5,
  checkinCutoffMinutes: 540,
  kudosPoints: 5,
  kudosWeeklyBudget: 3,
  kudosPairLimit: 2,
  musicUploadPrice: 1,
  musicQueuePrice: 1,
  musicSkipPrice: 2,
};
const build = (
  over: Partial<PointsPublicSettings> = {},
  missions: { count: number; more: boolean } | null = { count: 2, more: false },
  items: { price: number | null; hidden: boolean }[] | null = [],
): CookieRules => buildCookieRules({ ...base, ...over }, missions, items) as CookieRules;
const earnKeys = (r: CookieRules) => r.earn.map((x) => x.key);
const row = (r: CookieRules, key: string) =>
  [...r.earn, ...r.costs].find((x) => x.key === key) as CookieRules["earn"][number];

describe("buildCookieRules", () => {
  it("enabled false → null", () => {
    expect(buildCookieRules({ ...base, enabled: false }, null, null)).toBeNull();
  });

  it("each auto rule on/off", () => {
    const all = build();
    expect(earnKeys(all)).toEqual([
      "checkin",
      "checkin_early",
      "device_return",
      "profile",
      "kudos",
      "gift_received",
      "missions",
      "grants",
    ]);
    expect(row(all, "checkin").amount).toEqual({ kind: "reward", n: 2 });
    expect(earnKeys(build({ checkinOn: false }))).not.toContain("checkin");
    expect(earnKeys(build({ checkinEarlyOn: false }))).not.toContain("checkin_early");
    expect(earnKeys(build({ deviceReturnOnTimeOn: false }))).not.toContain("device_return");
    expect(earnKeys(build({ profileCompleteOn: false }))).not.toContain("profile");
  });

  it("early alone: no 'on top of' line; both on: 'on top of the first check-in'", () => {
    const both = row(build(), "checkin_early").details.join(" ");
    expect(both).toContain("On top of the first check-in");
    expect(both).toContain("honour system");
    const alone = row(build({ checkinOn: false }), "checkin_early").details.join(" ");
    expect(alone).not.toContain("On top of");
    expect(alone).toContain("honour system");
  });

  it("cutoff formatting", () => {
    const label = (m: number) => row(build({ checkinCutoffMinutes: m }), "checkin_early").label;
    expect(label(540)).toBe("First check-in of the day before 09:00 (UTC+7)");
    expect(label(0)).toContain("before 00:00 (UTC+7)");
    expect(label(1425)).toContain("before 23:45 (UTC+7)");
  });

  it("no auto rule on → earnEmpty true, Send a cookie, Missions and Grants still listed", () => {
    const r = build({
      checkinOn: false,
      checkinEarlyOn: false,
      deviceReturnOnTimeOn: false,
      profileCompleteOn: false,
    });
    expect(r.earnEmpty).toBe(true);
    expect(earnKeys(r)).toEqual(["kudos", "gift_received", "missions", "grants"]);
    expect(build().earnEmpty).toBe(false);
  });

  it("Send a cookie hidden when kudosWeeklyBudget is 0 or kudosPoints is 0", () => {
    expect(earnKeys(build({ kudosWeeklyBudget: 0 }))).not.toContain("kudos");
    expect(earnKeys(build({ kudosPoints: 0 }))).not.toContain("kudos");
  });

  it("Send a cookie limits: singular/plural", () => {
    const one = row(build({ kudosWeeklyBudget: 1, kudosPairLimit: 1 }), "kudos").details;
    expect(one[0]).toContain("1 time per week");
    expect(one[1]).toContain("1 send per week");
    const many = row(build({ kudosWeeklyBudget: 3, kudosPairLimit: 2 }), "kudos").details;
    expect(many[0]).toContain("3 times per week");
    expect(many[1]).toContain("2 sends per week");
  });

  it("missions count", () => {
    const line = (m: { count: number; more: boolean } | null) =>
      row(build({}, m), "missions").details;
    expect(line({ count: 0, more: false })).toContain("No open missions right now");
    expect(line({ count: 1, more: false })).toContain("1 open mission");
    expect(line({ count: 7, more: false })).toContain("7 open missions");
    expect(line({ count: 20, more: true })).toContain("More than 20 open missions");
    expect(line(null)).toEqual(["The reward is set per mission."]);
    expect(row(build({}, null), "missions").link?.href).toBe("/missions");
  });

  it("price 0 → free", () => {
    const r = build({ musicUploadPrice: 0, musicQueuePrice: 0, musicSkipPrice: 0 });
    expect(row(r, "queue").amount).toEqual({ kind: "free" });
    expect(row(r, "upload").amount).toEqual({ kind: "free" });
    expect(row(r, "skip").amount).toEqual({ kind: "free" });
    expect(row(r, "skip_own").amount).toEqual({ kind: "free" });
    expect(row(r, "upload").details).toEqual([]);
    const paid = build();
    expect(row(paid, "upload").amount).toEqual({ kind: "price", n: 2 });
    expect(row(paid, "upload").details).toEqual(["Upload 1 cookie + queue 1 cookie"]);
    expect(row(paid, "skip").amount).toEqual({ kind: "price", n: 2 });
  });

  it("refund lines match the running rules", () => {
    expect(build().refunds).toEqual([
      "If someone else skips your track, you get back half of what you paid to queue it, rounded up.",
      "If your track is removed before it plays (by an Admin, the track removed, the room closed, or the day ends), you get back all you paid to queue it.",
      "If it is removed or the day ends while it plays, you get back half of what you paid to queue it, rounded up.",
      "A server restart clears the queue without a refund.",
      "The upload price is not refunded.",
    ]);
    expect(build({ musicQueuePrice: 0, musicUploadPrice: 0 }).refunds).toEqual([]);
    expect(build({ musicQueuePrice: 0 }).refunds).toEqual(["The upload price is not refunded."]);
    expect(build({ musicUploadPrice: 0 }).refunds).toHaveLength(4);
  });

  it("wardrobe summary", () => {
    const shop = (items: { price: number | null; hidden: boolean }[] | null) =>
      row(build({}, null, items), "shop");
    const mixed = shop([
      { price: 5, hidden: false },
      { price: 50, hidden: false },
      { price: 999, hidden: true },
      { price: null, hidden: false },
      { price: 0, hidden: false },
    ]);
    expect(mixed.amount).toEqual({ kind: "range", min: 5, max: 50 });
    expect(mixed.details).toContain("2 priced items");
    expect(mixed.details).toContain("Unlocks are permanent and final.");
    expect(mixed.link?.href).toBe("/portal");
    expect(shop([{ price: 7, hidden: false }]).amount).toEqual({ kind: "range", min: 7, max: 7 });
    expect(shop([{ price: 7, hidden: false }]).details).toContain("1 priced item");
    const none = shop([{ price: null, hidden: false }]);
    expect(none.amount).toEqual({ kind: "free" });
    expect(none.details).toContain("All wardrobe items are free.");
    const failed = shop(null);
    expect(failed.amount).toBeNull();
    expect(failed.link).toBeDefined();
  });

  it("fair play lines", () => {
    expect(build().fairPlay).toHaveLength(3);
    expect(build().fairPlay[1]).toBe("Cookies cannot be bought, sold or turned into money.");
  });

  it("lists cookie gifts: an earn row and a cost row, both without an amount", () => {
    const r = build();
    expect(row(r, "gift_received")).toMatchObject({
      label: "A colleague gives you some of their cookies",
      amount: null,
    });
    expect(r.costs.map((x) => x.key)).toContain("gift");
    expect(r.costs.find((x) => x.key === "gift")).toMatchObject({
      label: "Give cookies to a colleague",
      details: ["Any amount up to your balance, with an optional message."],
      amount: null,
    });
    expect(earnKeys(build({ kudosWeeklyBudget: 0 }))).toContain("gift_received");
  });

  it("no grant limit in the output", () => {
    const leaky = {
      ...POINTS_DEFAULTS,
      enabled: true,
      managerGrantCap: 777,
      managerWeeklyBudget: 778,
      adminGrantCap: 779,
    } satisfies PointsSettings;
    const s = readPublicSettings(leaky) as PointsPublicSettings;
    const out = JSON.stringify(buildCookieRules(s, { count: 1, more: false }, []));
    for (const n of ["777", "778", "779"]) expect(out).not.toContain(n);
  });
});

describe("lottery row (OQ-276)", () => {
  const lot = { intervalMinutes: 360, ticketPrice: 10 };
  const costKeys = (r: CookieRules) => r.costs.map((x) => x.key);
  it("present with price and interval when on; absent when off or unknown", () => {
    const on = buildCookieRules(base, null, [], lot) as CookieRules;
    const r = on.costs.find((x) => x.key === "lottery")!;
    expect(r.amount).toEqual({ kind: "price", n: 10 });
    expect(r.details.join(" ")).toContain("A draw every 6 hours");
    expect(r.details.join(" ")).toContain("not earnings");
    // No 2-digit prize given (older payload): the jackpot clause alone.
    expect(r.details.join(" ")).toContain("share the jackpot.");
    expect(r.details.join(" ")).not.toContain("match exactly 2");
    const two = (
      buildCookieRules(base, null, [], { ...lot, twoDigitPrize: 100 }) as CookieRules
    ).costs
      .find((x) => x.key === "lottery")!
      .details.join(" ");
    expect(two).toContain(
      "Match all 3 digits in any order to share the jackpot; match exactly 2 to win 100 cookies.",
    );
    const text = (intervalMinutes: number) =>
      (buildCookieRules(base, null, [], { ...lot, intervalMinutes }) as CookieRules).costs
        .find((x) => x.key === "lottery")!
        .details.join(" ");
    expect(text(90)).toContain("A draw every 90 minutes");
    expect(text(1)).toContain("A draw every minute");
    expect(costKeys(buildCookieRules(base, null, [], null) as CookieRules)).not.toContain(
      "lottery",
    );
    expect(costKeys(buildCookieRules(base, null, []) as CookieRules)).not.toContain("lottery");
  });
});

describe("pet battle row (PTS-13, D236)", () => {
  const rules = (maxStake: number, dailyStakeCap: number, over = {}) =>
    buildCookieRules({ ...base, ...over }, null, [], null, { maxStake, dailyStakeCap });

  it("on: text, range 1 to the highest stake, daily cap", () => {
    expect(row(rules(20, 50)!, "battle")).toEqual({
      key: "battle",
      label: "Battle another member's pet at an arena",
      details: [
        "Both stake the same, 1 to 20 cookies, and the winner takes both stakes; a draw returns them.",
        "You can stake up to 50 cookies a day (UTC+7).",
      ],
      amount: { kind: "range", min: 1, max: 20 },
    });
  });

  it("highest stake 1 reads '1 cookie'", () => {
    expect(row(rules(1, 1)!, "battle").details).toEqual([
      "Both stake the same, 1 cookie, and the winner takes both stakes; a draw returns them.",
      "You can stake up to 1 cookie a day (UTC+7).",
    ]);
  });

  it("no rule: no row; cookies off: no page", () => {
    expect(build().costs.map((r) => r.key)).not.toContain("battle");
    expect(rules(20, 50, { enabled: false })).toBeNull();
  });

  it("battleRule is null while battles or cookies are off", () => {
    const view = {
      settings: { enabled: true, maxStake: 20, dailyStakeCap: 50 },
      pointsOn: true,
      arenas: [],
    };
    expect(battleRule(view)).toEqual({ maxStake: 20, dailyStakeCap: 50 });
    expect(battleRule({ ...view, pointsOn: false })).toBeNull();
    expect(battleRule({ ...view, settings: { ...view.settings, enabled: false } })).toBeNull();
  });
});

describe("xì dách row (PTS-13, GAM-17)", () => {
  const rules = (on?: boolean) => buildCookieRules(base, null, [], null, null, on) as CookieRules;

  it("says who the banker is, what hands pay, what is held and that a tie moves nothing", () => {
    expect(row(rules(true), "xidach")).toEqual({
      key: "xidach",
      label: "Play a round of xì dách at a table",
      details: [
        "The member who opens a round is the banker and sets the bet range. Everyone else plays against the banker.",
        "A winning hand pays 1 × the bet; ngũ linh, xì dách and xì bàng pay 2 × the bet. The same applies when the banker wins.",
        "2 × your bet is held until the round ends. That is the most you can lose. The banker's bank is held too.",
        "A tie moves nothing.",
      ],
      amount: null,
    });
  });

  it("is absent by default, and there is no page with cookies off", () => {
    for (const r of [rules(), rules(false)])
      expect(r.costs.map((x) => x.key)).not.toContain("xidach");
    expect(buildCookieRules({ ...base, enabled: false }, null, [], null, null, true)).toBeNull();
  });

  it("shows only while the game and cookies are on", () => {
    expect(xidachRule({ enabled: true, pointsOn: true })).toBe(true);
    expect(xidachRule({ enabled: false, pointsOn: true })).toBe(false);
    expect(xidachRule({ enabled: true, pointsOn: false })).toBe(false);
  });
});

describe("tug-of-war row (PTS-13, GAM-22)", () => {
  const rules = (on?: boolean) =>
    buildCookieRules(base, null, [], null, null, false, on) as CookieRules;

  it("shows the fee, the five rewards and that each opponent pays once a week", () => {
    expect(TUG_FEE).toBe(50);
    expect(row(rules(true), "tug")).toEqual({
      key: "tug",
      label: "Play a match on a tug-of-war machine",
      details: [
        "A win pays: Sleepy cat 50 cookies, Buffalo 100 cookies, Monkey 200 cookies, Elephant 300 cookies, Dragon 500 cookies.",
        "Each opponent pays once a week (Monday to Sunday, UTC+7).",
      ],
      amount: { kind: "price", n: TUG_FEE },
    });
  });

  it("is absent by default, and there is no page with cookies off", () => {
    for (const r of [rules(), rules(false)]) expect(r.costs.map((x) => x.key)).not.toContain("tug");
    expect(
      buildCookieRules({ ...base, enabled: false }, null, [], null, null, false, true),
    ).toBeNull();
  });

  it("shows only while the game and cookies are on, also during the event ranking", () => {
    const view = { enabled: true, pointsOn: true, eventRunning: false, rooms: [] };
    expect(tugRule(view)).toBe(true);
    expect(tugRule({ ...view, eventRunning: true })).toBe(true);
    expect(tugRule({ ...view, enabled: false })).toBe(false);
    expect(tugRule({ ...view, pointsOn: false })).toBe(false);
  });
});
