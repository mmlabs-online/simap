Status: READY

# Plan — SIM-233: Members page selection and bulk grant dialog (PTS-15)

## Scope summary
From `docs/spec-v1.md` PTS-15 (l.3207-3235):
- **Who.** "Only an Admin (including the D86 super-admin grant) selects members on the Members page (MEM-01) and runs a
  bulk grant; a Manager or User ... sees no selection checkboxes or bulk action bar. ... While points are off the action
  is hidden and the API answers 409 `points_off` (PTS-02)."
- **Selecting.** "The Admin either ticks members by row checkbox (at most 1,000 per action, as DEV-14) or uses **Select
  all**, which grants every active member of the org, whatever the list's filter or page; the server resolves "all" when
  it runs (OQ-293). Pending invitations, deactivated members and members who left or whose removal is pending are never
  selectable ..."
- **One amount, one reason.** "A dialog takes one whole positive amount and one required reason (1–200 code points,
  NFC), and before confirming shows the recipient count and the total ("Give 5 cookies to 42 members, 210 cookies in
  total"). The amount must be within the Admin per-grant cap ...: above it 422 `grant_limit`, nothing written."
- **Skip invalid members.** "The response lists the granted count and the skipped members (id, reason); the dialog shows
  them."
- **UI and copy.** "Clean UI kit (D52); selection bar "Give cookies (N)" and **Select all** "Give cookies to all active
  members (N)"; keyboard-operable, screen-reader labelled, works at 390 px. Words in `src/ui/copy/points.ts` (D36),
  cookie wording per PTS-11."
- MEM-01 (l.609-610): "An Admin selects members on the Members page (row checkboxes or Select all) to give them cookies
  in one bulk grant (PTS-15, D217); Managers and Users see no selection."
- Decisions: D217 (Admin only, "Chọn nhiều + cả org"), D52, D36, D168 (one request id per submit), D127 (no
  authorization from `members.tier`; the UI gate uses `session.tier`).

Contract used (SIM-232, implemented in this tree, `src/app/api/points/grants/bulk/route.ts`,
`src/lib/points/bulk-grant.ts`):
- `POST /api/points/grants/bulk` `{memberIds: uuid[1..1000], amount, reason, requestId}` or `{all: true, amount, reason,
  requestId}` → 200 `{granted, skipped: [{id, code}]}`, codes `self_grant | inactive | not_found | not_allowed`.
  Errors: 400 `invalid_request`; 422 `bulk_empty`, `bulk_too_many`, `invalid_points`, `invalid_reason`, `grant_limit`
  `{limit: "per_grant", cap, remaining: null}`, `not_allowed` (non-Admin); 409 `points_off`; 503.
- `GET` same route → `{recipients, ownMemberId: uuid | null}`.
- Types to import (lib, allowed from ui under R1): `BulkGrantReport`, `BulkGrantPreview`, `BulkGrantSkipCode`,
  `BULK_GRANT_MAX_IDS` from `@/lib/points/bulk-grant`.

Settled by the orchestrator (not reopened):
1. **Select all** is always shown to the Admin, even with a search or filter; its dialog says it applies to all active
   members, not the filtered list.
2. The header checkbox selects the **loaded selectable** rows only (not the server "all").
3. Ticks are kept across filter and search changes, but ids no longer loaded are dropped after a reload.
4. "Give cookies (N)" appears only with at least 1 tick.
5. The self row shows a **disabled** checkbox with an sr-only reason.
6. A super-admin with no member row sees the bulk UI (`ownMemberId` null, no self row).
7. Skipped members without a loaded name show a generic label.
8. The visible skipped list is capped: the first 50, then "and N more".

Correction to the ticket: the Technical notes say the members list "is not paginated". It **is** paginated
(`useMembers.ts:64-80` `loadMore`, `MembersView.tsx:152-158` "Load more"). So the Select-all N comes from the SIM-232
GET, not from `items.length`.

## Acceptance criteria → verification
| # | Criterion | How the reviewer verifies it |
|---|---|---|
| 1 | Only an Admin with points on sees checkboxes, the selection bar and Select all; Managers and Users see none | `MembersView.test.tsx › bulk: no checkbox, bar or Select all without the bulk prop (Manager, User, points off)`; `› bulk: Admin sees the header checkbox, row checkboxes and "Give cookies to all active members (42)"`; code read: `MembersPage` passes `bulk` only when `session.tier` is admin (`atLeastTier(session.tier, "admin")`) **and** `usePointsGate().on` **and** the preview loaded |
| 2 | Pending invitations and deactivated members have no checkbox; the granting Admin's own row can't be ticked | `member-selection.test.ts › isSelectable` and `› toggleOne ignores self and non-selectable rows`; `MembersView.test.tsx › bulk: deactivated, left and removal-pending rows have no checkbox; the self row has a disabled checkbox with the sr-only reason`; `PendingInvitations` is unchanged (code read: no checkbox there) |
| 3 | The dialog validates amount and reason, shows recipient count and total before confirming, and a double click sends one request id | `bulk-grant-form.test.ts › bulkConfirm` (valid, invalid amount → null, singular/plural, all mode, unsafe total → null); `› validation reuses validateGrantForm (0, 1.5, over cap, empty reason, 201 code points)`; `› createBulkSubmitter: a second submit while in flight sends nothing; the id is kept after a network error or 5xx and rotated after 2xx and 4xx`; `BulkGrantDialog.test.tsx › form view shows the confirm line linked to submit; submit disabled while limits or the count load and when the count is 0` |
| 4 | After submit the dialog shows the granted count and each skipped member with a readable reason; a 422 `grant_limit` shows the cap error and grants nothing | `bulk-grant-form.test.ts › bulkResultView` (names from the snapshot, generic label, every reason code, unknown code fallback, cap at 50 + "and N more"); `BulkGrantDialog.test.tsx › result view lists granted and skipped`; `points-errors.test.ts › bulkGrantErrorAction: grant_limit per_grant → inline cap text; points_off → points-off; bulk_empty / bulk_too_many → member wording; other codes → apiErrorMessage`; "grants nothing" is the server's guarantee (SIM-232 DB test) and the dialog stays on the form with the error (code read) |
| 5 | Keyboard-operable, screen-reader labelled, targets ≥ 44 px, works at 390 px; copy in `src/ui/copy/points.ts` | `MembersView.test.tsx › bulk: checkboxes are native inputs inside a min-h-control min-w-11 label with "Select <name>"; the header checkbox has the sr-only "Select all loaded active members"; the bar sits outside the scrolling table and wraps (flex-wrap)`; `copy.test.ts` (existing, l.60-71) stays green with the new `pointsCopy.bulk` strings (no "points/thanks/kudos"); code read: no literal UI strings in the new components; local run at 390 px in browser devtools: bar reachable, buttons wrap, dialog fits |

Run: `pnpm format:check`, `pnpm typecheck && pnpm check:layers`, `pnpm test`, `pnpm build`.

## Ming verification after merge
- On a real phone (390 px) and with VoiceOver or NVDA: tick members, use Select all, grant, read the result; check the
  self row is announced as not selectable.
- As a Manager and a User on the hosted app: no checkboxes, no bar, no Select all.
- One real Select-all gift in a test org: the result count matches the members who got the notification.

## Files to create / modify
| File | Change | Required because | High path? |
|---|---|---|---|
| `src/ui/members/member-selection.ts` (new) | Pure selection model. `type Selection = { ids: ReadonlyMap<string, string> }` (id → display name snapshot taken at tick time, for the result names and ticks hidden by a filter). `EMPTY_SELECTION`; `isSelectable(m, selfId)` = `canGrantTo(m)` (`grant-form.ts:70-72`) and `m.id !== selfId`; `toggleOne(sel, m, selfId)` (no-op for non-selectable; adding refused at `BULK_GRANT_MAX_IDS`); `headerState(sel, items, selfId)` → `none \| some \| all` over loaded selectable rows; `toggleLoaded(sel, items, selfId)` (all loaded selectable ticked → untick those; else tick them up to the cap; ticks not in `items` are left alone); `reconcile(sel, items, selfId, queryChanged)` (query changed → keep everything; same query reloaded → keep only ids loaded and selectable); `atCap(sel)`; `hiddenCount(sel, items)` | AC2, settled 2, 3; pure logic first (rule 6). Model is `src/ui/devices/device-selection.ts` (which instead clears on filter change, so not reused) | no |
| `src/ui/members/member-selection.test.ts` (new) | Unit tests | R5 | no |
| `src/ui/members/useBulkGrant.ts` (new) | Client hook used by `MembersPage`: when `enabled` (Admin + points on) reads `pointsApi.bulkGrantPreview()` once and on `refresh()`; state `loading \| ready{recipients, ownMemberId} \| error`; `points_off` → `usePointsGate().markOff()`; `not_allowed` → treat as disabled (stale tier). Holds `Selection` state and runs `reconcile` when `members.status` becomes `ready` (tracks the last ready query key to know `queryChanged`). Returns the `BulkControl` for the view (or `null`), the dialog target `{mode: "ids", ids, names} \| {mode: "all"} \| null`, `open(...)`, `close()`, `finish(report, amount)` (clears the selection, refreshes the preview) | Keeps the `MembersPage` diff small (consult: hotspot); settled 3, 6 | no |
| `src/ui/members/MembersView.tsx` | Add `bulk?: BulkControl \| null` to `MembersViewProps` (l.21-61) with `{ selection header state, isTicked(id), selectable(m), isSelf(m), atCap, tickedCount, hiddenCount, recipients, onToggle(m), onToggleLoaded(), onGiveSelected(), onGiveAll() }`. Render, only when `bulk` is set: (a) a `BulkGrantBar` between the filters (l.77-95) and the status line (l.97), outside the scrolling `Card` so it stays reachable at 390 px; (b) a leading `<th scope="col">` header checkbox (pattern `DeviceTable.tsx:21-45`, indeterminate on `some`, sr-only label) at l.130 and a leading `<td>` in `MemberRow` (l.187): selectable → checkbox; self → disabled checkbox + `aria-describedby` sr-only reason; otherwise an empty cell. Checkbox: native `<input type="checkbox" className="size-5">` inside `<label className="flex min-h-control min-w-11 items-center justify-center">`, `aria-label` "Select {name}"; disabled when `atCap` and not ticked | AC1, AC2, AC5 | no |
| `src/ui/members/BulkGrantBar.tsx` (new) | Pure bar: `<div role="region" aria-label=… className="flex flex-wrap items-center gap-3">`; polite count text (`aria-live="polite"`, "N selected" only when N ≥ 1, plus the hidden-by-filter hint when `hiddenCount > 0`); "Give cookies (N)" `Button` only when N ≥ 1; "Give cookies to all active members (N)" `Button variant="tonal"` always, disabled when `recipients === 0`; the 1,000-limit hint when `atCap`. Default `Button` size (min-h-control) | AC1, AC5; settled 1, 4 | no |
| `src/ui/members/MembersView.test.tsx` | Add a `describe("MembersView bulk grant (PTS-15)")` block | R5 | no |
| `src/ui/members/MembersPage.tsx` | `const bulkAllowed = !!session && atLeastTier(session.tier, "admin") && usePointsGate().on` (separate from `pointsOn` l.41, which includes Managers); `useBulkGrant(pointsApi, bulkAllowed, members, query)`; pass `bulk={bulk.control}` to `MembersView` (l.74-108); render `<BulkGrantDialog>` next to `GrantPointsDialog` (l.110-120) with `onFinish` → `bulk.finish`, `setNotice(pointsCopy.bulk.notice(...))`, `void members.reload()`; `onClose` → `bulk.close()` | AC1 wiring | no |
| `src/ui/points/bulk-grant-form.ts` (new) | Pure helpers: `type BulkTarget = {mode: "ids"; ids: string[]} \| {mode: "all"}`; `type BulkGrantBody` (the two POST shapes); `toBulkGrantBody(draft, target, requestId)` (amount `Number(trim)`, reason `normalize("NFC").trim()` as `toGrantInput` `grant-form.ts:60-67`); `bulkTotal(amount, count)` → number or null when not `Number.isSafeInteger`; `bulkConfirm(draft, count, mode)` → the confirm line or null (amount not `^[1-9]\d*$`, count null/0, total unsafe); `createBulkSubmitter({send, newId})` → `{ submit(body without requestId) }` that returns `null` (nothing sent) while a send is in flight and applies `nextRequestId(submitOutcome(r))` (`request-id.ts:4-14`) after each answer; `bulkResultView(report, nameOf, cap = 50)` → `{granted, rows: {id, name, reason}[], more}` with `pointsCopy.bulk.reasons[code] ?? reasonFallback` and `nameOf(id) ?? pointsCopy.bulk.unknownMember` | AC3, AC4; rule 6; settled 7, 8 | no |
| `src/ui/points/bulk-grant-form.test.ts` (new) | Unit tests | R5 | no |
| `src/ui/points/BulkGrantDialog.tsx` (new) | Same View/Inner split as `GrantPointsDialog.tsx` (l.38-83, l.114-182). `BulkGrantDialogView` (pure) on one `EntityFormDialog`: **form** state = title, all-mode note, `adminSummary(cap)` line, `DialogField` amount (`pointsCopy.grant.pointsLabel`, `inputMode="numeric"`), `DialogTextarea` reason with hint and `n/200` counter (`reasonLength`, `REASON_MAX`), the confirm line in a `<p id aria-live="polite">` linked by `submitDescribedBy`; submit disabled while limits or (all mode) the count load or the count is 0; `dismissible={!submitting}`. **result** state = `showCancel={false}`, submit label "Close" (submit → `onFinish`), `<div role="status">` with the granted line and a `<ul>` of skipped rows, then "and N more". `BulkGrantDialog({target, names, api, onClose, onFinish})` returns null for no target and keys `Inner` per open (fresh request id). `Inner`: loads `api.limits()` (as l.140-155); all mode also loads `api.bulkGrantPreview()` for a fresh count; validates with `validateGrantForm(draft, limits)` (`grant-form.ts:25-57`; Admin `remaining` is null); submits through `createBulkSubmitter`; maps refusals with `bulkGrantErrorAction` | AC3, AC4, AC5; ticket "Reuse the existing single grant dialog fields" | no |
| `src/ui/points/BulkGrantDialog.test.tsx` (new) | `renderToStaticMarkup` view tests (as `GrantPointsDialog.test.tsx:1-21`) | R5 | no |
| `src/ui/points/points-member-api.ts` | Add `bulkGrantPreview: () => call("/api/points/grants/bulk", readBulkPreview)` and `bulkGrant: (body: BulkGrantBody) => call("/api/points/grants/bulk", readBulkReport, post(body))` next to `grant` (l.264). Readers: preview = `isNum(recipients)` and `ownMemberId` string or null; report = `isNum(granted)` and `skipped` an array of `{id: string, code: string}` (unknown codes kept, shown with the fallback reason). Error fields (`limit`, `cap`, `remaining`) already parsed by `call` (l.206-219) | AC3, AC4 | no |
| `src/ui/points/points-member-api.test.ts` | Paths, methods, bodies and readers for the two new calls (the `fake` fetcher l.11-23) | R5 | no |
| `src/ui/points/points-errors.ts` | Add `bulkGrantErrorAction(r)`: `points_off` → points-off; `grant_limit` with `per_grant` + `cap` → inline `pointsCopy.refusals.perGrant(cap)`; `bulk_empty` / `bulk_too_many` → inline `pointsCopy.bulk.empty` / `tooMany` (the `apiErrorMessage` texts at `copy/api.ts:137-138` say "devices"); anything else → inline `apiErrorMessage(code)`. Not `grantErrorAction` (l.18-46), which turns `not_found` into "gone" | AC4 | no |
| `src/ui/points/points-errors.test.ts` | Cases for `bulkGrantErrorAction` | R5 | no |
| `src/ui/copy/points.ts` | Add `bulk: {…}` after `grant` (l.150-171), using `cookies()` / `cookieNumber()` from `./cookies`: `region` ("Give cookies to members"), `selected(n)`, `hiddenByFilter(n)`, `giveSelected(n)` ("Give cookies (N)"), `giveAll(n)` ("Give cookies to all active members (N)"), `selectOne(name)` ("Select {name}"), `selectLoaded` ("Select all loaded active members"), `selfReason` ("You can't give cookies to yourself."), `capHint` (1,000 limit), `titleSelected`, `titleAll`, `allNote` ("This gives cookies to every active member of the organization, not only the members in the current list."), `confirm(amount, count)` ("Give 5 cookies to 42 members, 210 cookies in total."), `confirmAll(amount, count)` ("Give 5 cookies to all 42 active members, 210 cookies in total."), `countLoading`, `submit` ("Give cookies"), `submitting`, `resultGranted(count, amount)`, `skippedHeading(n)`, `more(n)` ("and N more"), `close`, `notice(count, amount)`, `reasons: Record<BulkGrantSkipCode, string>`, `reasonFallback`, `unknownMember`, `empty`, `tooMany`. Plural "member/members" via a local helper. No "points", "thanks", "kudos" (`copy.test.ts:60-71`); the granter is never named (D217) | AC5, D36, PTS-11 | no |

Files are not touched: `src/ui/members/PendingInvitations.tsx` (separate list, no checkboxes), the API (SIM-232).

## Data model / migration
None.

## API contract
None changed. This ticket calls the SIM-232 contract quoted in Scope summary (POST and GET `/api/points/grants/bulk`).

## Tests to write
| Test (file › name) | Covers |
|---|---|
| `member-selection.test.ts › isSelectable` | active → true; deactivated, `leftOrgAt` set, `removalPending` → false; self id → false; `selfId` null (super-admin) → only `canGrantTo` |
| `member-selection.test.ts › toggleOne` | ticks and unticks; ignores self and non-selectable; snapshot keeps the display name (Vietnamese "Nguyễn Thị Lan" kept as is); at 1,000 ticks adding is refused, unticking still works |
| `member-selection.test.ts › headerState / toggleLoaded` | none/some/all over loaded selectable rows only (self and deactivated excluded); toggle from none/some ticks loaded selectable rows; from all unticks them but keeps ticks not in `items`; never exceeds 1,000; empty or all-unselectable list → none and no change |
| `member-selection.test.ts › reconcile` | query changed → ticks kept even if not in `items`; same query reload → ids not loaded dropped, ids now deactivated dropped; `hiddenCount` counts ticks not in `items` |
| `bulk-grant-form.test.ts › bulkConfirm` | "Give 5 cookies to 42 members, 210 cookies in total."; "Give 1 cookie to 1 member, 1 cookie in total."; thousands separators ("1,000 members"); all mode wording; amount "", "0", "1.5", "-3", " 5 " (trimmed ok) ; count null or 0 → null; total above `Number.MAX_SAFE_INTEGER` → null |
| `bulk-grant-form.test.ts › toBulkGrantBody` | ids mode `{memberIds, amount, reason, requestId}` with exactly those keys; all mode `{all: true, amount, reason, requestId}`; NFD reason ("Cảm ơn" in NFD) sent NFC and trimmed |
| `bulk-grant-form.test.ts › createBulkSubmitter` | two `submit` calls before the first resolves → `send` called once and the second returns null; same id reused after a network failure (`status: null`) and a 503; new id after 200 and after 422 `grant_limit`; a later submit after resolution sends again |
| `bulk-grant-form.test.ts › bulkResultView` | granted count; rows in response order with names from `nameOf`; missing name → `unknownMember`; each code (`self_grant`, `inactive`, `not_found`, `not_allowed`) → its reason; unknown code → `reasonFallback`; 120 skips → 50 rows and `more: 70`; 0 skips → empty rows |
| `points-errors.test.ts › bulkGrantErrorAction` | `grant_limit` per_grant cap 500 → "A single grant can be at most 500 cookies."; `points_off` → points-off; `bulk_empty`, `bulk_too_many` → member wording; `not_allowed`, `invalid_reason`, `unavailable` → `apiErrorMessage` text |
| `points-member-api.test.ts › bulk grant calls` | GET and POST hit `/api/points/grants/bulk` with the body as given; reader rejects a body without `granted` or with a malformed `skipped` (→ `internal`); preview reader accepts `ownMemberId: null`; a 422 `grant_limit` body yields `{code, status: 422, limit: "per_grant", cap}` |
| `BulkGrantDialog.test.tsx › form view` | title per mode; all-mode note present only in all mode; Admin cap line; confirm line present and `aria-describedby` on submit; submit disabled while `limits` null, while count null, and when count 0; counter "n/200"; error renders in the alert line |
| `BulkGrantDialog.test.tsx › result view` | granted line, skipped heading and rows with reasons, "and 70 more", no Cancel button, Close is the only button, `role="status"` present |
| `MembersView.test.tsx › bulk: hidden without the bulk prop` | no `type="checkbox"`, no "Give cookies" text for Manager, User and points-off renders (AC1) |
| `MembersView.test.tsx › bulk: Admin view` | header checkbox with sr-only label; one checkbox per active row with `aria-label="Select Lan"`; deactivated, left and removal-pending rows have no checkbox; self row checkbox `disabled` with the sr-only reason; "Give cookies to all active members (42)" present; "Give cookies (N)" absent at 0 ticks and present at 2; at cap unticked boxes are disabled and the hint shows; the bar is rendered before the table's scroll container; checkbox wrapped in a `min-h-control` label |
| `src/ui/copy/copy.test.ts` (unchanged, must stay green) | `pointsCopy.bulk` has no banned words |

## Approach
1. **Copy** (`pointsCopy.bulk`) first so every later file imports text, never literals (D36).
2. **Pure modules + tests** (rule 6): `member-selection.ts`, `bulk-grant-form.ts`, `bulkGrantErrorAction`. Import
   `BULK_GRANT_MAX_IDS` and the types from `@/lib/points/bulk-grant`; do not redefine them.
3. **API client**: `bulkGrantPreview` and `bulkGrant` in `points-member-api.ts`, plus tests.
4. **Dialog**: `BulkGrantDialog.tsx` View/Inner. One `EntityFormDialog` stays mounted across form → result so the
   native `<dialog>` keeps focus and returns it to the opener on close (`EntityFormDialog.tsx:66-76`). Outcomes:
   200 → result view; `points_off` → `markOff()` and close (as `GrantPointsDialog.tsx:171-175`); any other refusal →
   inline error, form kept, nothing granted. Request id: one per `Inner` mount, kept on an unknown outcome so a retry
   replays (D168), rotated after a definite answer.
5. **View**: `BulkGrantBar.tsx` and the checkbox column in `MembersView.tsx`, gated only on the `bulk` prop.
6. **Page**: `useBulkGrant.ts` and the `MembersPage.tsx` wiring. The UI gate is `session.tier` + points on (D127: never
   `isAdmin`/`members.tier`). The server stays the authority (422 `not_allowed`).
   - Self id: `ownMemberId` from the GET preview. The bulk UI renders only once the preview is `ready`, so the self row
     is known before any tick. On a preview error the bar shows the error text with a Retry button and no checkboxes.
   - After the result is closed: clear the selection, refresh the preview, `members.reload()`, and set the status-line
     notice.
7. Checks: `pnpm format:check`, `pnpm typecheck && pnpm check:layers`, `pnpm test`, `pnpm build`. Then a local run as an
   Admin (`pnpm dev`): tick, Select all, a `grant_limit` refusal (amount above the cap), 390 px in devtools, keyboard
   only (Tab/Space/Enter/Esc).

Rules: R1 (ui imports only `@/lib/*` and ui modules; no `@/server`; `pnpm check:layers`), R3 n/a, R4 (only the listed
files), R5 (tests above), R6/R7 server-side and unchanged, R2 n/a.

## Specialist input used
- frontend-developer:
  - Adopted:
    - Finding 1 (paginated list).
    - Finding 3 (Admin gate separate from `pointsOn`).
    - Reuse of `validateGrantForm`, `canGrantTo`, `request-id.ts`, `markOff`.
    - The View/Inner split.
    - `Number.isSafeInteger` guard on the total.
    - Busy guard plus request-id rules.
    - Result name fallback.
    - Reason mapping.
    - Inline `grant_limit`.
    - 44 px label wrapper.
    - Bar outside the scroll area.
    - The 1,000 cap with a hint.
    - The test list.
  - Answered by SIM-232 or the orchestrator:
    - Q1: N comes from GET `recipients`, which already excludes the caller.
    - Q2: `ownMemberId`.
    - Q3: ticks are kept across filters, and the header covers loaded rows only.
    - Q4: `grant.pointsLabel` is "Cookies" (`copy/points.ts:154`).
    - Q5: yes.
    - Q6: only with at least 1 tick.
  - Adapted: the double-click guard lives in a pure `createBulkSubmitter`, because the repo has no DOM test library and
    the guard must be unit-testable.
- ux-architect:
  - Adopted:
    - The `bulk?` prop absent means no column or bar (R-a).
    - The `DeviceTable` checkbox and indeterminate pattern with the 44 px label (R-b, R-c).
    - The confirm line in `aria-describedby` and a polite region (R-d).
    - The result panel with `role="status"` and a single Close button (R-e).
    - Skip copy never names the granter (D217).
    - Tests (R-f).
    - Validators reused from SIM-232, not re-implemented (R-g).
  - Not adopted:
    - A sticky-left checkbox column. The bar sits outside the scroll area and the table already scrolls at 390 px, so
      stickiness adds risk to the row-actions layout for no AC.
  - Its open questions are covered by the settled defaults 1-8.

## Assumptions
- **Stacked on SIM-232** (and SIM-231) in this tree. If the SIM-232 contract changes in review, the API readers and
  `bulk-grant-form.ts` rebase.
- **Ticks under a filter change.** "Kept across filter/search changes" means kept in state and counted, even when the
  new list hides them; the bar says how many are hidden. "Dropped after a reload" applies to a reload of the **same**
  query (after an edit, a deactivate, Retry, a sync or a bulk grant): only loaded, still-selectable ids survive. So a
  tick hidden by a filter is lost if the same filtered list is later reloaded. `loadMore` never prunes.
- **Select-all count at confirm time.** In all mode the dialog re-reads `recipients` when it opens. The confirm line shows
  that number, but the server resolves "all" when it runs (OQ-293), so the result's `granted` is authoritative. When
  `recipients` is 0, Select all is disabled and the dialog cannot submit.
- **Non-Admin fallback.** A preview answer of 422 `not_allowed` (a tier stale in the session) hides the bulk UI. It
  shows no error.
- **Selection after a grant.** It is cleared once the result is closed. A refusal keeps it.
- **Skip reasons.** Final English wording is the implementer's, within the meanings listed under `copy/points.ts`.
  `not_allowed` (same request id used by another Admin) is practically unreachable from the UI but still mapped.
- **Hotspots.**
  - `src/ui/copy/points.ts` was also edited by SIM-231 (`history.fromSystem`), which is in this tree.
  - `src/ui/members/MembersPage.tsx` / `MembersView.tsx` are not edited by any open ticket: SIM-226 is lobby DB, and
    SIM-225 (DONE) is My Portal. Keep the diff small anyway.
- **No new top-level component.** The bar is a separate small file to keep `MembersView.tsx` readable. Selection state
  is not lifted into the URL.

## Blocking questions
None

## Split proposal
None. Estimated product code is about 550 lines:

| Part | Lines |
|---|---|
| Copy | ~45 |
| `member-selection.ts` | ~75 |
| `bulk-grant-form.ts` | ~100 |
| `points-errors` | ~20 |
| API client | ~35 |
| Dialog | ~190 |
| Bar | ~50 |
| `MembersView` | ~45 |
| `useBulkGrant` | ~80 |
| `MembersPage` | ~25 |

Tests add about 450 lines. That is above the rough 400-line guide. It is kept as one PR because the stack is already
three PRs (SIM-231 → 232 → 233), and neither half below is a complete AC set on its own.

If the orchestrator wants it smaller, there is a clean seam. Both slices satisfy their own ACs:
- **Slice A:** Select all only. Copy, API client, `bulk-grant-form.ts`, `points-errors`, dialog, a bar with only "Give
  cookies to all active members (N)", and `useBulkGrant` without selection. About 380 lines.
- **Slice B:** row checkboxes. `member-selection.ts`, the checkbox column, "Give cookies (N)", and the hidden-by-filter
  hint. About 170 lines.
