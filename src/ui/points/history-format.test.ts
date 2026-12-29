import { describe, expect, it } from "vitest";
import { POINTS_SOURCES } from "@/lib/points/sources";
import {
  amountSpoken,
  amountText,
  canReverse,
  formatDayMonth,
  formatMonth,
  formatPoints,
  formatPointsDate,
  granterText,
  entryLabel,
  sourceLabel,
} from "./history-format";

describe("formatDayMonth", () => {
  it("formats day and short month, and leaves malformed input", () => {
    expect(formatDayMonth("2026-12-10")).toBe("10 Dec");
    expect(formatDayMonth("2027-01-01")).toBe("1 Jan");
    expect(formatDayMonth("nope")).toBe("nope");
    expect(formatDayMonth("2026-13-01")).toBe("2026-13-01");
  });
});

describe("formatPointsDate", () => {
  it("formats a UTC+7 date string without Date or Intl time zones", () => {
    const old = process.env.TZ;
    for (const tz of ["UTC", "Asia/Ho_Chi_Minh"]) {
      process.env.TZ = tz;
      expect(formatPointsDate("2026-12-09")).toBe("9 Dec 2026");
      expect(formatPointsDate("2026-12-01")).toBe("1 Dec 2026");
      expect(formatPointsDate("2028-02-29")).toBe("29 Feb 2028");
    }
    process.env.TZ = old;
    expect(formatPointsDate("nope")).toBe("nope");
    expect(formatPointsDate("2026-13-01")).toBe("2026-13-01");
  });
});

describe("numbers", () => {
  it("formats months and points with U+2212 for negatives", () => {
    expect(formatMonth("2026-12")).toBe("Dec 2026");
    expect(formatPoints(1250)).toBe("1,250");
    expect(formatPoints(-15)).toBe("−15");
    expect(amountText(20)).toBe("+20");
    expect(amountText(-15)).toBe("−15");
    expect(amountSpoken(20)).toBe("plus 20 cookies");
    expect(amountSpoken(-1)).toBe("minus 1 cookie");
  });
});

describe("labels", () => {
  it("every source has a label", () => {
    for (const s of POINTS_SOURCES) expect(sourceLabel(s).length).toBeGreaterThan(0);
  });

  it("every known source has its own label (not Other)", () => {
    for (const s of POINTS_SOURCES) expect(sourceLabel(s)).not.toBe("Other");
  });

  it("an unknown source gets the Other label", () => {
    expect(sourceLabel("future_source" as never)).toBe("Other");
  });

  it("granterText names the granter only for grants and missions (kudos use entryLabel)", () => {
    const lan = { displayName: "Lan" };
    expect(granterText({ source: "grant", actor: lan }, true)).toBe("From the system");
    expect(granterText({ source: "grant", actor: lan })).toBe("From Lan");
    expect(granterText({ source: "grant", actor: { displayName: null } })).toBe(
      "From an administrator",
    );
    expect(granterText({ source: "grant", actor: null })).toBeNull();
    expect(granterText({ source: "mission", actor: lan })).toBe("From Lan");
    expect(granterText({ source: "kudos", actor: lan })).toBeNull();
    expect(granterText({ source: "grant", actor: { displayName: null } }, true)).toBe(
      "From the system",
    );
    expect(granterText({ source: "grant", actor: null }, true)).toBe("From the system");
    expect(granterText({ source: "mission", actor: { displayName: null } })).toBe(
      "From an administrator",
    );
    for (const s of [
      "checkin",
      "checkin_early",
      "device_return_on_time",
      "profile_complete",
      "purchase",
      "reversal",
      "music_upload",
      "music_queue",
      "music_skip",
      "music_refund",
    ] as const) {
      expect(granterText({ source: s, actor: lan })).toBeNull();
    }
  });

  it("canReverse refuses purchases, reversals, reversed and non-positive rows", () => {
    const row = { source: "grant", amount: 20, reversed: false } as const;
    expect(canReverse(row)).toBe(true);
    expect(canReverse({ ...row, source: "checkin" })).toBe(true);
    expect(canReverse({ ...row, source: "checkin_early" })).toBe(true);
    expect(canReverse({ ...row, source: "mission" })).toBe(true);
    expect(canReverse({ ...row, source: "purchase" })).toBe(false);
    expect(canReverse({ ...row, source: "reversal" })).toBe(false);
    for (const source of ["music_upload", "music_queue", "music_skip", "music_refund"] as const) {
      expect(canReverse({ ...row, source })).toBe(false);
      expect(canReverse({ ...row, source, amount: 1 })).toBe(false);
    }
    expect(canReverse({ ...row, reversed: true })).toBe(false);
    expect(canReverse({ ...row, amount: 0 })).toBe(false);
    expect(canReverse({ ...row, amount: -5 })).toBe(false);
  });
});

