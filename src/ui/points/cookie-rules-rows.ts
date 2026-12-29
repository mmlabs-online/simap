import type { PetBattleView } from "@/lib/pet-battle/settings";
import type { PointsPublicSettings } from "@/lib/points/history";
import { TUG_FEE, TUG_OPPONENTS } from "@/lib/tug/rules";
import { cookieRulesCopy as copy } from "../copy/cookie-rules";
import { cookies } from "../copy/cookies";
import { pointsCopy } from "../copy/points";
import { tugOpponentNames } from "../copy/tug";
import { portalTabHref } from "../portal/portal-state";
import { minutesToTime } from "./points-state";

export type RuleAmount =
  | { kind: "reward"; n: number }
  | { kind: "price"; n: number }
  | { kind: "range"; min: number; max: number }
  | { kind: "free" };

export type RuleRow = {
  key: string;
  label: string;
  details: string[];
  /** null: the row has no amount slot (missions, grants). */
  amount: RuleAmount | null;
  link?: { href: string; label: string };
};

export type CookieRules = {
  earn: RuleRow[];
  /** No automatic rule is listed (the section says so first). */
  earnEmpty: boolean;
  costs: RuleRow[];
  refunds: string[];
  fairPlay: string[];
};

export type OpenMissions = { count: number; more: boolean };
/** The live SiLoteri ticket price and draw interval, only while SiLoteri is on (OQ-276). */
export type LotteryRule = {
  intervalMinutes: number;
  ticketPrice: number;
  /** The 2-digit prize in cookies; 0 or absent = none (D219). */
  twoDigitPrize?: number;
};
export type PricedItem = { price: number | null; hidden: boolean };
/** The pet battle stake limits, only while battles are on (PTS-13, D236). */
export type BattleRule = { maxStake: number; dailyStakeCap: number };

/** Null while battles or cookies are off. */
export function battleRule({ settings, pointsOn }: PetBattleView): BattleRule | null {
  if (!pointsOn || !settings.enabled) return null;
  return { maxStake: settings.maxStake, dailyStakeCap: settings.dailyStakeCap };
}

/** The xì dách row shows only while the game and cookies are on (PTS-13). */
export function xidachRule({ enabled, pointsOn }: { enabled: boolean; pointsOn: boolean }) {
  return enabled && pointsOn;
}

/** The tug-of-war row shows only while the game and cookies are on (PTS-13, GAM-22). */
export function tugRule({ enabled, pointsOn }: { enabled: boolean; pointsOn: boolean }) {
  return enabled && pointsOn;
}

const price = (n: number): RuleAmount => (n > 0 ? { kind: "price", n } : { kind: "free" });
const priceText = (n: number): string => (n > 0 ? copy.price(n) : copy.free);

function missionsLine(m: OpenMissions): string {
  if (m.more) return copy.earn.missions.more(m.count);
  return m.count === 0 ? copy.earn.missions.none : copy.earn.missions.open(m.count);
}

function shopRow(items: readonly PricedItem[] | null): RuleRow {
  const shop = copy.costs.shop;
  const link = { href: portalTabHref("/portal", "profile"), label: shop.link };
  const row = { key: "shop", label: shop.label, link };
  if (items === null) return { ...row, details: [shop.permanent], amount: null };
  const prices = items.flatMap((i) =>
    !i.hidden && i.price !== null && i.price > 0 ? [i.price] : [],
  );
  if (prices.length === 0) {
    return { ...row, details: [shop.allFree, shop.permanent], amount: { kind: "free" } };
  }
  return {
    ...row,
    details: [shop.pricedItems(prices.length), shop.permanent],
    amount: { kind: "range", min: Math.min(...prices), max: Math.max(...prices) },
  };
}

function refundLines(s: PointsPublicSettings): string[] {
  const r = copy.refunds;
  const out: string[] = [];
  if (s.musicQueuePrice > 0) out.push(r.skipped, r.removed, r.whilePlaying, r.restart);
  if (s.musicUploadPrice > 0) out.push(r.upload);
  return out;
}

