import { describe, expect, it } from "vitest";
import { MUSIC_PRICE_KEYS, POINTS_DEFAULTS } from "@/lib/points/settings";
import {
  pointsReason,
  validateBulkGrantBody,
  validateGrantBody,
  validateKudosBody,
  validatePointsListQuery,
  validatePointsSettingsPut,
  validateRankingQuery,
  validateReversalBody,
  validateEventHoldBody,
  validateEventReturnBody,
  validateUnlockBody,
} from "./points";

const U1 = "0b3f2c1e-5d4a-4b8e-9c7a-1f2e3d4c5b6a";
const U2 = "7a1d9e2f-3c4b-4a5d-8e6f-0a1b2c3d4e5f";
const put = (patch: Record<string, unknown>) =>
  validatePointsSettingsPut({ ...POINTS_DEFAULTS, ...patch });

describe("validatePointsSettingsPut", () => {
  it("accepts the defaults; unknown key, missing key, string number, null, array -> body", () => {
    expect(put({})).toEqual({ ok: true, value: POINTS_DEFAULTS });
    const missing: Record<string, unknown> = { ...POINTS_DEFAULTS };
    delete missing.kudosPoints;
    for (const b of [{ ...POINTS_DEFAULTS, extra: 1 }, missing, null, [], "x"]) {
      expect(validatePointsSettingsPut(b)).toEqual({ ok: false, field: "body" });
    }
    expect(put({ kudosPoints: "5" })).toEqual({ ok: false, field: "body" });
    expect(put({ enabled: 1 })).toEqual({ ok: false, field: "body" });
    expect(put({ kudosPoints: null })).toEqual({ ok: false, field: "body" });
  });

  it("check-in rule keys: 14 legacy keys ok without them; exactly one of the two -> body", () => {
    const legacy: Record<string, unknown> = { ...POINTS_DEFAULTS };
    delete legacy.eventRankingOn;
    delete legacy.checkinOn;
    delete legacy.checkinPoints;
    for (const k of MUSIC_PRICE_KEYS) delete legacy[k];
    const r = validatePointsSettingsPut(legacy);
    expect(r.ok).toBe(true);
    if (r.ok) {
      expect(Object.keys(r.value)).toHaveLength(14);
      expect("checkinOn" in r.value).toBe(false);
      expect("checkinPoints" in r.value).toBe(false);
    }
    const onlyOn = { ...legacy, checkinOn: true };
    const onlyPoints = { ...legacy, checkinPoints: 3 };
    for (const b of [onlyOn, onlyPoints]) {
      expect(validatePointsSettingsPut(b)).toEqual({ ok: false, field: "body" });
    }
    expect(put({ checkinOn: "yes" })).toEqual({ ok: false, field: "body" });
    expect(put({ checkinPoints: "2" })).toEqual({ ok: false, field: "body" });
    expect(put({ checkinOn: true, checkinPoints: 7 }).ok).toBe(true);
  });

  it("music prices: a non-number value -> body; one or two price keys -> body; the 14, 16, 17 and 19 key sets ok", () => {
    const base: Record<string, unknown> = { ...POINTS_DEFAULTS };
    delete base.eventRankingOn;
    for (const k of MUSIC_PRICE_KEYS) delete base[k];
    const noCheckin = { ...base };
    delete noCheckin.checkinOn;
    delete noCheckin.checkinPoints;
    const prices = { musicUploadPrice: 1, musicQueuePrice: 1, musicSkipPrice: 2 };
    const counts = (b: Record<string, unknown>) => {
      const r = validatePointsSettingsPut(b);
      return r.ok ? Object.keys(r.value).length : r.field;
    };
    expect(counts(noCheckin)).toBe(14);
    expect(counts(base)).toBe(16);
    expect(counts({ ...noCheckin, ...prices })).toBe(17);
    expect(counts({ ...base, ...prices })).toBe(19);
    expect(counts({ ...base, musicUploadPrice: 1 })).toBe("body");
    expect(counts({ ...base, musicUploadPrice: 1, musicQueuePrice: 1 })).toBe("body");
    expect(put({ musicSkipPrice: "2" })).toEqual({ ok: false, field: "body" });
  });

  it("eventRankingOn: true and false ok, absent ok and absent from the value, another type -> body", () => {
    for (const on of [true, false]) {
      expect(put({ eventRankingOn: on })).toMatchObject({
        ok: true,
        value: { eventRankingOn: on },
      });
    }
    const { eventRankingOn: _e, ...without } = POINTS_DEFAULTS;
    const r = validatePointsSettingsPut(without);
    expect(r.ok && "eventRankingOn" in r.value).toBe(false);
    for (const bad of ["yes", 1, null]) {
      expect(put({ eventRankingOn: bad })).toEqual({ ok: false, field: "body" });
    }
  });

  it("music prices: 0 and 1000 ok; -1, 1001, 1.5 -> points (422)", () => {
    for (const k of MUSIC_PRICE_KEYS) {
      for (const ok of [0, 1000]) expect(put({ [k]: ok }).ok).toBe(true);
      for (const bad of [-1, 1001, 1.5]) {
        expect(put({ [k]: bad })).toEqual({ ok: false, field: "points" });
      }
    }
  });

  it("checkinPoints range 1-1000, integers", () => {
    for (const bad of [0, 1001, 1.5]) {
      expect(put({ checkinPoints: bad })).toEqual({ ok: false, field: "points" });
    }
    expect(put({ checkinPoints: 1 }).ok).toBe(true);
    expect(put({ checkinPoints: 1000 }).ok).toBe(true);
  });

  it("ranges", () => {
    for (const k of [
      "checkinEarlyPoints",
      "deviceReturnOnTimePoints",
      "profileCompletePoints",
      "kudosPoints",
    ]) {
      for (const bad of [0, 1001, 1.5])
        expect(put({ [k]: bad })).toEqual({ ok: false, field: "points" });
      expect(put({ [k]: 1 }).ok).toBe(true);
      expect(put({ [k]: 1000 }).ok).toBe(true);
    }
    for (const bad of [545, 1440, -15]) expect(put({ checkinCutoffMinutes: bad }).ok).toBe(false);
    for (const ok of [0, 1425]) expect(put({ checkinCutoffMinutes: ok }).ok).toBe(true);
  });

  it("limits accept values above the old maximums", () => {
    expect(put({ kudosPairLimit: 50 }).ok).toBe(true);
    expect(put({ kudosWeeklyBudget: 200 }).ok).toBe(true);
    expect(put({ adminGrantCap: 5000 }).ok).toBe(true);
    expect(
      put({ managerGrantCap: 2000, adminGrantCap: 5000, managerWeeklyBudget: 100001 }).ok,
    ).toBe(true);
    expect(
      put({
        kudosWeeklyBudget: 2147483647,
        kudosPairLimit: 2147483647,
        managerGrantCap: 2147483647,
        adminGrantCap: 2147483647,
        managerWeeklyBudget: 2147483647,
      }).ok,
    ).toBe(true);
  });

  it("limits refuse below the lower bound, fractions and above the integer ceiling", () => {
    const bad = { ok: false, field: "points" };
    expect(put({ kudosWeeklyBudget: -1 })).toEqual(bad);
    expect(put({ kudosPairLimit: 0 })).toEqual(bad);
    expect(put({ managerGrantCap: 0 })).toEqual(bad);
    expect(put({ adminGrantCap: 0 })).toEqual(bad);
    expect(put({ managerWeeklyBudget: -1 })).toEqual(bad);
    expect(put({ kudosPairLimit: 1.5 })).toEqual(bad);
    expect(put({ kudosWeeklyBudget: 2147483648 })).toEqual(bad);
    expect(put({ managerWeeklyBudget: 2147483648 })).toEqual(bad);
    expect(put({ kudosWeeklyBudget: 0 }).ok).toBe(true);
    expect(put({ managerWeeklyBudget: 0 }).ok).toBe(true);
  });

  it("rule points and music prices keep their ranges (1001 refused)", () => {
    expect(put({ kudosPoints: 1001 }).ok).toBe(false);
    expect(put({ musicSkipPrice: 1001 }).ok).toBe(false);
  });

  it("legacy key managerMonthlyBudget is accepted once; both keys or neither -> body", () => {
    const { managerWeeklyBudget, ...rest } = POINTS_DEFAULTS;
    const legacy = { ...rest, managerMonthlyBudget: 77 };
    const r = validatePointsSettingsPut(legacy);
    expect(r.ok).toBe(true);
    if (r.ok) {
      expect(r.value.managerWeeklyBudget).toBe(77);
      expect("managerMonthlyBudget" in r.value).toBe(false);
    }
    expect(managerWeeklyBudget).toBe(300);
    expect(validatePointsSettingsPut({ ...legacy, managerWeeklyBudget: 77 })).toEqual({
      ok: false,
      field: "body",
    });
    expect(validatePointsSettingsPut(rest)).toEqual({ ok: false, field: "body" });
    // every key-set shape works with the legacy key
    const { checkinOn, checkinPoints, ...noCheckin } = legacy;
    expect(checkinOn !== undefined && checkinPoints !== undefined).toBe(true);
    const noPrices = { ...legacy } as Record<string, unknown>;
    for (const k of MUSIC_PRICE_KEYS) delete noPrices[k];
    const bare = { ...noCheckin } as Record<string, unknown>;
    for (const k of MUSIC_PRICE_KEYS) delete bare[k];
    for (const b of [legacy, noPrices, noCheckin, bare]) {
      expect(validatePointsSettingsPut(b).ok).toBe(true);
    }
  });

  it("cross-field", () => {
    expect(put({ managerGrantCap: 60, managerWeeklyBudget: 50 })).toEqual({
      ok: false,
      field: "points",
    });
    expect(put({ managerGrantCap: 600, adminGrantCap: 500 })).toEqual({
      ok: false,
      field: "points",
    });
    expect(put({ managerGrantCap: 50, managerWeeklyBudget: 50 }).ok).toBe(true);
    expect(put({ managerGrantCap: 500, adminGrantCap: 500, managerWeeklyBudget: 500 }).ok).toBe(
      true,
    );
    expect(put({ managerGrantCap: 200, managerWeeklyBudget: 0 }).ok).toBe(true);
  });
});

