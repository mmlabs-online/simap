"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import type { DrawPhase } from "@/lib/lottery/panel";
import {
  EMPTY_PICK,
  addToSlip,
  buyBlock,
  draftIssues,
  draftNumbers,
  pickFromNumber,
  pickNumber,
  randomFree,
  setDigit as setDigitOf,
  type BuyBlock,
  type Digit,
  type DraftIssue,
  type Pick,
  type SlipRefusal,
} from "@/lib/lottery/picker";
import {
  ticketCapFor,
  type MatchRule,
  type NextDrawDto,
  type UnsettledDrawDto,
} from "@/lib/lottery/types";
import { lotteryCopy } from "../copy/lottery";
import { balanceFromResult } from "../points/own-balance-state";
import type { PointsMemberApi } from "../points/points-member-api";
import type { LotteryApi } from "./lottery-api";
import { settleBuy, type BuyMessage } from "./lottery-buy-flow";

const randomUint16 = () => crypto.getRandomValues(new Uint16Array(1))[0]!;

export type LotteryBuy = {
  /** The ticket being built (hundreds, tens, units). */
  pick: Pick;
  /** The tickets of this purchase. */
  slip: string[];
  /** Why the last Add was refused; null otherwise. */
  addIssue: SlipRefusal | null;
  /** The numbers just bought (success view); null while picking. */
  bought: string[] | null;
  issues: (DraftIssue | null)[];
  block: BuyBlock | null;
  remaining: number;
  /** The per-member ticket limit of the target draw (80 `any_order`, 500 `exact`). */
  cap: number;
  /** The match rule of the target draw. */
  rule: MatchRule;
  price: number;
  balance: number | null;
  busy: boolean;
  message: BuyMessage | null;
  setDigit: (pos: 0 | 1 | 2, d: Digit) => void;
  /** Fills the pick with a number not held or on the slip. */
  random: () => void;
  /** Moves the complete pick onto the slip. */
  add: () => void;
  remove: (index: number) => void;
  clearBought: () => void;
  submit: () => void;
};

/**
 * The Buy sheet state (GAM-03, GAM-05): the pick and the slip, the request id (D168), the own balance and the submit. The
 * target draw is the one on sale, or the next one after `draw_closed` until the next state read replaces it.
 */
export function useLotteryBuy(o: {
  lotteryApi: LotteryApi;
  pointsApi: PointsMemberApi;
  selling: UnsettledDrawDto;
  phase: DrawPhase;
  refresh: () => void;
}): LotteryBuy {
  const { lotteryApi, pointsApi, selling, refresh } = o;
  const [pick, setPick] = useState<Pick>(EMPTY_PICK);
  const [slip, setSlip] = useState<string[]>([]);
  const [addIssue, setAddIssue] = useState<SlipRefusal | null>(null);
  const [bought, setBought] = useState<string[] | null>(null);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<BuyMessage | null>(null);
  const [balance, setBalance] = useState<number | null>(null);
  const [override, setOverride] = useState<NextDrawDto | null>(null);
  const requestId = useRef<string>(crypto.randomUUID());
  const mounted = useRef(true);
  useEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
    };
  }, []);

  const readBalance = useCallback(() => {
    void pointsApi.me().then((r) => {
      if (mounted.current) setBalance(balanceFromResult(r));
    });
  }, [pointsApi]);
  useEffect(readBalance, [readBalance]);
  // A new state read replaces the override: it names the draw now on sale.
  useEffect(() => setOverride(null), [selling.id]);

  const held = override ? [] : selling.myTickets;
  // After `draw_closed` the next draw is `any_order` (every draw opened since D219); the refetch replaces the guess.
  const rule: MatchRule = override ? "any_order" : (selling.matchRule ?? "exact");
  const cap = ticketCapFor(rule);
  const remaining = override ? cap : selling.myRemaining;
  const price = override ? override.ticketPrice : selling.ticketPrice;
  const targetId = override ? override.id : selling.id;
  const phase: DrawPhase = override ? "selling" : o.phase;
  const issues = draftIssues(slip, held, rule);
  const block = buyBlock({ rows: slip, held, remaining, price, balance, phase, rule });

  const submit = () => {
    if (busy || block !== null) return;
    const numbers = draftNumbers(slip);
    setBusy(true);
    setMessage(null);
    void lotteryApi
      .buy({ requestId: requestId.current, drawId: targetId, numbers, expectedPrice: price })
      .then((r) => {
        if (!mounted.current) return;
        const e = settleBuy(r, { requestId: requestId.current, gen: () => crypto.randomUUID() });
        requestId.current = e.requestId;
        setBusy(false);
        setMessage(e.message);
        if (e.clearDraft) {
          setSlip([]);
          setBought(e.bought);
        }
        if (e.balance !== null) setBalance(e.balance);
        if (e.target) setOverride(e.target);
        if (e.readBalance) readBalance();
        if (e.refetch) refresh();
      });
  };

  return {
    pick,
    slip,
    addIssue,
    bought,
    issues,
    block,
    remaining,
    cap,
    rule,
    price,
    balance,
    busy,
    message,
    setDigit: (pos, d) => {
      setAddIssue(null);
      setMessage(null);
      setBought(null);
      setPick((p) => setDigitOf(p, pos, d));
    },
    random: () => {
      const n = randomFree([...held, ...slip], randomUint16, rule);
      setBought(null);
      if (n === null) {
        setMessage({ kind: "error", text: lotteryCopy.buy.randomNone });
        return;
      }
      setAddIssue(null);
      setMessage(null);
      setPick(pickFromNumber(n));
    },
    add: () => {
      const n = pickNumber(pick);
      if (n === null) return;
      const r = addToSlip(slip, n, held, rule);
      setMessage(null);
      if (!r.ok) {
        setAddIssue(r);
        return;
      }
      setAddIssue(null);
      setSlip(r.slip);
      setPick(EMPTY_PICK);
    },
    remove: (index) => {
      setMessage(null);
      setSlip((s) => s.filter((_, i) => i !== index));
    },
    clearBought: () => {
      setBought(null);
      setMessage(null);
    },
    submit,
  };
}