/** PTS-13: the rules page rows from the public settings, the open missions and the wardrobe prices. Pure. Null while points are off. */
export function buildCookieRules(
  s: PointsPublicSettings,
  missions: OpenMissions | null,
  items: readonly PricedItem[] | null,
  lottery: LotteryRule | null = null,
  battle: BattleRule | null = null,
  xidach = false,
  tug = false,
): CookieRules | null {
  if (!s.enabled) return null;
  const e = copy.earn;
  const earn: RuleRow[] = [];
  if (s.checkinOn && s.checkinPoints > 0) {
    earn.push({
      key: "checkin",
      label: e.checkin.label,
      details: [...e.checkin.details],
      amount: { kind: "reward", n: s.checkinPoints },
    });
  }
  const cutoff = minutesToTime(s.checkinCutoffMinutes);
  if (s.checkinEarlyOn && s.checkinEarlyPoints > 0 && cutoff !== null) {
    earn.push({
      key: "checkin_early",
      label: e.checkinEarly.label(cutoff),
      details: [...(s.checkinOn ? [e.checkinEarly.onTop] : []), e.checkinEarly.honour],
      amount: { kind: "reward", n: s.checkinEarlyPoints },
    });
  }
  if (s.deviceReturnOnTimeOn && s.deviceReturnOnTimePoints > 0) {
    earn.push({
      key: "device_return",
      label: e.deviceReturn.label,
      details: [...e.deviceReturn.details],
      amount: { kind: "reward", n: s.deviceReturnOnTimePoints },
    });
  }
  if (s.profileCompleteOn && s.profileCompletePoints > 0) {
    earn.push({
      key: "profile",
      label: e.profile.label,
      details: [...e.profile.details],
      amount: { kind: "reward", n: s.profileCompletePoints },
    });
  }
  const earnEmpty = earn.length === 0;
  if (s.kudosWeeklyBudget > 0 && s.kudosPoints > 0) {
    earn.push({
      key: "kudos",
      label: e.kudos.label,
      details: [e.kudos.budget(s.kudosWeeklyBudget), e.kudos.pair(s.kudosPairLimit), e.kudos.free],
      amount: { kind: "reward", n: s.kudosPoints },
    });
  }
  earn.push({ key: "gift_received", label: e.gift.label, details: [], amount: null });
  earn.push({
    key: "missions",
    label: e.missions.label,
    details: [e.missions.reward, ...(missions ? [missionsLine(missions)] : [])],
    amount: null,
    link: { href: "/missions", label: e.missions.link },
  });
  earn.push({ key: "grants", label: e.grants.label, details: [], amount: null });

  const c = copy.costs;
  const uploadTotal = s.musicUploadPrice + s.musicQueuePrice;
  const costs: RuleRow[] = [
    { key: "queue", label: c.queue, details: [], amount: price(s.musicQueuePrice) },
    {
      key: "upload",
      label: c.upload,
      details:
        uploadTotal > 0
          ? [c.uploadSplit(priceText(s.musicUploadPrice), priceText(s.musicQueuePrice))]
          : [],
      amount: price(uploadTotal),
    },
    { key: "skip", label: c.skip, details: [], amount: price(s.musicSkipPrice) },
    { key: "skip_own", label: c.skipOwn, details: [], amount: { kind: "free" } },
    shopRow(items),
    { key: "gift", label: c.gift.label, details: [c.gift.details], amount: null },
  ];
  if (lottery) {
    costs.push({
      key: "lottery",
      label: c.lottery.label,
      details: [
        c.lottery.interval(lottery.intervalMinutes),
        c.lottery.rule(lottery.twoDigitPrize ?? 0),
        c.lottery.notEarned,
      ],
      amount: price(lottery.ticketPrice),
    });
  }
  if (battle) {
    costs.push({
      key: "battle",
      label: c.battle.label,
      details: [c.battle.stakes(battle.maxStake), c.battle.dailyCap(battle.dailyStakeCap)],
      amount: { kind: "range", min: 1, max: battle.maxStake },
    });
  }
  if (xidach) {
    costs.push({
      key: "xidach",
      label: c.xidach.label,
      details: [...c.xidach.details],
      amount: null,
    });
  }
  if (tug) {
    const rewards = TUG_OPPONENTS.map((o) => `${tugOpponentNames[o.id]} ${cookies(o.reward)}`);
    costs.push({
      key: "tug",
      label: c.tug.label,
      details: [c.tug.rewards(rewards.join(", ")), c.tug.weekly],
      amount: price(TUG_FEE),
    });
  }

  return {
    earn,
    earnEmpty,
    costs,
    refunds: refundLines(s),
    fairPlay: [pointsCopy.tab.notEvaluated, copy.fairPlay.noTrade, pointsCopy.tab.browserNote],
  };
}