describe("pointsReason", () => {
  it("NFC, trimmed, 1-200 code points, one line", () => {
    expect(pointsReason("")).toBeNull();
    expect(pointsReason("   ")).toBeNull();
    expect(pointsReason("a".repeat(201))).toBeNull();
    expect(pointsReason("a".repeat(200))).toBe("a".repeat(200));
    expect(pointsReason("a\nb")).toBeNull();
    expect(pointsReason("a​b")).toBeNull();
    expect(pointsReason(5)).toBeNull();
    expect(pointsReason(" ok ")).toBe("ok");
  });
});

describe("validateGrantBody", () => {
  const body = { memberId: U1, amount: 10, reason: "Great work", requestId: U2 };
  it("accepts a good body", () => {
    expect(validateGrantBody(body)).toEqual({ ok: true, value: body });
  });
  it("uuids, types and extra keys -> body", () => {
    for (const b of [
      { ...body, memberId: U1.toUpperCase() },
      { ...body, memberId: `{${U1}}` },
      { ...body, requestId: "x" },
      { ...body, amount: "10" },
      { ...body, extra: 1 },
      { ...body, reason: 5 },
      null,
      [],
    ]) {
      expect(validateGrantBody(b)).toEqual({ ok: false, field: "body" });
    }
  });
  it("amount 0, -1, 1.5, 2**53 -> points", () => {
    for (const amount of [0, -1, 1.5, 2 ** 53]) {
      expect(validateGrantBody({ ...body, amount })).toEqual({ ok: false, field: "points" });
    }
  });
  it("reason rules -> reason; NFD comes back NFC; 200 NFC code points accepted", () => {
    for (const reason of ["", "   ", "a".repeat(201), "a\u0007b"]) {
      expect(validateGrantBody({ ...body, reason })).toEqual({ ok: false, field: "reason" });
    }
    const nfd = "Cảm ơn bạn".normalize("NFD");
    const r = validateGrantBody({ ...body, reason: nfd });
    expect(r.ok && r.value.reason).toBe("Cảm ơn bạn".normalize("NFC"));
    const long = "ả".repeat(200).normalize("NFD");
    expect(validateGrantBody({ ...body, reason: long }).ok).toBe(true);
  });
});