describe("entryLabel", () => {
  it("kudos rows read Cookie from <name>; a null name falls back; other sources use sourceLabel", () => {
    expect(entryLabel({ source: "kudos", actor: { displayName: "Lan" } })).toBe("Cookie from Lan");
    expect(entryLabel({ source: "kudos", actor: { displayName: null } })).toBe(
      "Cookie from a colleague",
    );
    expect(entryLabel({ source: "kudos", actor: null })).toBe("Cookie from a colleague");
    expect(entryLabel({ source: "grant", actor: { displayName: "Lan" } })).toBe("Grant");
    expect(sourceLabel("checkin")).toBe("First check-in");
    expect(sourceLabel("checkin_early")).toBe("Early check-in bonus");
  });
});

describe("entryLabel gift (PTS-16)", () => {
  const gift = (displayName: string | null) => ({ member: { id: "m", displayName } });
  it("gift rows name the other member; a null name or no gift falls back", () => {
    expect(entryLabel({ source: "gift_sent", actor: null, gift: gift("An") })).toBe("Gift to An");
    expect(entryLabel({ source: "gift_received", actor: null, gift: gift("Lan") })).toBe(
      "Gift from Lan",
    );
    expect(entryLabel({ source: "gift_sent", actor: null, gift: gift(null) })).toBe(
      "Cookies given",
    );
    expect(entryLabel({ source: "gift_received", actor: null })).toBe("Cookies received");
  });
});

describe("event hold rows (D242)", () => {
  it("both labels; neither row can be reversed", () => {
    expect(entryLabel({ source: "event_hold", actor: { displayName: "Lan" } })).toBe(
      "Held for the event",
    );
    expect(entryLabel({ source: "event_return", actor: null })).toBe("Returned after the event");
    expect(canReverse({ source: "event_return", amount: 20, reversed: false })).toBe(false);
    expect(canReverse({ source: "event_hold", amount: -20, reversed: false })).toBe(false);
  });
});

describe("entryLabel lottery", () => {
  const actor = null;
  it("prize rows name their parts (PTS-05, D219); bad or missing fields fall back to the plain label", () => {
    const prize = (amount: number, jackpotShare: number | null, twoDigitCount: number | null) =>
      entryLabel({
        source: "lottery_prize",
        actor,
        amount,
        lottery: { drawNo: 12, number: null, jackpotShare, twoDigitCount },
      });
    expect(prize(1534, 1234, 3)).toBe(
      "SiLoteri prize \u00b7 draw #12 (jackpot 1,234 + 2 digits \u00d7 3 tickets 300)",
    );
    expect(prize(300, 0, 3)).toBe("SiLoteri prize \u00b7 draw #12 (2 digits \u00d7 3 tickets)");
    expect(prize(100, 0, 1)).toBe("SiLoteri prize \u00b7 draw #12 (2 digits \u00d7 1 ticket)");
    expect(prize(1234, 1234, 0)).toBe("SiLoteri prize \u00b7 draw #12");
    expect(prize(300, null, null)).toBe("SiLoteri prize \u00b7 draw #12");
    expect(prize(300, 300, 3)).toBe("SiLoteri prize \u00b7 draw #12");
  });
  it("ticket, prize, and the fallback with no draw info", () => {
    expect(
      entryLabel({ source: "lottery_ticket", actor, lottery: { drawNo: 12, number: "472" } }),
    ).toBe("SiLoteri ticket 472 \u00b7 draw #12");
    expect(
      entryLabel({ source: "lottery_prize", actor, lottery: { drawNo: 12, number: null } }),
    ).toBe("SiLoteri prize \u00b7 draw #12");
    expect(entryLabel({ source: "lottery_ticket", actor, lottery: null })).toBe("SiLoteri ticket");
    expect(entryLabel({ source: "lottery_prize", actor })).toBe("SiLoteri prize");
    expect(
      entryLabel({ source: "lottery_ticket", actor, lottery: { drawNo: 12, number: null } }),
    ).toBe("SiLoteri ticket");
  });
});

describe("entryLabel xì dách (GAM-17)", () => {
  it.each([
    ["xidach_hold", "Xì dách held"],
    ["xidach_return", "Xì dách returned"],
  ] as const)("%s shows its source label", (source, label) => {
    expect(entryLabel({ source, actor: null })).toBe(label);
  });
});

