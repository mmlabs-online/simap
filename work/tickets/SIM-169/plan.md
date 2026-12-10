Status: BLOCKED

> Blocked only for the batch round (batch 2026-12-09-2): two questions below, each with a default. The plan below is
> complete on those defaults. If Ming answers "theo mặc định", the status becomes READY with no re-plan. Any other
> answer changes only the sections named in the question.

# Plan — SIM-169: Missions API: create, edit, close, claim, withdraw and bulk decide

## Scope summary
- PTS-06 (`docs/spec-v1.md` lines 2104–2118):
  - "A Manager+ creates a mission: title (1–100), description (≤ 1,000), optional external link (`https` only …),
    reward points (within the creator's per-grant cap), optional max claimants and due date. The creator edits or
    closes it; missions are never deleted. Creating, editing and closing are audited."
  - "Every active member sees open missions in a Missions list … and their own claims. … clicks **Done**, which
    creates one pending claim (one per member per mission; the creator cannot claim their own mission; a full or
    closed mission or one past its due date refuses with 409 `mission_closed`). The member may withdraw a pending
    claim."
  - "The creator (or any Admin) sees pending claims per mission and approves or rejects them in bulk (select several,
    one optional note); each approval writes one `mission` ledger row (ref = claim id) and counts against the
    approver's Manager monthly budget (PTS-03); a claim over the budget is skipped with a reason, the rest apply (DEV-14
    pattern). Claims stay decidable after the mission closes."
  - "The Missions list shows the creator a count of claims waiting for them; no NTF-01 per claim (OQ-142)."
- PTS-03 (line 2070): "A Manager's grant must stay within the Admin-set per-grant cap and the Manager's monthly budget
  (grants plus mission approvals, PTS-06, counted per UTC+7 calendar month) …; Admin grants have their own per-grant
  cap and no monthly budget (OQ-136)." Line 2068: "A member never grants to themselves."