describe("validateReversalBody", () => {
  const body = { ledgerId: U1, reason: "Mistake", requestId: U2 };
  it("accepts; same reason and uuid rules; extra key (amount) -> body", () => {
    expect(validateReversalBody(body)).toEqual({ ok: true, value: body });
    expect(validateReversalBody({ ...body, amount: 5 })).toEqual({ ok: false, field: "body" });
    expect(validateReversalBody({ ...body, ledgerId: "x" })).toEqual({ ok: false, field: "body" });
    expect(validateReversalBody({ ...body, reason: " " })).toEqual({ ok: false, field: "reason" });
    expect(validateReversalBody({ ledgerId: U1, requestId: U2 })).toEqual({
      ok: false,
      field: "body",
    });
  });
});

describe("validatePointsListQuery", () => {
  const q = (s: string, memberId = false) =>
    validatePointsListQuery(new URLSearchParams(s), { memberId });
  it("limit and before", () => {
    expect(q("")).toEqual({ ok: true, value: { limit: 20, before: null, memberId: null } });
    expect(q("limit=50")).toMatchObject({ ok: true, value: { limit: 50 } });
    for (const s of ["limit=0", "limit=51", "limit=abc", "limit=05", "limit=1&limit=2"]) {
      expect(q(s)).toEqual({ ok: false, field: "limit" });
    }
    expect(q(`before=${U1}`)).toMatchObject({ ok: true, value: { before: U1 } });
    expect(q("before=nope")).toEqual({ ok: false, field: "before" });
  });
  it("memberId only where allowed", () => {
    expect(q(`memberId=${U1}`, true)).toMatchObject({ ok: true, value: { memberId: U1 } });
    expect(q(`memberId=${U1}`)).toMatchObject({ ok: true, value: { memberId: null } });
    expect(q("memberId=x", true)).toEqual({ ok: false, field: "memberId" });
  });
});

