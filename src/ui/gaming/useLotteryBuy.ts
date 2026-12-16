"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import type { DrawPhase } from "@/lib/lottery/panel";
import {
  buyBlock,
  draftIssues,
  draftNumbers,
  randomFree,
  sanitizeDigits,
  type BuyBlock,
  type DraftIssue,
} from "@/lib/lottery/picker";
import type { NextDrawDto, UnsettledDrawDto } from "@/lib/lottery/types";
import { lotteryCopy } from "../copy/lottery";
import { balanceFromResult } from "../points/own-balance-state";
import type { PointsMemberApi } from "../points/points-member-api";
import type { LotteryApi } from "./lottery-api";
import { settleBuy, type BuyMessage } from "./lottery-buy-flow";

const randomUint16 = () => crypto.getRandomValues(new Uint16Array(1))[0]!;

export type LotteryBuy = {
  rows: string[];
  issues: (DraftIssue | null)[];
  block: BuyBlock | null;
  remaining: number;
  price: number;
  balance: number | null;
  busy: boolean;
  message: BuyMessage | null;
  setRow: (index: number, raw: string) => void;
  addRow: () => void;
  removeRow: (index: number) => void;
  random: () => void;
  submit: () => void;
};

/**
 * The Buy area state (GAM-03, GAM-05): number rows, the request id (D168), the own balance and the submit. The
 * target draw is the one on sale, or the next one after `draw_closed` until the next state read replaces it.
 */
export function useLotteryBuy(o: {
  lotteryApi: LotteryApi;
  pointsApi: PointsMemberApi;
  selling: UnsettledDrawDto;
  maxTickets: number;
  phase: DrawPhase;
  refresh: () => void;
}): LotteryBuy {
  const { lotteryApi, pointsApi, selling, refresh } = o;
  const [rows, setRows] = useState<string[]>([""]);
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
  const remaining = override ? o.maxTickets : selling.myRemaining;
  const price = override ? override.ticketPrice : selling.ticketPrice;
  const targetId = override ? override.id : selling.id;
  const phase: DrawPhase = override ? "selling" : o.phase;
  const issues = draftIssues(rows, held);
  const block = buyBlock({ rows, held, remaining, price, balance, phase });

  const edit = (fn: (r: string[]) => string[]) => {
    setMessage(null);
    setRows(fn);
  };

  const submit = () => {
    if (busy || block !== null) return;
    const numbers = draftNumbers(rows);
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
        if (e.clearDraft) setRows([""]);
        if (e.balance !== null) setBalance(e.balance);
        if (e.target) setOverride(e.target);
        if (e.readBalance) readBalance();
        if (e.refetch) refresh();
      });
  };

  return {
    rows,
    issues,
    block,
    remaining,
    price,
    balance,
    busy,
    message,
    setRow: (index, raw) => edit((r) => r.map((v, i) => (i === index ? sanitizeDigits(raw) : v))),
    addRow: () => edit((r) => [...r, ""]),
    removeRow: (index) => edit((r) => (r.length > 1 ? r.filter((_, i) => i !== index) : r)),
    random: () => {
      const n = randomFree([...held, ...draftNumbers(rows)], randomUint16);
      if (n === null) {
        setMessage({ kind: "error", text: lotteryCopy.buy.randomNone });
        return;
      }
      edit((r) => {
        const empty = r.indexOf("");
        return empty === -1 ? [...r, n] : r.map((v, i) => (i === empty ? n : v));
      });
    },
    submit,
  };
}