describe("entryLabel xì dách with its round (GAM-17)", () => {
  type Other = [string | null, number | null];
  const label = (
    source: "xidach_hold" | "xidach_return",
    role: "banker" | "player",
    amount: number,
    ...others: Other[]
  ) =>
    entryLabel({
      source,
      actor: null,
      amount,
      xidach: { role, others: others.map(([displayName, n]) => ({ displayName, amount: n })) },
    });
  const hold = "Xì dách held";
  const back = "Xì dách returned";

  it("a player: the banker while running, the result when finished", () => {
    expect(label("xidach_hold", "player", -40, ["Lan", null])).toBe(`${hold} · banker Lan`);
    expect(label("xidach_hold", "player", -40, ["Lan", 20])).toBe(`${hold} · banker Lan`);
    expect(label("xidach_return", "player", 60, ["Lan", 20])).toBe(`${back} · won 20 from Lan`);
    expect(label("xidach_return", "player", 20, ["Lan", -20])).toBe(`${back} · lost 20 to Lan`);
    expect(label("xidach_return", "player", 40, ["Lan", 0])).toBe(`${back} · tie with Lan`);
  });

  it("a player who got nothing back reads it on the hold", () => {
    expect(label("xidach_hold", "player", -40, ["Lan", -40])).toBe(
      `${hold} · banker Lan · lost 40`,
    );
  });

  it("a banker: the players while running, each result when finished", () => {
    const names: Other[] = [
      ["Lan", null],
      ["Huệ", null],
      ["Minh", null],
    ];
    expect(label("xidach_hold", "banker", -100, ...names)).toBe(
      `${hold} · as banker · with Lan, Huệ, Minh`,
    );
    const results: Other[] = [
      ["Lan", -20],
      ["Huệ", 40],
      ["Minh", 0],
    ];
    expect(label("xidach_hold", "banker", -100, ...results)).toBe(
      `${hold} · as banker · with Lan, Huệ, Minh`,
    );
    expect(label("xidach_return", "banker", 120, ...results)).toBe(
      `${back} · as banker · lost 20 to Lan, won 40 from Huệ, tie with Minh`,
    );
  });

  it("a banker with nobody at the table: held, then no bets", () => {
    expect(label("xidach_hold", "banker", -100)).toBe(`${hold} · as banker`);
    expect(label("xidach_return", "banker", 100)).toBe(`${back} · no bets`);
  });

  it("a banker who lost the whole bank reads it on the hold", () => {
    expect(label("xidach_hold", "banker", -100, ["Lan", -40], ["Huệ", -60])).toBe(
      `${hold} · as banker · lost 40 to Lan, lost 60 to Huệ`,
    );
  });

  it("six players, a full Vietnamese name, no name and a large number", () => {
    const six: Other[] = ["An", "Bình", "Chi", "Đặng Thị Huệ", null, "Giang"].map((n) => [n, null]);
    expect(label("xidach_hold", "banker", -100, ...six)).toBe(
      `${hold} · as banker · with An, Bình, Chi, Đặng Thị Huệ, a colleague, Giang`,
    );
    expect(label("xidach_return", "player", 3702, [null, 1234])).toBe(
      `${back} · won 1,234 from a colleague`,
    );
  });

  it("can never be reversed", () => {
    for (const source of ["xidach_hold", "xidach_return"] as const) {
      expect(canReverse({ source, amount: 40, reversed: false })).toBe(false);
    }
  });
});

describe("entryLabel tug-of-war (GAM-22)", () => {
  it.each([
    ["tug_play", "Tug-of-war play"],
    ["tug_reward", "Tug-of-war won"],
  ] as const)("%s shows its source label without an opponent", (source, label) => {
    expect(entryLabel({ source, actor: null })).toBe(label);
  });

  it.each([
    ["cat", "Sleepy cat"],
    ["buffalo", "Buffalo"],
    ["monkey", "Monkey"],
    ["elephant", "Elephant"],
    ["dragon", "Dragon"],
  ] as const)("names the opponent %s", (opponent, name) => {
    const item = { actor: null, tug: { opponent } };
    expect(entryLabel({ ...item, source: "tug_play" })).toBe(`Tug-of-war play · ${name}`);
    expect(entryLabel({ ...item, source: "tug_reward" })).toBe(`Tug-of-war won · ${name}`);
  });

  it("can never be reversed", () => {
    for (const source of ["tug_play", "tug_reward"] as const) {
      expect(canReverse({ source, amount: 100, reversed: false })).toBe(false);
    }
  });
});

describe("entryLabel pet battle (GAM-12)", () => {
  const rows = [
    ["battle_stake", "Pet battle stake", -10],
    ["battle_payout", "Pet battle won", 20],
    ["battle_refund", "Pet battle returned", 10],
  ] as const;
  const battle = (displayName: string | null) => ({ opponent: { id: "m", displayName } });

  it("battle labels: the opponent's name, else the source label", () => {
    for (const [source, label] of rows) {
      const item = { source, actor: null };
      expect(entryLabel({ ...item, battle: battle("Lan") })).toBe(`${label} · vs Lan`);
      expect(entryLabel({ ...item, battle: battle("Đặng Thị Huệ") })).toBe(
        `${label} · vs Đặng Thị Huệ`,
      );
      expect(entryLabel({ ...item, battle: battle(null) })).toBe(label);
      expect(entryLabel(item)).toBe(label);
    }
  });

  it("battle rows are never reversible", () => {
    for (const [source, , amount] of rows) {
      expect(canReverse({ source, amount, reversed: false })).toBe(false);
      expect(canReverse({ source, amount: 1, reversed: false })).toBe(false);
    }
  });
});