describe("validateRankingQuery", () => {
  const q = (s: string) => validateRankingQuery(new URLSearchParams(s));
  it("each board accepted", () => {
    for (const b of ["richest", "earners", "spenders", "eventRichest", "eventEarners"]) {
      expect(q(`board=${b}`)).toEqual({ ok: true, value: b });
    }
  });
  it("missing, empty, other, old month and repeated values fail", () => {
    for (const s of [
      "",
      "board=",
      "board=RICHEST",
      "board=eventrichest",
      "month=current",
      "board=richest&board=earners",
      "board=richest&board=richest",
    ]) {
      expect(q(s)).toEqual({ ok: false, field: "board" });
    }
  });
});

describe("validateKudosBody", () => {
  const body = { memberId: U1, reason: "Thanks for the help", requestId: U2 };
  it("accepts a good body", () => {
    expect(validateKudosBody(body)).toEqual({ ok: true, value: body });
  });
  it("missing or extra keys (points, amount), bad uuids and a non-string reason -> body", () => {
    const { requestId: _r, ...missing } = body;
    for (const b of [
      missing,
      { ...body, points: 5 },
      { ...body, amount: 5 },
      { ...body, memberId: U1.toUpperCase() },
      { ...body, requestId: "x" },
      { ...body, reason: 5 },
      null,
      [],
    ]) {
      expect(validateKudosBody(b)).toEqual({ ok: false, field: "body" });
    }
  });
  it("reason is NFC-normalised and trimmed", () => {
    const r = validateKudosBody({ ...body, reason: "  Cảm ơn".normalize("NFD") });
    expect(r).toEqual({ ok: true, value: { ...body, reason: "Cảm ơn" } });
  });
  it("200 code points (astral emoji) pass; 201, empty, whitespace, newline and control chars -> reason", () => {
    expect(validateKudosBody({ ...body, reason: "😀".repeat(200) }).ok).toBe(true);
    for (const reason of ["😀".repeat(201), "", "   ", "a\nb", "a\u0007b"]) {
      expect(validateKudosBody({ ...body, reason })).toEqual({ ok: false, field: "reason" });
    }
  });
});

describe("validateUnlockBody", () => {
  it("accepts exactly a canonical request id", () => {
    expect(validateUnlockBody({ requestId: U1 })).toEqual({
      ok: true,
      value: { requestId: U1, expectedPrice: null },
    });
  });

  it("expectedPrice: whole number 1..10000 is kept; anything else -> body", () => {
    for (const p of [1, 250, 10000]) {
      expect(validateUnlockBody({ requestId: U1, expectedPrice: p })).toEqual({
        ok: true,
        value: { requestId: U1, expectedPrice: p },
      });
    }
    for (const p of [0, 10001, 1.5, "5", null, Number.NaN, -3, true, undefined]) {
      expect(validateUnlockBody({ requestId: U1, expectedPrice: p })).toEqual({
        ok: false,
        field: "body",
      });
    }
    expect(validateUnlockBody({ requestId: U1, expectedPrice: 5, price: 5 })).toEqual({
      ok: false,
      field: "body",
    });
  });

  it("extra key, missing key, upper-case or non-uuid id, array, null -> body", () => {
    for (const b of [
      { requestId: U1, price: 1 },
      {},
      { requestId: U1.toUpperCase() },
      { requestId: "nope" },
      { requestId: 5 },
      [U1],
      null,
    ]) {
      expect(validateUnlockBody(b)).toEqual({ ok: false, field: "body" });
    }
  });
});