- PTS-02 (line 2062): "Turning points **off** stops every earning and spending path (409 `points_off`) …".
- PTS-10 (lines 2158, 2164): "No points data … in an audit `meta` beyond ids and amounts." / "Unit tests cover every
  limit … and the R6 points rule (another org's member, mission or ledger id answers 404)."
- §4 (line 164): "MissionClaim … Unique (org, mission, member) (OQ-150). An approval writes one `mission` ledger row
  with ref = claim id."
- OQ-150 (line 2769, D167): "one claim per member per mission (no repeats), the creator cannot claim, a mission past
  its due date or at max claimants refuses new claims, pending claims stay decidable after close, rejection note
  optional."
- OQ-141 (line 2739, D167): "while deactivated the member earns nothing, cannot … claim missions … Pending mission
  claims stay decidable."
- OQ-147 (line 2758) / SYS-03 (line 1050): audit rows for "mission create / edit / close, claim decisions".
- OQ-142 (line 2743), NTF entry (lines 1267–1269): see Blocking question 1 (spec conflict).
- `work/decisions.md` D163 (Managers create missions within Admin limits), D165 (external link, Done, bulk approval),
  D167 (OQ defaults), D168 (human-started ledger writes are idempotent; see Assumption 3). CLAUDE.md R1, R6, R7.

## Acceptance criteria → verification
| # | Criterion | How the reviewer verifies it |
|---|---|---|
| 1 | Create/edit/close work for Manager+; a User is refused; each change writes one audit row with ids only. **AC wording: see Blocking question 2.** On the default, a User gets 403 `forbidden` from the auth wrapper, and a Manager who is not the creator gets 409 `not_allowed`. | `missions-routes.test.ts` › "a User gets 403 forbidden on create, edit, close, decide and manage; services not called". `missions-api.db.test.ts` › "create", "edit", "close": one `audit_log` row per change (`mission.create` / `mission.edit` / `mission.close`), `meta` without title, description or link. A no-op edit and a repeat close write no audit row. |
| 2 | Claim rules hold: one claim per member, no self-claim, 409 `mission_closed` for full, closed or past-due; withdraw only on own pending claims. | `missions-api.db.test.ts` › "claim" (already_claimed, also after a withdraw; own_mission; closed / due yesterday UTC+7 / full → mission_closed; due today accepted; parallel claims on max 1 → one 201, one mission_closed) and › "withdraw" (pending → withdrawn; repeat → 200; approved → 409 claim_not_pending; another member's claim is unreachable because the path is always `mine`). |
| 3 | Bulk approve writes exactly one ledger row per approved claim (a re-send is harmless), respects the monthly budget with per-claim skip reasons, and works after close. | `missions-api.db.test.ts` › "decide": 3 approvals → 3 `points_ledger` rows (`source='mission'`, `ref` = claim id, `actor` = sub); re-send → `done[].replay = true`, same ledger ids, still 3 rows and 3 audit rows; budget case → `skipped[{code:'over_budget'}]`, the rest apply, `remaining` correct; mission closed first → still applies; parallel grant + approve cannot overspend. |
| 4 | Another org's mission or claim id answers 404; a Manager cannot decide another creator's mission unless Admin. | `missions-api.db.test.ts` › "R6": an org B mission id → 404 `not_found` from detail, edit, close, claim, withdraw and decide, with nothing written. An org B claim id inside a decide body → per-claim `skipped` `not_found`, and the others apply. **Note:** the per-claim result is a 200 by design (DEV-14), because the whole-request 404 is keyed on the mission id in the path. › "decide": non-creator Manager → 409 `not_allowed`, nothing written; non-creator Admin → applies. |
| 5 | 401/403 only from the auth wrapper (R7); domain refusals are 409/422. | Code read: no `apiError(401/403…)` in `src/app/api/missions/**` or `src/server/points/missions.ts`. Every service refusal returns before the first write (Approach 4–8), and after a write the response is only 200/201. `missions-routes.test.ts` maps every service code to the status in the API contract table. |

## Ming verification after merge
None (API only; SIM-170 adds the UI).

## Files to create / modify
| File | Change | Required because | High path? |
|---|---|---|---|
| `src/lib/points/missions.ts` | Create: wire DTO types (below), limits constants, `MissionSkipCode`, pure `missionRewardCap(tier, settings)` and `mayManageMission(caller, createdById)` | The UI (SIM-170) must import the wire types from lib (R1: ui → lib only); pure rules get unit tests (planner rule 6) | No |
| `src/lib/points/missions.test.ts` | Create: unit tests for the two pure helpers | R5 | No |
| `src/lib/validate/missions.ts` | Create: `validateMissionCreate(body, today)`, `validateMissionEdit(body, today)`, `validateDecideBody(body)` | Ticket technical notes; SYS-02 boundary validation | No |
| `src/lib/validate/missions.test.ts` | Create: validator tests | R5, Domain focus | No |
| `src/lib/api/error.ts` | Add codes `mission_closed`, `own_mission`, `already_claimed`, `claim_not_pending`, `invalid_mission` after `already_reversed` (line 136); add `field?: string` to `ApiErrorBody.error` (lines 141–152) for `invalid_mission` | New refusal codes | No |
| `src/ui/copy/api.ts` | One English message per new code after line 146 (`satisfies Record<ApiErrorCode, string>` forces it) | D36; `auth.test.ts` line 78 checks every code has copy | No |
| `src/server/points/grants.ts` | Export `lockGrantor(db, scope, sub)` (body = the lock SQL of lines 96–102, moved) and `export` `usedInMonth` (lines 27–36); `grantPoints` calls `lockGrantor` | Ticket: shared budget lock and sum (consult "Budget lock sharing"); no SQL copy | No |
| `src/server/points/missions-sql.ts` (SIM-168) | Replace its local DTO types (`MissionStatus`, `ClaimStatus`, `Mission`, `MissionListItem`, `MyClaim`, `PendingClaim`) with `import type`/re-export from `@/lib/points/missions`; no SQL change | One definition of the wire types for server and UI | No |
| `src/server/points/missions.ts` | Create (`import "server-only"`): all service functions (Approach 3–9) | Ticket technical notes | No |
| `src/server/points/missions-api.db.test.ts` | Create: test:db cases (Tests table). Separate from SIM-168's `missions.db.test.ts` (schema) | R5, ticket test plan | No |
| `src/app/api/missions/route.ts` | Create: `GET` open list, `POST` create | API contract | No |
| `src/app/api/missions/manage/route.ts` | Create: `GET` missions the caller may decide (open + closed) | Claims stay decidable after close, so the creator/Admin needs a list that includes closed missions | No |
| `src/app/api/missions/my-claims/route.ts` | Create: `GET` own claims | PTS-06 "and their own claims" | No |
| `src/app/api/missions/[id]/route.ts` | Create: `GET` detail, `PATCH` edit | API contract | No |
| `src/app/api/missions/[id]/close/route.ts` | Create: `POST` close | API contract | No |
| `src/app/api/missions/[id]/claims/route.ts` | Create: `POST` claim (Done) | API contract | No |
| `src/app/api/missions/[id]/claims/mine/route.ts` | Create: `DELETE` withdraw own pending claim | API contract | No |
| `src/app/api/missions/[id]/claims/decide/route.ts` | Create: `POST` bulk decide | API contract | No |
| `src/app/api/missions/missions-routes.test.ts` | Create: route tests (harness as `src/app/api/points/points-routes.test.ts` lines 1–60) | R5, AC 1, AC 5 | No |

None of these files is on a High path. The predicted tier is Medium (areas api, security). If the answer to Blocking
question 1 is alternative A, a migration is added and the ticket becomes High.

## Data model / migration
None. Uses SIM-168's `missions` / `mission_claims` (see Assumption 1) and the existing `points_ledger`,
`points_settings`, `members`, `audit_log`.

## API contract
All routes: `withAuth`, `export const dynamic = "force-dynamic"`, `Cache-Control: no-store` on every 2xx. Path `[id]`
that is not a canonical UUID → 404 `not_found` before the pool (as `admin/points/members/[id]/route.ts` line 14). No
pool → 503 `unavailable`. JSON body read with `readJson` (16 KB default): unreadable → 400 `invalid_request`. Every
service call reads `points_settings` first: off → **409 `points_off`** (listed once here, applies to every row).
Wrapper codes (401 `unauthenticated`, 403 `forbidden` / `member_deactivated` / `org_required`) are not repeated below.

| Method | Path | Request | Response | Codes (besides the common ones) | Permission |
|---|---|---|---|---|---|
| GET | `/api/missions?limit&before` | query as `validatePointsListQuery` (limit 1–50, default 20; `before` = last item id) | 200 `MissionListResponse` | 400 `invalid_request` (bad query) | tier `user` |
| POST | `/api/missions` | `MissionCreateBody` | 201 `{ mission: MissionDetail }` | 400 `invalid_request`; 422 `invalid_mission` (+`field`), `invalid_points`, `grant_limit` (`limit:"per_grant"`, `cap`, `remaining:null`), `no_linked_member` | tier `manager` |
| GET | `/api/missions/manage?limit&before` | as above | 200 `MissionPage` (items are `MissionListItem`, open and closed) | 400 `invalid_request` | tier `manager` (Admin: all missions; Manager: those they created) |
| GET | `/api/missions/my-claims?limit&before` | as above | 200 `{ items: MyClaim[], nextCursor: string \| null }` (memberless super-admin: empty) | 400 `invalid_request` | tier `user` |
| GET | `/api/missions/[id]` | — | 200 `{ mission: MissionDetail }` (open or closed) | 404 `not_found` | tier `user` |
| PATCH | `/api/missions/[id]` | `MissionEditBody` | 200 `{ mission: MissionDetail }` | 400 `invalid_request`; 422 `invalid_mission`, `invalid_points`, `grant_limit`; 404 `not_found`; 409 `not_allowed`, `mission_closed` | tier `manager` + creator or Admin |
| POST | `/api/missions/[id]/close` | no body (body ignored) | 200 `{ mission: MissionDetail }` (already closed → same 200, nothing written) | 404 `not_found`; 409 `not_allowed` | tier `manager` + creator or Admin |
| POST | `/api/missions/[id]/claims` | no body (body ignored) | 201 `{ claim: MyClaim }` | 404 `not_found`; 409 `already_claimed`, `mission_closed`; 422 `own_mission`, `no_linked_member`, `member_not_assignable` | tier `user` |
| DELETE | `/api/missions/[id]/claims/mine` | — | 200 `{ claim: MyClaim }` (status `withdrawn`; already withdrawn → same 200, nothing written) | 404 `not_found` (mission not in org, or no own claim); 409 `claim_not_pending`; 422 `no_linked_member` | tier `user` |
| POST | `/api/missions/[id]/claims/decide` | `DecideBody` | 200 `DecideReport` | 400 `invalid_request`; 422 `invalid_request` (claimIds empty or > 100), `invalid_reason` (note); 404 `not_found`; 409 `not_allowed` | tier `manager` + creator or Admin |

Refusal order inside each service (first match wins, all before any write):
- create: `points_off` → `no_linked_member` → `grant_limit`.
- edit: `points_off` → `not_found` → `not_allowed` → `mission_closed` → `grant_limit` (only when `rewardPoints` is
  in the body).
- close: `points_off` → `not_found` → `not_allowed`.
- claim: `points_off` → `no_linked_member` → `member_not_assignable` (`left_org_at` or `removal_requested_at` set) →
  `not_found` → `own_mission` → `already_claimed` (any existing row, including withdrawn or rejected) →
  `mission_closed`.
- withdraw: `points_off` → `no_linked_member` → `not_found` → `claim_not_pending`.
- decide: `points_off` → `not_found` → `not_allowed`; then per-claim results.

Wire types (in `src/lib/points/missions.ts`; the `Mission` fields are SIM-168's helper output):

```ts
export type MissionStatus = "open" | "closed";
export type ClaimStatus = "pending" | "approved" | "rejected" | "withdrawn";
export type Mission = {
  id: string; title: string; description: string; link: string | null;
  rewardPoints: number; maxClaimants: number | null;
  dueDate: string | null;            // "YYYY-MM-DD", UTC+7 calendar day, inclusive
  status: MissionStatus;
  createdBy: { id: string; displayName: string };   // member id, never a sub
  createdAt: string; closedAt: string | null;       // ISO UTC
  takenCount: number;                // pending + approved claims
  acceptsClaims: boolean;            // open, not past due, not full (server "today" UTC+7)
};
export type MissionListItem = Mission & {
  myClaim: { id: string; status: ClaimStatus } | null;
  isMine: boolean;                   // the caller created it (hide Done)
  canManage: boolean;                // creator or Admin: may edit/close/decide
  pendingCount: number | null;       // null unless canManage
};
export type MissionDetail = MissionListItem & {
  pendingClaims: PendingClaim[] | null;   // oldest first; null unless canManage
};
export type PendingClaim = { id: string; member: { id: string; displayName: string }; createdAt: string };
export type MyClaim = {
  id: string; status: ClaimStatus; note: string | null; createdAt: string; decidedAt: string | null;
  mission: { id: string; title: string; status: MissionStatus; rewardPoints: number };
};
export type MissionPage = { items: MissionListItem[]; nextCursor: string | null };
export type MissionListResponse = MissionPage & {
  waiting: number | null;            // pending claims on missions the caller created (open + closed); null for tier user or a memberless caller
};

export type MissionCreateBody = {
  title: string;                     // NFC, trimmed, 1–100 code points, no control/format chars
  description?: string;              // NFC, trimmed, CRLF → LF, ≤ 1,000 code points, LF and TAB allowed; default ""
  link?: string | null;              // "" or null → null; must start "https://", no whitespace, ≤ 2,048 chars, URL-parseable with a host
  rewardPoints: number;              // integer 1–1000 (else invalid_points); ≤ caller's per-grant cap (else grant_limit)
  maxClaimants?: number | null;      // integer 1–1000 or null
  dueDate?: string | null;           // "YYYY-MM-DD", a real date, ≥ today UTC+7, or null
};
export type MissionEditBody = Partial<MissionCreateBody>;   // ≥ 1 key; title/rewardPoints/description not null; null clears link, maxClaimants, dueDate
export type MissionField = "title" | "description" | "link" | "maxClaimants" | "dueDate";

export const DECIDE_MAX_IDS = 100;
export type DecideBody = {
  decision: "approve" | "reject";
  claimIds: string[];                // 1–100 canonical UUIDs (counted before dedupe); deduped, first-seen order
  note?: string | null;              // "" / whitespace / null → null; else NFC, trimmed, one line, 1–200 code points
};
export type MissionSkipCode =
  | "not_found"                      // not a claim of this mission in this org (includes another org's id)
  | "not_pending"                    // withdrawn, or already decided the other way
  | "own_claim"                      // approver is the claimant (approve only; PTS-03 no self-grant)
  | "member_not_assignable"          // claimant deactivated / left / removal pending (approve only; OQ-141)
  | "over_budget";                   // Manager monthly budget left < reward (approve only)
export type DecideReport = {
  decision: "approve" | "reject";
  requested: number;                 // unique ids
  done: { id: string; ledgerEntryId: string | null; replay: boolean }[];   // ledgerEntryId set for approvals; replay = already in this state, nothing written
  skipped: { id: string; code: MissionSkipCode }[];
  remaining: number | null;          // Manager's monthly budget left after the call; null for Admin
};
```

`done` and `skipped` keep input order. Error body for `invalid_mission`: `{ error: { code: "invalid_mission", field:
MissionField } }`. Error body for `grant_limit`: `{ error: { code, limit: "per_grant", cap, remaining: null } }`.
Validator → HTTP mapping:
- Non-object body, unknown key, wrong JSON type, an empty edit, or `null` for a non-nullable field → 400
  `invalid_request`.
- `title`, `description`, `link`, `maxClaimants` or `dueDate` out of range → 422 `invalid_mission` + `field`.
- `rewardPoints` not an integer from 1 to 1000 → 422 `invalid_points`.
- Decide: `decision` not one of the two values, a non-UUID id, or `claimIds` not an array → 400 `invalid_request`.
- Decide: 0 or more than 100 ids → 422 `invalid_request`.
- Decide: a bad note → 422 `invalid_reason`.

## Tests to write
| Test (file › name) | Covers |
|---|---|
| `src/lib/validate/missions.test.ts` › create: title `""`, `"   "`, 101 chars, `"a\u0000b"`, `"a​b"` → invalid_mission/title; 100-char Vietnamese title typed NFD ("Khảo sát…" decomposed, > 100 UTF-16 units) is accepted and returned NFC with 100 code points | title, diacritics, NFC |
| › description 1,001 → field description; 1,000 with `\r\n` stored as `\n`; `"\u0007"` refused; omitted → `""` | description |
| › link `"http://x"`, `"HTTPS://x"`, `"https://"`, `"https://a b"`, `"javascript:alert(1)"`, 2,049 chars → field link; `""` and null → null; `"https://forms.example/x?y=1"` kept as typed | https only, DB regex parity |
| › rewardPoints 0, 1001, 1.5, `"5"`(→ 400 body) → invalid_points; 1 and 1000 ok | reward bounds |
| › maxClaimants 0, 1001, 2.5 → field maxClaimants; null and 1 ok | max claimants |
| › dueDate `"2026-02-30"`, `"2026-12-08"` with today `"2026-12-09"`, `"09/12/2026"` → field dueDate; today and null ok | dates, UTC+7 day passed in by caller |
| › unknown key, array body, title null → 400 body | shape |
| › edit: `{}` → body; `{ link: null }` clears; `{ description: null }` → body; `{ rewardPoints: 20 }` alone ok | partial edit |
| › decide: decision `"approved"` → body; `[]` and 101 ids (copies of one) → 422 invalid_request; non-UUID → body; duplicates deduped first-seen; note `""`/`"  "`/null → null, 201 chars and `"a\nb"` → invalid_reason, NFD note → NFC | decide body |
| `src/lib/points/missions.test.ts` › missionRewardCap: manager → managerGrantCap, admin → adminGrantCap; mayManageMission: admin true (also memberless), manager creator true, manager other false, memberless manager false | pure rules |
| `src/app/api/missions/missions-routes.test.ts` › every export goes through withAuth | R7 |
| › a User gets 403 forbidden on POST create, PATCH, close, decide, GET manage; services not called | AC 1 (default of BQ 2), R7 |
| › User may GET list, detail, my-claims, POST claim, DELETE withdraw (service called with ctx sub/tier/access) | tiers |
| › non-UUID `[id]` → 404 without pool; no pool → 503 | boundary |
| › validator failures → 400 invalid_request / 422 invalid_mission with `field` / invalid_points / invalid_reason / 422 invalid_request; service not called | mapping |
| › each service refusal maps to its status and code exactly as the contract table (points_off 409, not_found 404, not_allowed 409, mission_closed 409, already_claimed 409, claim_not_pending 409, own_mission 422, no_linked_member 422, member_not_assignable 422, grant_limit 422 with limit/cap/remaining) | AC 5 |
| › create passes `today = workDateUtc7(now)`: at fake time `2026-12-09T17:00:00Z` a dueDate `"2026-12-09"` is refused (today is already 2026-12-10 UTC+7) | UTC vs UTC+7 |
| › success: 201 create/claim, 200 others, `Cache-Control: no-store`; decide returns the report verbatim | shapes |
| `src/server/points/missions-api.db.test.ts` › points off: every service returns 409 points_off; nothing written | PTS-02 |
| › create: Manager reward 50 ok, 51 → grant_limit per_grant cap 50 remaining null; Admin 500 ok, 501 → cap 500; memberless super-admin → no_linked_member; one audit row `mission.create`, entity `missions`, meta has no title/description/link | AC 1, PTS-03 cap |
| › edit: creator changes title + reward → audit `mission.edit` meta `{ changed: ["title","rewardPoints"] }`; same values again → 200, no audit; other Manager → not_allowed; Admin edits a Manager's mission with reward 400 (Admin cap) ok; closed → mission_closed; maxClaimants below takenCount accepted (acceptsClaims false) | AC 1, Assumptions 5–6 |
| › close: creator → closed + closed_at, audit `mission.close`; repeat → 200 no audit; other Manager → not_allowed; row still exists (never deleted) | AC 1 |
| › claim: 201 pending; again → already_claimed; withdraw then claim → already_claimed; creator → own_mission; closed → mission_closed; due `workDateUtc7(now) - 1` → mission_closed, due today → 201; max 1 with one pending → mission_closed, after it is rejected → another member 201; removal-pending member → member_not_assignable; memberless → no_linked_member | AC 2, OQ-150 |
| › claim race: max 1, two members claim in parallel (`Promise.all`, as `grants.db.test.ts` line 250) → one 201, one mission_closed; exactly 1 row | lock + fresh count |
| › withdraw: pending → withdrawn (decided_at null); repeat → 200 same; approved → claim_not_pending; no own claim → not_found | AC 2 |
| › decide approve: 3 pending → done 3, 3 ledger rows (`source mission`, `ref` claim id, amount = reward, actor = sub, reason = mission title), claims approved with decided_by/decided_at/note, 3 audit rows `mission.claim_decide`; re-send → all `replay: true` with the same ledgerEntryIds, still 3 ledger/audit rows | AC 3, D168 |
| › decide reject: no ledger row, note stored; approve after reject → not_pending; reject of an approved claim → not_pending | decisions final |
| › budget: settings budget 300, Manager already granted 260 this UTC+7 month, reward 20, 3 claims → done 2, skipped 1 over_budget (3rd in input order), remaining 0; Admin approver → no budget, remaining null; a grant in the previous month is not counted | AC 3, PTS-03 |
| › budget race: Manager with remaining 40, parallel `grantPoints(40)` and approve of 2 × reward 20 → total spent ≤ 40 | shared lock |
| › after close: approve still applies | OQ-150 |
| › permissions: non-creator Manager → not_allowed, nothing written; non-creator Admin applies; Admin who claimed another creator's mission approving own claim → own_claim; memberless super-admin approves → decided_by null, ledger actor = sub | AC 4, PTS-03 self rule |
| › deactivated claimant: approve → member_not_assignable (claim stays pending), reject → done | OQ-141 |
| › R6: org B mission id → 404 for detail/edit/close/claim/withdraw/decide, nothing written; org B claim id and a claim id of another mission in the same org inside a decide body → skipped not_found, the rest apply | AC 4, PTS-10 |
| › lists: open list for a User → pendingCount null, canManage false, waiting null; creator → pendingCount and waiting; manage view: Manager sees own open+closed only, Admin sees all; detail pendingClaims null for a non-creator Manager, list for creator; my-claims includes withdrawn | read contract |
| `src/server/points/grants.db.test.ts` (unchanged) | regression for the `lockGrantor` / `usedInMonth` move |

## Approach
1. **Errors and copy.** In `src/lib/api/error.ts`, add the five codes and `field?: string` to `ApiErrorBody.error`, with a
   doc comment saying that `invalid_mission` carries `field`. In `src/ui/copy/api.ts`, add one line per code:
   - `mission_closed`: "This mission is closed, full or past its due date."
   - `own_mission`: "You cannot claim your own mission."
   - `already_claimed`: "You already claimed this mission."
   - `claim_not_pending`: "This claim was already decided."
   - `invalid_mission`: "Check the mission fields."
2. **Lib types, rules and validators.** Create `src/lib/points/missions.ts` with the wire types and constants as in
   the API contract, `missionRewardCap`, and `mayManageMission({ tier, memberId }, createdById)`. The rule is
   `tier === "admin" || (memberId !== null && memberId === createdById)`, where tier is the token's (D127).
   `src/lib/validate/missions.ts`:
   - Follow `src/lib/validate/points.ts`. Use `isRecord` / `hasExactKeys` style, but with an allow-list here because
     the keys are optional.
   - Reuse `pointsReason` (lines 29–36) for the note.
   - Reuse `POINTS_VALUE_MIN/MAX` for the reward.
   - Use the same control-character regex as `CONTROL` for the title. For the description, allow `\n` and `\t`.
   - Return `{ ok: true, value } | { ok: false, kind: "body" | "points" | "reason" | "mission" | "ids", field? }`.
3. **Shared budget lock** (`src/server/points/grants.ts`):
   - Move the advisory-lock statement (lines 96–102) into `export async function lockGrantor(db, scope, sub)`, keeping
     the key string `'simap.points_grant:' || org || ':' || sub` unchanged.
   - Add `export` to `usedInMonth`.
   - `grantPoints` calls `lockGrantor(c, scope, ctx.sub)`.
   - `src/server/points/missions-sql.ts`: types come from lib (no SQL change).
4. **`src/server/points/missions.ts` basics.** Start the file with `import "server-only"`. Use `withTx`, `orgQuery`,
   `readPointsSettings`, `POINTS_OFF` / `POINTS_NOT_FOUND` (`history.ts` lines 19–22), `myMemberId`
   (`notifications/read.ts` lines 24–38), `writeAudit`, `insertLedgerRow` / `findLedgerRowByKey`, and the SIM-168
   helpers (`readMission`, `listOpenMissions`, `listMyClaims`, `listPendingClaims`, `countWaitingForCreator`,
   `MISSION_COLUMNS`, `TAKEN_COUNT_SQL`, `acceptsClaimsSql`). The caller is
   `ctx = { sub, tier, access }` from `AuthContext`, and `now: Date = new Date()` is injectable.
   - Every query is scoped by `scope` through `orgQuery` (R6). The member id always comes from `sub` in the scope org,
     never from the request.
   - Results follow `GrantResult`: `{ ok: true, status, value } | { ok: false, status, code, ... }`.
   - Every refusal returns before the first write (R7). After a write, only `ok: true` is returned, and unexpected
     errors throw, so the whole transaction rolls back.
5. **Reads** (no transaction; `readPointsSettings` first):
   - `listMissions`: `listOpenMissions` plus decoration. `isMine` and `canManage` come from `mayManageMission`.
     `pendingCount` uses one grouped query, `select mission_id, count(*) from mission_claims where org_id = $1 and
     status = 'pending' and mission_id = any($2::uuid[]) group by 1`, only for the items with `canManage`.
     `waiting` is `countWaitingForCreator` when tier ≥ manager and a member id exists, otherwise null.
   - `listManagedMissions`: a new query in this file using `MISSION_COLUMNS` and `TAKEN_COUNT_SQL`, scoped by `org_id`.
     It filters `m.created_by = $member` unless Admin, includes open and closed missions, and orders by
     `created_at desc, id desc` with the keyset of `history.ts` lines 79–81 and `page()`. Then the same decoration.
   - `listOwnClaims`: `listMyClaims`; a memberless caller gets an empty page.
   - `readMissionDetail`: `readMission` (null → 404) plus decoration. `pendingClaims` comes from `listPendingClaims`
     when `canManage`.
6. **Create, edit, close** (each in `withTx`):
   - **Create.** Check settings, then the member with `myMemberId` (null → `no_linked_member`). If `rewardPoints >
     missionRewardCap(tier, settings)`, return `grant_limit` (`per_grant`, `cap`, `remaining: null`). Then
     `insert … returning id`, `writeAudit({ action: "mission.create", entity: "missions", entityId })` with no meta,
     and return the detail.
   - **Edit.**
     1. Check settings.
     2. `select … from missions where org_id = $1 and id = $2 for update` (none → 404).
     3. Check `mayManageMission`, else `not_allowed`.
     4. Closed → `mission_closed`.
     5. Check the cap if `rewardPoints` is given. The cap is the editor's token tier (Assumption 5).
     6. Compute the changed field names against the locked row. If none changed, return 200 with no write.
     7. Otherwise run `update … set <only changed columns>` and `writeAudit("mission.edit", meta { changed })`.
   - **Close.** Lock the mission row as for edit, then check 404 and `not_allowed`. Already closed → 200 with no
     write. Otherwise run `update set status = 'closed', closed_at = now()` and `writeAudit("mission.close")`. There is
     no delete path anywhere.
7. **Claim and withdraw** (each in `withTx`):
   - **Claim.**
     1. Check settings.
     2. `select id, left_org_at, removal_requested_at from members where org_id = $1 and sub = $2 for key share`.
        Memberless or super_admin access → `no_linked_member`. Left or removal pending → `member_not_assignable`.
        Deactivated members never get here (wrapper `member_deactivated`).
     3. **Lock first, read second:** `select created_by from missions where org_id = $1 and id = $2 for update`
        (none → 404). Then, in a **separate statement** (a fresh READ COMMITTED snapshot after the lock wait), read
        `acceptsClaimsSql($3)` with `$3 = workDateUtc7(now)`. A single locked select with a count subquery would use
        the pre-wait snapshot and miss a claim committed meanwhile.
     4. `created_by = me` → `own_mission`.
     5. Any existing `(mission, member)` row → `already_claimed`.
     6. Not `acceptsClaims` → `mission_closed`.
     7. `insert into mission_claims … returning`, then return 201 `{ claim }`. There is no audit (OQ-147 lists
        decisions only) and no notification (OQ-142).
   - **Withdraw.** Check settings and the member, then check that the mission exists in the org (404). Then
     `select … from mission_claims where org_id = $1 and mission_id = $2 and member_id = $3 for update` (none → 404).
     - `withdrawn` → 200 with no write.
     - Not `pending` → `claim_not_pending`.
     - Otherwise `update set status = 'withdrawn'` and return 200. There is no audit.
8. **Bulk decide** (`decideClaims`, one `withTx`; the lock order is fixed to avoid deadlocks: advisory lock → mission
   row `for share` → claim rows `for update` ordered by id):
   1. `lockGrantor(c, scope, sub)`.
   2. Check settings.
   3. Lock the mission row `for share`, which blocks a concurrent reward edit (404 if missing).
   4. `deciderMemberId = myMemberId(…)` (null for a memberless super-admin). `mayManageMission` fails →
      `not_allowed`.
   5. Read `reward_points` and `title` in a fresh statement.
   6. Lock the claims: `select c.id, c.member_id, c.status, mb.status as member_status, mb.left_org_at,
      mb.removal_requested_at from mission_claims c join members mb on mb.org_id = c.org_id and mb.id = c.member_id
      where c.org_id = $1 and c.mission_id = $2 and c.id = any($3::uuid[]) order by c.id for update of c`.
   7. `remaining`: if tier is `manager`, `remainingBudget(settings.managerMonthlyBudget, await usedInMonth(c, scope,
      sub, now))`; otherwise null. The per-grant cap is not checked at decide (spec: create and edit only).
   8. For each id in input order:
      - Not among the rows → skip `not_found`.
      - Status already equals the target (`approved` / `rejected`) → `done` with `replay: true`. For an approval, the
        ledger id comes from `findLedgerRowByKey(member, "mission", claimId)`. Nothing is written.
      - Other non-pending status → skip `not_pending`.
      - **Approve**, checked in this order:
        - `member_id === deciderMemberId` → `own_claim`.
        - Claimant not `active`, or left, or removal pending → `member_not_assignable`.
        - Manager and `reward > remaining` → `over_budget`.
        - Otherwise:
          1. `update mission_claims set status = 'approved', decided_by = $decider, decided_at = now(), note = $note
             where … and status = 'pending'`.
          2. `insertLedgerRow({ memberId, amount: reward, source: "mission", ref: claimId, reason: title, actor: sub
             })`.
          3. If `inserted: false`, run `findLedgerRowByKey`. If a row is found, use its id; if not, throw (never treat
             0 rows as a replay, `ledger.ts` lines 38–39).
          4. `remaining -= reward`.
          5. `writeAudit({ action: "mission.claim_decide", entity: "mission_claims", entityId: claimId, meta: {
             missionId, memberId, decision: "approve", amount: reward, ledgerEntryId } })`.
      - **Reject:** update to `rejected` the same way, then audit with `{ missionId, memberId, decision: "reject" }`.
        The ledger and the budget are not touched.
   9. Return 200 `DecideReport`. Skips are results, not HTTP errors. No notification (Blocking question 1 default).
9. **Routes.**
   - Use the template of `src/app/api/points/grants/route.ts` lines 1–42 and `admin/points/members/[id]/route.ts`
     lines 11–22 (`withAuth<{ id: string }>`, `await route.params`, `isCanonicalUuid`).
   - The route computes `today = workDateUtc7(new Date())` for the validators.
   - `grant_limit` and `invalid_mission` bodies are built as in grants lines 33–38.
   - Imports: route → server, lib only (R1).
10. **Checks.** Run `pnpm format:check`, `pnpm typecheck && pnpm check:layers`, `pnpm test`, `pnpm build`, and
    `pnpm test:db` against the local compose DB after `pnpm migrate` (SIM-168 migration applied). Record the results
    in the impl-log.

Rules:
- R1: lib types are shared, and the server and routes respect the layers.
- R3: no config.
- R4: notifications and the removed-member cleanup are left out (follow-ups).
- R5: tests above.
- R6: `orgQuery` everywhere; org B ids → 404 / `not_found`; roles only from `ctx.tier`.
- R7: wrapper-only 401/403, and every refusal comes before any write.
- R2: no schema change.

## Specialist input used
From `consult-api-platform-engineer.md`:
- **Adopted:**
  - grants.ts as the template, with the same sequence (withTx → lock → settings → checks → ledger → audit).
  - Export `lockGrantor` / `usedInMonth`; no SQL copy.
  - `ref` = claim id, `actor` = sub, and the `inserted: false` → `findLedgerRowByKey` rule.
  - The per-grant cap at create and edit only, the Admin cap for Admins, and the monthly budget at approval only.
  - One transaction per bulk call with per-claim skips, input order, and claim locks in id order.
  - Reward read at decision time.
  - Rejection never touches the budget or the ledger.
  - `member_not_assignable` for a claimant who left.
  - `already_claimed` / `own_mission` / `mission_closed` codes.
  - pending + approved count toward full.
  - `for update` on the mission for claims.
  - claimIds 1–100, note like the reasons.
  - Close again = 200 no-op.
  - Edit of a closed mission → `mission_closed`.
  - One audit row per decided claim.
  - No audit on claim or withdraw.
  - Member ids, never subs, on the wire.
  - The concurrency test (grant + approve).
- **Changed:**
  - Route paths. `/claims/mine` is kept for withdraw. Added `/missions/manage`, because closed missions with pending
    claims must stay reachable, and `/missions/my-claims`.
  - Field names follow SIM-168's `rewardPoints` / `maxClaimants` / `dueDate`.
  - The decide result uses the DEV-14 `done`/`skipped` report shape instead of `results[]`.
  - `wrong_mission` is merged into `not_found`, so an id from another mission and an id from another org look the same
    (R6).
  - Added `own_claim`, because an Admin who claimed could otherwise approve their own claim (PTS-03 self rule).
  - An approve re-send returns `done` with `replay: true` and the existing ledger id, instead of `not_pending`. This
    matches D168's "returns the first result" (consult Q3).
  - `member_not_assignable` applies to approve only. Reject stays allowed (OQ-141 "pending claims stay decidable").
  - Link limit 2,048 (the SIM-168 DB check) instead of 2,000.
  - A user-tier claim from a left or removal-pending member is refused (consult did not cover it).
  - The claim count is read in a separate statement after the lock (a READ COMMITTED snapshot detail).
- **Rejected:**
  - An optional `requestId` on create (consult Q6). It is not in the spec, and D168 covers ledger writes only; the UI
    disables the button.
  - Bulk-size 422 `bulk_too_many` / `bulk_empty`, whose copy talks about devices. 422 `invalid_request` is used
    instead, because the UI never sends these.

## Assumptions
1. **Builds on the SIM-168 plan** (`/home/user/simap-wt168/work/tickets/SIM-168/plan.md`, branch `ticket/SIM-168`, not
   merged).
   - Table and column names (`missions.reward_points`, `max_claimants`, `due_date`, `status`, `created_by`,
     `closed_at`; `mission_claims.status`, `note`, `decided_by` nullable, `decided_at`), constraints
     (`missions_closed_check`, `mission_claims_decided_check`, unique `(org_id, mission_id, member_id)`) and the
     helpers in `src/server/points/missions-sql.ts` (`MISSION_COLUMNS`, `TAKEN_COUNT_SQL`, `acceptsClaimsSql`,
     `readMission`, `listOpenMissions`, `listMyClaims`, `listPendingClaims`, `countWaitingForCreator`) are taken from
     it.
   - SIM-168 flags handled here: mission row `for update` on claim (Approach 7); API-only rules for creator-cannot-claim,
     full / closed / past-due, no status change after a decision (`not_pending` / `claim_not_pending`) and no delete
     path; `decided_by` null for a memberless super-admin.
   - If the merged SIM-168 differs, the implementer follows the merged code and records it in the impl-log. SIM-169
     must branch from `main` after SIM-168 merges.
2. **Hotspots.**
   - `src/server/points/missions-sql.ts` (SIM-168, PLANNING). Types are moved to lib here, so expect a rebase.
   - `src/lib/api/error.ts` and `src/ui/copy/api.ts` are appended to by many tickets; SIM-170 (PLANNING) consumes them.
   - `src/server/points/grants.ts` was last changed by merged SIM-146 and has no open ticket.
3. **`ref` = claim id, no request id in the decide body.** PTS-06 and §4 say "ref = claim id". D168 says human-started
   writes, including mission claim decisions, carry a browser request id as `ref`. The claim id gives the same
   guarantee: one approval row per claim, and a re-send writes nothing and returns the first ledger id. Ming may
   prefer a request id; that needs no schema change.
4. **One claim ever per member per mission** (OQ-150 "no repeats", SIM-168 Assumption 1). A withdrawn or rejected
   claim frees the slot for others, but the same member gets `already_claimed`.
5. **Reward cap at edit uses the editor's token tier.** An Admin editing a Manager's mission is checked against
   `adminGrantCap`. The creator's tier is not stored, and `members.tier` must not be read (D127). Lowering caps later
   does not affect existing missions.
6. **Reward edits while claims are pending.** Approvals pay the reward in force at decision time, and approved claims
   are unchanged. A `maxClaimants` edit below `takenCount` is accepted and only stops new claims. A `dueDate` on create
   or edit must be today (UTC+7) or later. Bounds the spec does not state, chosen to match the DB and the UI:
   `maxClaimants` ≤ 1000, link ≤ 2,048.
7. **Deactivated, left or removal-pending claimant:** approve is skipped with `member_not_assignable` and the claim
   stays pending; reject is allowed (OQ-141). Cancelling a removed member's pending claims stays a follow-up (SIM-168
   Assumption 8).
8. **The ledger `reason` for a mission row is the mission title at approval time.** The title fits the 1–200 check
   (ledger migration lines 36–38), so a member's history shows which mission paid.
9. **Waiting count** is the claims on missions the caller created (spec: "the creator"), including closed missions. An
   Admin finds other creators' pending claims through `/api/missions/manage` (`pendingCount`).
10. **Audit `meta`:**
    - create and close: none (ids only, as the AC says).
    - edit: `{ changed: [field names] }`, names only and no values.
    - decide: ids, the decision and the amount (PTS-10 allows ids and amounts).
11. A memberless D86 super-admin cannot create or claim (`no_linked_member`, as `requests.ts` line 125). As Admin, they
    may edit, close and decide (`decided_by` null).
12. **Closed missions** are readable by any active member through the detail route (a claimant may follow up). The
    member list shows open missions only.

## Blocking questions
1. **Notify the claimant when a claim is approved or rejected?** This is a spec conflict.
   - PTS-06 (line 2118): "The Missions list shows the creator a count of claims waiting for them; no NTF-01 per claim
     (OQ-142)."
   - OQ-142 (line 2743, answered by D167): "NTF-01 for a manual grant or reversal, a mission claim decision and kudos
     received; none for auto credits, new missions or new claims".
   - NTF entry (lines 1267–1269): "a member is notified … when their mission claim is approved or rejected (PTS-06) …
     new missions and new claims notify nobody."
   - The ticket's out-of-scope line reads only PTS-06 ("Notifications per claim (OQ-142: none)"). Read together, the
     spec means "no notification for a *new* claim; the claimant *is* notified of the decision". Under CLAUDE.md the
     spec wins over the ticket.
   - **Default:** yes, notify the claimant, but in a follow-up ticket ("Mission claim decision notifications", right
     after SIM-170). That ticket adds the migration widening `notifications_kind_check` with `mission_claim_approved`
     / `mission_claim_rejected` (SIM-146's migration header line 5: "Mission and kudos kinds are added by their own
     tickets"), the lib builders and kinds, the bell text, and the `writeNotifications` call in `decideClaims`.
     SIM-169 writes no notification and stays Medium with no migration.
   - Alternative A: do it in SIM-169. This adds `db/migrations/2026121010xxxx_mission_notifications.sql`, a
     `src/lib/notifications/types.ts` / `build.ts` change and one call per decided claim (after the claim update,
     inside the transaction). The ticket becomes **High** (plan-approval gate, no auto-merge) and grows by about 150
     lines.
   - Alternative B: no notification at all. OQ-142 and the NTF entry are then amended in the spec.
2. **How is a User refused create, edit, close and decide?** AC 1 says "a User is refused (422 `not_allowed`)".
   - The merged points routes use `withAuth(…, { tier: "manager" })`, so a User gets 403 `forbidden` from the wrapper
     (`src/app/api/points/grants/route.ts` line 41; tested in `points-routes.test.ts` lines 69–87).
   - DEV-14 bulk routes use tier `user` and a 422 `not_allowed` before any write (`devices/bulk/take-back/route.ts`
     lines 12–15).
   - Both satisfy R7.
   - **Default:** the wrapper's 403 `forbidden` (tier `manager`), as the grants route does. Under D7 / spec line 214,
     a 403 makes the client re-mint the token once, so a Manager who was promoted a moment ago succeeds without
     signing in again. 409 `not_allowed` stays the domain refusal for "a Manager who is not the creator". AC 1 then
     reads "a User is refused by the auth wrapper (403 `forbidden`); a non-creator Manager gets 409 `not_allowed`".
   - Alternative: keep the AC. The routes use tier `user` and return 422 `not_allowed` when `ctx.tier` is `user`,
     before the pool. The only changes are the four route files and the route test.

## Split proposal
Recommended: two implement/review cycles on this one plan, with no re-plan, as SIM-146 did. The estimate is about
2,000 changed lines:
- About 950 lines of product code: lib types and rules ~110, validators ~170, `missions.ts` ~450, 8 route files ~200,
  grants.ts ~15, errors and copy ~15.
- About 1,050 lines of tests.

That is over one cycle (~400–600 lines).

- **Slice A: missions and claims** (first commit or PR):
  - Approach 1, 2, 3 (types move only, not the `lockGrantor` export), 4, 5, 6, 7 and 9.
  - Routes `missions`, `missions/manage`, `missions/my-claims`, `missions/[id]`, `[id]/close`, `[id]/claims` and
    `[id]/claims/mine`, with their tests.
  - Covers AC 1, AC 2, and AC 4 and AC 5 for these routes. About 1,150 lines.
- **Slice B: bulk decide** (second):
  - Approach 3 (the `lockGrantor` / `usedInMonth` export), 8, and the `[id]/claims/decide` route.
  - The decide, budget, R6 claim-id and race tests.
  - Covers AC 3, and AC 4 and AC 5 for decide. About 850 lines.

The orchestrator may run both slices on `ticket/SIM-169` as two commits with one review at the end. SIM-170 is planned
against the full API contract above either way.
