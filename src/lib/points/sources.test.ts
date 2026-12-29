import { readdirSync, readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import {
  EARNING_SOURCES,
  NEGATIVE_SOURCES,
  NOT_EARNED_SOURCES,
  NOT_REVERSIBLE_SOURCES,
  POINTS_SOURCES,
  SPEND_SOURCES,
  isNotReversible,
} from "./sources";

const DIR = "db/migrations";
const files = readdirSync(DIR)
  .filter((f) => f.endsWith(".sql"))
  .sort();

/** The text of the latest migration (by name) that contains `marker`. */
function latest(marker: string): string {
  for (const f of [...files].reverse()) {
    const sql = readFileSync(`${DIR}/${f}`, "utf8");
    if (sql.includes(marker)) return sql;
  }
  throw new Error(`no migration defines ${marker}`);
}

const literals = (list: string) => [...list.matchAll(/'([a-z_]+)'/g)].map((x) => x[1]);
const sorted = (a: readonly string[]) => [...a].sort();

describe("points sources", () => {
  it("POINTS_SOURCES equals the list in the latest points_ledger_source_check", () => {
    const sql = latest("points_ledger_source_check check (source in (");
    const m = /points_ledger_source_check check \(source in \(([^)]*)\)/.exec(sql);
    expect(m).not.toBeNull();
    expect(literals(m![1])).toEqual([...POINTS_SOURCES]);
  });

  it("NEGATIVE_SOURCES equals the negative list in the latest points_ledger_sign_check", () => {
    const sql = latest("points_ledger_sign_check check (");
    const m = /points_ledger_sign_check check \(\s*\(source in \(([^)]*)\)/.exec(sql);
    expect(m).not.toBeNull();
    expect(sorted(literals(m![1]))).toEqual(sorted(NEGATIVE_SOURCES));
  });

  it("NOT_REVERSIBLE_SOURCES equals the trigger's refused list in the latest points_ledger_before_insert", () => {
    const sql = latest("function points_ledger_before_insert()");
    const m = /r\.source in \(([^)]*)\)/.exec(sql);
    expect(m).not.toBeNull();
    expect(sorted(literals(m![1]))).toEqual(sorted(NOT_REVERSIBLE_SOURCES));
  });

  it("EARNING_SOURCES and NOT_EARNED_SOURCES partition POINTS_SOURCES", () => {
    for (const s of EARNING_SOURCES) expect(NOT_EARNED_SOURCES).not.toContain(s);
    expect(sorted([...EARNING_SOURCES, ...NOT_EARNED_SOURCES])).toEqual(sorted(POINTS_SOURCES));
    for (const s of ["reversal", "checkin", "grant"] as const) expect(EARNING_SOURCES).toContain(s);
    for (const s of [
      "purchase",
      "music_upload",
      "music_queue",
      "music_skip",
      "music_refund",
      "lottery_ticket",
      "lottery_prize",
      "gift_sent",
    ] as const) {
      expect(EARNING_SOURCES).not.toContain(s);
    }
    expect(EARNING_SOURCES).toContain("gift_received");
  });

  it("SPEND_SOURCES are purchase, the three negative music sources, lottery_ticket, gift_sent and tug_play; music_refund and lottery_prize are not-earned but not spends", () => {
    expect(sorted(SPEND_SOURCES)).toEqual(
      sorted([
        "purchase",
        "music_upload",
        "music_queue",
        "music_skip",
        "lottery_ticket",
        "gift_sent",
        "tug_play",
      ]),
    );
    expect(NOT_EARNED_SOURCES).toContain("music_refund");
    expect(NOT_EARNED_SOURCES).toContain("lottery_prize");
    for (const s of ["music_refund", "lottery_prize"] as const) {
      expect(SPEND_SOURCES).not.toContain(s);
      expect(NEGATIVE_SOURCES).not.toContain(s);
    }
  });

  it("isNotReversible: reversal, purchase, all music sources and both lottery sources; grant, checkin, kudos are reversible", () => {
    for (const s of [
      "reversal",
      "purchase",
      "music_upload",
      "music_queue",
      "music_skip",
      "music_refund",
      "lottery_ticket",
      "lottery_prize",
      "gift_sent",
    ]) {
      expect(isNotReversible(s)).toBe(true);
    }
    for (const s of ["grant", "checkin", "kudos", "gift_received"])
      expect(isNotReversible(s)).toBe(false);
  });

  it("SIM-260: the battle sources are not earned, not reversible and not spends; only battle_stake is negative", () => {
    for (const s of ["battle_stake", "battle_payout", "battle_refund"] as const) {
      expect(NOT_EARNED_SOURCES).toContain(s);
      expect(EARNING_SOURCES).not.toContain(s);
      expect(SPEND_SOURCES).not.toContain(s);
      expect(isNotReversible(s)).toBe(true);
    }
    expect(NEGATIVE_SOURCES).toContain("battle_stake");
    expect(NEGATIVE_SOURCES).not.toContain("battle_payout");
    expect(NEGATIVE_SOURCES).not.toContain("battle_refund");
  });

  it("SIM-269: the event hold sources are not earned, not reversible and not spends; only event_hold is negative", () => {
    for (const s of ["event_hold", "event_return"] as const) {
      expect(NOT_EARNED_SOURCES).toContain(s);
      expect(EARNING_SOURCES).not.toContain(s);
      expect(SPEND_SOURCES).not.toContain(s);
      expect(isNotReversible(s)).toBe(true);
    }
    expect(NEGATIVE_SOURCES).toContain("event_hold");
    expect(NEGATIVE_SOURCES).not.toContain("event_return");
  });

  it("SIM-280: the xì dách sources are not earned, not reversible and not spends; only xidach_hold is negative", () => {
    for (const s of ["xidach_hold", "xidach_return"] as const) {
      expect(NOT_EARNED_SOURCES).toContain(s);
      expect(EARNING_SOURCES).not.toContain(s);
      expect(SPEND_SOURCES).not.toContain(s);
      expect(isNotReversible(s)).toBe(true);
    }
    expect(NEGATIVE_SOURCES).toContain("xidach_hold");
    expect(NEGATIVE_SOURCES).not.toContain("xidach_return");
  });

  it("SIM-290: the tug-of-war sources are not earned and not reversible; only tug_play is negative and a spend", () => {
    for (const s of ["tug_play", "tug_reward"] as const) {
      expect(NOT_EARNED_SOURCES).toContain(s);
      expect(EARNING_SOURCES).not.toContain(s);
      expect(isNotReversible(s)).toBe(true);
    }
    expect(SPEND_SOURCES).toContain("tug_play");
    expect(NEGATIVE_SOURCES).toContain("tug_play");
    expect(SPEND_SOURCES).not.toContain("tug_reward");
    expect(NEGATIVE_SOURCES).not.toContain("tug_reward");
  });

  it("every source name is a safe SQL literal", () => {
    for (const s of POINTS_SOURCES) expect(s).toMatch(/^[a-z_]+$/);
  });
});