describe("validateBulkGrantBody", () => {
  const uuid = (i: number) => `00000000-0000-4000-8000-${String(i).padStart(12, "0")}`;
  const ids = (n: number) => Array.from({ length: n }, (_, i) => uuid(i + 1));
  const base = { amount: 5, reason: "Thanks", requestId: U2 };
  const v = (patch: Record<string, unknown>, ids_: unknown = [U1]) =>
    validateBulkGrantBody({ memberIds: ids_, ...base, ...patch });
  const body400 = { ok: false, status: 400, code: "invalid_request" };

  it("ids: 1 and 1,000 ok; 0 -> bulk_empty; 1,001 (also with duplicates) -> bulk_too_many", () => {
    expect(v({}, ids(1)).ok).toBe(true);
    expect(v({}, ids(1000)).ok).toBe(true);
    expect(v({}, [])).toEqual({ ok: false, status: 422, code: "bulk_empty" });
    expect(v({}, ids(1001))).toEqual({ ok: false, status: 422, code: "bulk_too_many" });
    expect(v({}, [...ids(1000), uuid(1)])).toEqual({
      ok: false,
      status: 422,
      code: "bulk_too_many",
    });
  });

  it("ids: non-UUID or non-canonical -> 400; dedupe keeps first-seen order", () => {
    expect(v({}, ["nope"])).toEqual(body400);
    expect(v({}, [U1.toUpperCase()])).toEqual(body400);
    expect(v({}, "x")).toEqual(body400);
    const r = v({}, [U2, U1, U2]);
    expect(r.ok && r.value.target).toEqual({ kind: "ids", memberIds: [U2, U1] });
  });

  it("all: true ok; false, string, both selectors, neither, extra key -> 400", () => {
    const all = (o: Record<string, unknown>) => validateBulkGrantBody({ ...base, ...o });
    const ok = all({ all: true });
    expect(ok.ok && ok.value.target).toEqual({ kind: "all" });
    expect(all({ all: false })).toEqual(body400);
    expect(all({ all: "true" })).toEqual(body400);
    expect(all({ all: true, memberIds: [U1] })).toEqual(body400);
    expect(all({})).toEqual(body400);
    expect(v({ extra: 1 })).toEqual(body400);
    expect(validateBulkGrantBody(null)).toEqual(body400);
  });

  it("amount, request id and reason", () => {
    for (const amount of [0, -1, 1.5, 2 ** 53]) {
      expect(v({ amount })).toEqual({ ok: false, status: 422, code: "invalid_points" });
    }
    expect(v({ amount: "5" })).toEqual(body400);
    expect(v({ requestId: "nope" })).toEqual(body400);
    for (const reason of ["", "  ", "x".repeat(201), "a\nb"]) {
      expect(v({ reason })).toEqual({ ok: false, status: 422, code: "invalid_reason" });
    }
    expect(v({ reason: "x".repeat(200) }).ok).toBe(true);
    const r = v({ reason: " Cảm ơn ".normalize("NFD") });
    expect(r.ok && r.value.reason).toBe("Cảm ơn");
  });
});

describe("event hold bodies (D242)", () => {
  const ID = "0b3f2c1e-5d4a-4b8e-9c7a-1f2e3d4c5b6a";
  it.each([
    ["requestId", validateEventHoldBody],
    ["holdId", validateEventReturnBody],
  ] as const)("%s: exactly one canonical uuid", (key, validate) => {
    expect(validate({ [key]: ID })).toEqual({ ok: true, value: ID });
    for (const bad of [
      null,
      [],
      ID,
      {},
      { [key]: 1 },
      { [key]: "x" },
      { [key]: ID.toUpperCase() },
      { [key]: ID, extra: 1 },
      { other: ID },
    ]) {
      expect(validate(bad)).toEqual({ ok: false, field: "body" });
    }
  });
});
