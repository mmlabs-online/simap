Status: READY

# Plan — SIM-181: Configurations → Announcements page

## Scope summary
- `docs/spec-v1.md` NTF-02 *Admin: publish and withdraw* (lines 1314–1317): "Only an Admin publishes or withdraws,
  including the D86 super-admin grant … The Admin works on Configurations → **Announcements** (SHL-05, OQ-175): a form
  with a live preview of the banner, "Publish", and the current announcement with "Withdraw"."
- NTF-02 lines 1318–1322: "a **title** (required, 1–80 code points …), an optional **version label** (1–20 code points
  …, shown as a chip next to the title), and a **body** (required, 1–2,000 code points). All plain text …, trimmed,
  stored as NFC. … A missing or too-long field is refused with 422 before any write."
- NTF-02 lines 1323–1325: "Publishing asks for a confirmation ("Every member of <org> will see this banner. A banner
  they closed will show again with this text.") and carries a browser-generated request id (UUID) … so an `apiFetch`
  re-send or a double click publishes once and returns the first result (as D168)."
- NTF-02 lines 1328–1331: "There is no edit … To correct a text the Admin publishes a new one … or withdraws it.
  Withdraw is idempotent … withdrawing one that a newer announcement replaced is refused with 409 `not_current`."
- NTF-02 lines 1332–1333: "The page lists past announcements newest first (title, version label, sender, published at,
  withdrawn at), paginated, with the number of accounts that closed each one; no names (OQ-173)."
- NTF-02 line 1352: "Other tabs of the same browser follow a publish, withdraw or close at once."
- SHL-05 lines 1171–1173: "Later Admin-only org settings pages … are added as Configurations sub-entries … The org
  announcement page (NTF-02) is the sixth, **Announcements**, after Points (OQ-175)." (Music already holds a slot, so
  it is the seventh child; see *Assumptions*.)
- D176: "each org's Admin (D86 grant included) publishes for their own org only … One current announcement per org".
- CLAUDE.md R1 (UI never imports server code), D36 (copy in `src/ui/copy/<feature>.ts`), R5.
- HTTP contract: `/home/user/simap-wt179.1/work/tickets/SIM-179.1/plan.md` → *API contract* (lines 59–105).

## Acceptance criteria → verification
| # | Criterion | How the reviewer verifies it |
|---|---|---|
| 1 | Only Admins see the sub-entry and page; others get the existing forbidden handling. | `nav.test.ts` › "configurations and its children are admin only" (now includes `announcements`); `AnnouncementsPage.test.tsx` › "manager and user see the no-access message and never call the API"; › "admin starts in the loading state". Diff: child has `minTier: "admin"`. |
| 2 | The form enforces the NTF-02 limits (title 1–80, version 1–20 optional, body 1–2,000) and shows server 422 errors. | `announcement-form.test.ts` › limits block (80/81, 20/21, 2000/2001, blank, emoji, NFD, control chars, blank version → null); › "fieldForCode maps the three 422 codes"; `AnnouncementsView.test.tsx` › "field errors render with aria-invalid and aria-describedby"; › "counters show code-point counts". |
| 3 | Publish asks for confirmation and sends one request id, so a double click publishes once. | `announcement-form.test.ts` › request-id block (same id after network/5xx, new id after 2xx/4xx, new id on edit after unknown); `AnnouncementDialogs.test.tsx` › "publish confirm shows the spec text with the org name"; diff of `AnnouncementsPage.tsx`: Publish opens the dialog only, the confirm handler is guarded by a `busy` ref and sends `ids.id`. Manual: double-click Confirm → one history row. |
| 4 | The current announcement shows with "Withdraw"; withdrawing updates the page; a 409 `not_current` shows a clear message. | `announcements-state.test.ts` › "currentOf uses the flag, not the position"; › "withdrawErrorText"; `AnnouncementsView.test.tsx` › "current card shows Withdraw"; › "not_current notice renders in role=alert". Diff of `AnnouncementsPage.tsx`: `useAnnouncements().announceChanged()` is called after a successful publish and a successful withdraw. Manual: withdraw → current card shows "No current announcement", history row shows withdrawn time. |
| 5 | History lists past announcements newest first, paginated, with closed counts and no member names. | `announcements-api.test.ts` › history path and cursor; `AnnouncementsView.test.tsx` › "history rows: sender, times, closed count, no sub"; › "Load more only when hasMore". Order is the server's (newest first); the UI does not reorder. |
| 6 | UI imports no server code. | `pnpm typecheck && pnpm check:layers`. |
| 7 | Checks green (R5). | `pnpm format:check`, `pnpm typecheck && pnpm check:layers`, `pnpm test`, `pnpm build`. |

## Ming verification after merge
None required. Optional manual run (local, needs SIM-179.1 and SIM-180 merged): as Admin publish, double-click
Confirm, see one row; open a second tab and see the banner appear; withdraw; publish from tab A then withdraw the old
one from a stale tab B → "A newer announcement has replaced this one."; as Manager open
`/configurations/announcements` → no-access message; at 320 px the form, preview and history reflow.

## Files to create / modify
| File | Change | Required because | High path? |
|---|---|---|---|
| `src/lib/nav.ts` | add `"announcements"` to `NavId` (l.4–23) and `ConfigChildId` (l.26–32); `export const ANNOUNCEMENTS_PATH = "/configurations/announcements"` after `POINTS_PATH` (l.52); child `{ id: "announcements", href: ANNOUNCEMENTS_PATH, icon: "auto_awesome", minTier: "admin", placement: "rail" }` after `points` (l.69) | sub-entry (SHL-05); sidebar group, rail menu and mobile cards are data-driven from `CONFIGURATION_CHILDREN` | no |
| `src/lib/nav.test.ts` | add `announcements` / its path to the lists at l.58–62, 74–80 (last child is now announcements; points is `at(-2)`, music `at(-3)`), 90–91, 143–144, 164–165 | tests hardcode the children | no |
| `src/ui/NavGroup.test.tsx` | add `"/configurations/announcements"` after l.42 | hardcoded list | no |
| `src/ui/AppShellView.test.tsx` | add `"/configurations/announcements"` after the `"/configurations/points"` entry (l.459 before SIM-180; SIM-180 adds banner-slot cases to this file, so the line may move) | hardcoded list | no |
| `src/ui/configurations/ConfigurationsView.test.tsx` | add the path after l.19 and `"announcements"` after l.28 | hardcoded list | no |
| `src/ui/copy/shell.ts` | `announcements: "Announcements"` after `points` (l.73) | `satisfies Record<NavId,string>` | no |
| `src/ui/copy/configurations.ts` | description `announcements: "Publish or withdraw the What's new message everyone sees."` (l.12) | `satisfies Record<ConfigChildId,string>` (mobile card) | no |
| `src/ui/copy/announcements.ts` | **created by SIM-180** (`announcementsCopy` with `banner` and `help`); this ticket adds the top-level `admin` key only (list in *Approach* step 2) and does not rename or edit `banner` / `help` | D36; SIM-180 plan *Approach* step 1 | no |
| `src/ui/announcements/announcements-api.ts` | new: `createAnnouncementsApi(fetcher)` → `history(cursor?)`, `publish(input)`, `withdraw(id)` | client for SIM-179.1 routes | no |
| `src/ui/announcements/announcements-api.test.ts` | new | R5 | no |
| `src/ui/announcements/announcement-form.ts` | new, pure: draft type, code-point counter, per-field validation through the shared validator, 422 code → field, request-id state | AC2, AC3 | no |
| `src/ui/announcements/announcement-form.test.ts` | new | R5, ticket test plan | no |
| `src/ui/announcements/announcements-state.ts` | new, pure: `canManageAnnouncements`, `currentOf`, `senderLabel`, `withdrawErrorText`, `publishErrorText` | AC1, AC4, AC5 | no |
| `src/ui/announcements/announcements-state.test.ts` | new | R5 | no |
| `src/ui/announcements/AnnouncementsView.tsx` | new, pure view: page frame, forbidden, current card, form + preview (SIM-180's `AnnouncementBannerView` with `region={false}`, no `onClose`), history list | AC1–AC5 | no |
| `src/ui/announcements/AnnouncementsView.test.tsx` | new (`renderToStaticMarkup`) | R5 | no |
| `src/ui/announcements/AnnouncementDialogs.tsx` | new: `PublishConfirmDialog`, `WithdrawConfirmDialog` on `EntityFormDialog` (as `src/ui/music/DeleteDialog.tsx`) | AC3, withdraw confirm | no |
| `src/ui/announcements/AnnouncementDialogs.test.tsx` | new | R5 | no |
| `src/ui/announcements/AnnouncementsPage.tsx` | new container: Admin gate, api, history hook, handlers, busy refs, request id, cross-tab notify via `useAnnouncements().announceChanged()` | AC1, AC3, AC4 | no |
| `src/ui/announcements/AnnouncementsPage.test.tsx` | new | R5 | no |
| `src/ui/index.ts` | `export { AnnouncementsPage } from "./announcements/AnnouncementsPage";` next to l.40 | pages import from `@/ui` | no |
| `src/app/(app)/configurations/announcements/page.tsx` | new, copy of `configurations/points/page.tsx` rendering `<AnnouncementsPage />` | route | no |

No High path is touched. Files reused read-only: `src/ui/points/request-id.ts` (`submitOutcome`, `nextRequestId`),
`src/ui/points/usePointsHistory.ts` (generic "Load more" hook), `src/ui/audit/audit-state.ts:41`
(`formatAuditTime`), `src/lib/validate/announcement.ts`, `src/lib/announcements/types.ts`, `src/ui/copy/api.ts`
(`apiErrorMessage`), and SIM-180's shared pieces (see *Assumptions* A2):
`src/ui/shell/AnnouncementBanner.tsx` (`AnnouncementBannerView`) and
`src/ui/announcements/AnnouncementsProvider.tsx` (`useAnnouncements`). `src/lib/announcements/format-body.ts` and
`src/ui/announcements/AnnouncementBody.tsx` are used only through `AnnouncementBannerView`; SIM-181 does not import
them directly.

## Data model / migration
None.

## API contract
None changed. Consumed as fixed in SIM-179.1 plan *API contract*:
| Method | Path | Request | Response | Codes | Permission |
|---|---|---|---|---|---|
| GET | `/api/announcements[?cursor=]` | no `limit` (server default 20) | `{ items: AdminAnnouncement[], nextCursor }` newest first | 200; 400 `invalid_request` | admin |
| POST | `/api/announcements` | `{ requestId, title, versionLabel: string \| null, body }` | `{ announcement }` | 201 new, 200 replay; 400; 422 `invalid_title` / `invalid_version_label` / `invalid_body`; 409 `not_allowed` | admin |
| POST | `/api/announcements/[id]/withdraw` | none | `{ announcement }` | 200 (idempotent); 404 `not_found`; 409 `not_current` | admin |

## Tests to write
| Test (file › name) | Covers |
|---|---|
| `src/ui/announcements/announcement-form.test.ts` › "counts code points after CRLF→LF, NFC and trim" (`"  a  "`→1, NFD `"é"`→1, `"👍"`→1, `"a\r\nb"`→3) | AC2, server parity |
| › "title: blank and 81 code points refused, 80 accepted (incl. emoji), newline refused" → `invalid_title` | AC2 |
| › "version label: blank is no error and becomes null; 20 accepted, 21 refused; tab refused" | AC2 |
| › "body: blank and 2,001 refused, 2,000 accepted; keeps \n and \t; U+0007 refused" | AC2 |
| › "reports every failing field at once" (all three blank → three codes) | AC2 |
| › "toPublishInput returns the validator's trimmed value with versionLabel null for blank" | AC2 |
| › "fieldForCode maps invalid_title/invalid_version_label/invalid_body; other codes → null" | AC2 (server 422) |
| › "request id: same id after a network error (status null) and after 500; new id after 201, 200, 409 and 422" | AC3, ticket "request id reuse on re-send" |
| › "request id: an edit after an unknown outcome mints a new id; an edit otherwise keeps it" | AC3, decided default |
| `src/ui/announcements/announcements-state.test.ts` › "canManageAnnouncements: admin true; manager, user, null false" | AC1 |
| › "currentOf uses the flag, not the position" (first item withdrawn, none current → null; current item returned) | AC4 |
| › "senderLabel: displayName, or the super-admin fallback for null; never the sub" | AC5 |
| › "withdrawErrorText: not_current → notCurrent copy; not_found → gone copy; other → apiErrorMessage" | AC4 |
| `src/ui/announcements/announcements-api.test.ts` › "history GETs /api/announcements, with ?cursor=<encoded> for Load more; reads {items,nextCursor}" | AC5 |
| › "history: malformed body → internal" | robustness |
| › "publish POSTs JSON with exactly requestId, title, versionLabel, body; 201 and 200 → ok with status" | AC3 |
| › "publish 422 → {ok:false, code:'invalid_title', status:422}; network throw → status null 'unavailable'; ApiAccessError signed_out → 'unauthenticated'" | AC2, AC3 |
| › "publish 2xx with an unreadable body → ok:false status 2xx (outcome unknown, id kept)" | AC3 |
| › "withdraw POSTs /api/announcements/<encoded id>/withdraw; 409 → not_current, 404 → not_found" | AC4 |
| `src/ui/announcements/AnnouncementsView.test.tsx` › "forbidden: no-access alert, no form" | AC1 |
| › "current card shows title, version chip, published time, sender, closed count and Withdraw" | AC4 |
| › "no current: shows 'No current announcement' and no Withdraw" | AC4 |
| › "not_current notice renders in role=alert" | AC4 |
| › "field errors render with aria-invalid and aria-describedby; counters show '81/80' style text, aria-hidden" | AC2 |
| › "preview section is labelled 'Preview' and renders `AnnouncementBannerView` with the draft: the 'What&#x27;s new' label, version chip and title appear; no `Close What&#x27;s new` button; no `aria-labelledby` pointing at the banner label (no \"What's new\" landmark); the only `<section` elements are the page's own" | preview a11y, SIM-180 `region={false}` contract |
| › "empty draft shows `admin.preview.empty` and no banner view" | preview |
| › "history rows: sender (fallback for null), published, withdrawn or '—', 'Closed by N accounts'; the sub is not in the markup" | AC5 |
| › "Load more only when hasMore; a moreError shows with retry" | AC5 |
| › "history loading (aria-busy), error with Retry, empty state" | states |
| `src/ui/announcements/AnnouncementDialogs.test.tsx` › "publish confirm shows the spec text with the org name; falls back to 'your organization'" | AC3 |
| › "submitting disables confirm and shows the submitting label; withdraw confirm names the title" | AC3, AC4 |
| `src/ui/announcements/AnnouncementsPage.test.tsx` › "manager and user see the no-access message and never call the API" | AC1 |
| › "admin starts in the loading state" (rendered without `AnnouncementsProvider`: SIM-180's default context supplies a no-op `announceChanged`) | AC1 |
| Updated: `src/lib/nav.test.ts` (5 lists), `src/ui/NavGroup.test.tsx`, `src/ui/AppShellView.test.tsx`, `src/ui/configurations/ConfigurationsView.test.tsx` | AC1 |

## Approach
0. **Prerequisites.** Branch after SIM-179.1 and SIM-180 are merged into `main` (build order SIM-179.1 → SIM-180 →
   SIM-181). Before coding, re-read the merged routes (`src/app/api/announcements/**`), `src/lib/api/error.ts` (the
   four codes) and confirm SIM-180's exports listed in A2 (`AnnouncementBannerView` props incl. `region`,
   `announcementsCopy.banner/help`, `useAnnouncements().announceChanged`). If SIM-180 is not merged or a name differs,
   use the merged name and record it in impl-log; if the view has no `region={false}` / optional `onClose`, stop and
   report. Do not create the formatter, body renderer, banner view, copy file or sync code here.
1. **Nav** (`src/lib/nav.ts`, `copy/shell.ts`, `copy/configurations.ts`, the four nav tests) as in the file table.
   Icon `auto_awesome` (already in `ICON_NAMES`, matches the banner sparkle; no font subset change).
2. **Copy** — add `admin` to `announcementsCopy` in `src/ui/copy/announcements.ts` (English, D36), next to SIM-180's
   `banner` and `help` keys (left untouched; the preview's label, chip, Show more/less text come from `banner` via the
   view):
   `title: "Announcements"`, `lead`, `noAccess: "Only admins can publish announcements."`,
   `current: { heading: "Current announcement", none: "No current announcement.", withdraw: "Withdraw", withdrawing }`,
   `form: { heading: "New announcement", titleLabel, versionLabel: "Version label (optional)", bodyLabel, bodyHint
   ("Plain text. Lines starting with "- " show as a list; https:// links open in a new tab."), counter(n, max),
   publish: "Publish…" }`, `preview: { heading: "Preview", empty: "Start typing to see the banner." }`,
   `confirmPublish: { title: "Publish this announcement?", body(org) → spec text, fallbackOrg: "your organization",
   submit: "Publish", submitting }`, `confirmWithdraw: { title: "Withdraw this announcement?", body(title) → "Members stop
   seeing “<title>”. It cannot be shown again; to bring the text back, publish it again.", submit, submitting }`,
   `notices: { published: "Announcement published.", withdrawn: "Announcement withdrawn.", notCurrent: "A newer
   announcement has replaced this one.", gone: "This announcement no longer exists." }`, `history: { heading: "Past
   announcements", empty, loadMore, sentBy(name), published(t), withdrawn(t), notWithdrawn: "—", closedBy(n) →
   "Closed by 1 account" / "Closed by N accounts", currentChip: "Current" }`, `senderFallback: "Super admin"`.
   Field error text reuses `apiErrorMessage(code)` (SIM-179.1 owns those four messages) so client and server errors
   read the same.
3. **`announcement-form.ts` (pure).**
   - `type AnnouncementDraft = { title: string; versionLabel: string; body: string }`, `EMPTY_DRAFT`.
   - `codePoints(s)`: `[...s.replace(/\r\n?/g, "\n").normalize("NFC").trim()].length` (same steps as the private
     `prepare`/`length` in `src/lib/validate/announcement.ts:24-25`; do not edit that file, SIM-179.1 owns it).
   - `fieldErrors(draft)`: `Partial<Record<"title"|"versionLabel"|"body", Code>>`. For each field, call
     `validateAnnouncementPublish` with that field from the draft and known-valid placeholders (`"x"`, `null`) for the
     others and a fixed canonical UUID; record the field's code. This reuses the server rules exactly (incl. the
     `\p{Cf}` refusal SIM-179.1 adds) and reports all fields at once.
   - `toPublishInput(draft, requestId)`: the validator's `value` or `null`.
   - `fieldForCode(code)`: the three 422 codes → field, else `null`.
   - Request id: `type PublishIds = { id: string; unknown: boolean }`; `startIds(gen)`;
     `settleIds(s, r, gen)` = `{ id: nextRequestId(s.id, submitOutcome(r), gen), unknown: outcome === "unknown" }`;
     `editIds(s, gen)` = `s.unknown ? { id: gen(), unknown: false } : s` (decided default D-a below).
     `gen` is injected; the page passes `() => crypto.randomUUID()`.
4. **`announcements-state.ts` (pure).** `canManageAnnouncements(tier)` (as `canManagePoints`, `points-state.ts:17`);
   `currentOf(items) = items.find((i) => i.current) ?? null` (only page 1 can hold it; check the flag, not the
   position); `senderLabel(a) = a.publishedBy.displayName ?? copy.senderFallback`; `withdrawErrorText(code)`;
   `publishErrorText(code)` = `apiErrorMessage(code)`.
5. **`announcements-api.ts`.** Copy the shape of `src/ui/points/points-member-api.ts:99-135` (never throws; maps
   `ApiAccessError`; reads `error.code`; carries `status`, `null` when no HTTP answer). Result type
   `AnnouncementsResult<T> = { ok: true; value: T; status: number } | { ok: false; code: string; status: number | null }`
   (structurally assignable to `PointsMemberResult`, so `usePointsHistory` accepts it). `history(cursor?)` GETs
   `/api/announcements` plus `?cursor=${encodeURIComponent(cursor)}`; reader checks `items` array and `nextCursor`
   string|null. `publish(input)` POSTs JSON `{requestId,title,versionLabel,body}`; reader needs
   `announcement.id` string. `withdraw(id)` POSTs `/api/announcements/${encodeURIComponent(id)}/withdraw`. Types only
   from `@/lib/announcements/types` (R1).
6. **Views.** `AnnouncementsView.tsx` (pure, props only):
   - Frame: `<h1>` + lead; `access === "forbidden"` → the `role="alert"` card (as `PointsSettingsView.tsx:38-43`).
   - Notice line (`role="status"` for success, `role="alert"` for errors such as `notCurrent`).
   - **Current** section (`<h2>`): loading (`aria-busy`), error + Retry, none, or a card with version chip, title,
     body excerpt, published time (`formatAuditTime`), sender, closed count and a Withdraw button (disabled while
     withdrawing).
   - **New announcement** section (`<form noValidate>`): `DialogField` title (icon `edit`), version label (icon
     `sell`), `DialogTextarea` body (rows 8). No `maxLength` (it counts UTF-16 units). Each field has a hint/counter
     row as in `GrantPointsDialog.tsx:75-80` (counter `aria-hidden`, shows over-limit in the danger tone) and, when
     shown, an error `<p id>` joined into `aria-describedby` with `aria-invalid`. Errors show after a Publish attempt
     or a server 422, not while typing. Publish button `type="submit"`.
   - **Preview** section: `<section aria-labelledby>` with heading "Preview"; renders
     `<AnnouncementBannerView title={…} versionLabel={…} body={…} region={false} />` imported from
     `../shell/AnnouncementBanner` (ui → ui), **no `onClose`**, so it has no
     close button and no "What's new" landmark (SIM-180 plan step 9). Pass the trimmed draft (`title.trim()`,
     `versionLabel.trim() || null`, `body` as typed so line breaks show). The view owns its `expanded` state and
     formats the body itself (`format-body.ts` via `AnnouncementBody`), so the preview matches the banner exactly.
     Empty draft (title and body blank) → `admin.preview.empty` instead of the view. The view's title is an `h2`;
     the page's "Preview" heading is also `h2`, which is accepted (see A2).
   - **History** section (`<h2>`): `<ul>` of stacked cards (reflows at 320 px; no table): title, version chip,
     "Current" chip, sent by, published, withdrawn or "—", closed by N accounts. Load more button + more-error retry.
     The current item stays in the list, marked with the chip.
   - `AnnouncementDialogs.tsx`: `PublishConfirmDialog` and `WithdrawConfirmDialog` like `DeleteDialog.tsx`
     (`dismissible={!submitting}`, `submittingLabel`, `error`).
7. **`AnnouncementsPage.tsx` (container).** `"use client"`. Gate first (as `PointsSettingsPage.tsx:23-38`): below
   Admin render the view with `access="forbidden"` and mount no hooks. `AnnouncementsLoaded`:
   - `const { announceChanged } = useAnnouncements()` (import from `./AnnouncementsProvider`, same folder).
   - `api = useMemo(() => createAnnouncementsApi(apiFetch), [apiFetch])`; `load = api.history` (stable per api);
     `history = usePointsHistory(load)`; `current = currentOf(history.items)` once ready.
   - State: `draft`, `showErrors`, `serverFieldError`, `ids` (`useState(() => startIds(gen))`, mirrored in a ref for
     the handler), `confirm: "publish" | { withdraw: AdminAnnouncement } | null`, `submitting`, `notice`; refs `busy`
     and `mounted`.
   - Field change → update draft, `ids = editIds(ids, gen)`, clear `serverFieldError` for that field.
   - Publish click → compute `fieldErrors`; if any, `showErrors = true` and stop; else open the publish confirm.
   - Confirm publish → `if (busy.current) return; busy.current = true`; send `toPublishInput(draft, ids.id)`; then
     `ids = settleIds(ids, r, gen)`; `busy.current = false`. On ok (201 or 200 replay): clear draft and errors, close
     dialog, notice `published`, `history.reload()`, then `announceChanged()` (from
     `const { announceChanged } = useAnnouncements()`, SIM-180 provider: tells other tabs and re-reads `/api/me` in
     this tab, so the Admin's own banner follows; it takes no arguments and handles a missing org itself). On a 422
     field code: close the dialog, show it on that field. Other
     codes (incl. 409 `not_allowed`, `unavailable`): keep the dialog open with `publishErrorText(code)`; an unknown
     outcome keeps the id so Confirm again replays.
   - Withdraw click → open the withdraw confirm. Confirm → busy-ref guard; `api.withdraw(id)`. 200: close, notice
     `withdrawn`, reload, `announceChanged()`. 409/404: close, notice `withdrawErrorText(code)` (alert), reload. Other:
     error in the dialog (withdraw is idempotent, so a retry is safe; no request id).
   - Org name for the confirm text: `session.orgName ?? copy.confirmPublish.fallbackOrg` (`src/lib/session.ts:8`).
8. **Route + export**: `src/app/(app)/configurations/announcements/page.tsx` and the `src/ui/index.ts` export.
9. Run the Checks. Rules: R1 (ui imports only `@/lib/**` and `../` ui; pages import `@/ui`), D36 (all copy in
   `copy/announcements.ts`, `copy/shell.ts`, `copy/configurations.ts`), R4 (no spec edit, no shared-piece creation),
   R5 (tests above). R7 is server-side (SIM-179.1); the UI never treats a 403 as a domain refusal.

## Specialist input used
frontend-developer (`consult-frontend-developer.md`):
- Adopted: AC1 gate pattern and `minTier` (rec. 1); pure form module counting code points, no `maxLength`,
  `aria-describedby` counters, 422 → field mapping (rec. 2); inline form, confirm dialog, `useRef`/busy guard,
  `nextRequestId(submitOutcome())`, clear form and id after success, regenerate id on edit after unknown outcome
  (rec. 3, open Q5); current from page 1 by flag, reload on 200/404/409 (rec. 4); "Load more" history, sender fallback,
  "accounts" wording, reset after writes (rec. 5); preview non-landmark with no close (rec. 6); test list (rec. 7);
  `admin` key in the shared copy file (rec. 8); server default page size (Q6).
- Changed: rec. 6 Option A (SIM-181 owns the banner view) replaced by the orchestrator decision: SIM-180 owns the
  formatter (`format-body.ts`), `AnnouncementBody`, `AnnouncementBannerView`, the copy file and
  `useAnnouncements().announceChanged()`. Rec. 5 "copy `useAudit`" → reuse the generic `usePointsHistory` as is
  (same cursor shape, already has stale and unmount guards; fewer lines).
- Rejected: adding `campaign` to `src/lib/icons.ts` (touches the shared font subset; `auto_awesome` matches the banner).
ux-architect (`consult-ux-architect.md`):
- Adopted: nav touch points and test files (finding 4); thin page + `@/ui` export (5); `src/ui/announcements/` (6);
  reuse the shared validator on the client (9, via `fieldErrors`); spec confirm text with org name from the session
  (11, Q6: `Session.orgName` exists, optional); withdraw confirm (12, Q4); stacked history cards that reflow at 320 px,
  current kept in history with a chip (13); empty, loading, error states.
- Settled: Q1 error codes → SIM-179.1 owns them (its plan l.95–98); Q2 → SIM-180; Q3 → regenerate; Q5 → "Super admin"
  (`members.display_name` is `not null`, `db/migrations/20261120150000_init.sql:42`, so `null` only means a sender
  with no member row, i.e. the D86 grant); Q7 → Theme, Music, Points, Announcements; Q8 → the shared view's own
  `info` tokens.
- Not adopted: default focus on Cancel in the publish confirm. `EntityFormDialog` exposes `initialFocusRef` but no
  Cancel ref; changing the shared dialog is outside this ticket. Follow-up if Ming wants it.

## Assumptions
- **A1 SIM-179.1** (`/home/user/simap-wt179.1/work/tickets/SIM-179.1/plan.md`, READY): routes and codes as in
  *API contract* above; SIM-179.1 adds `invalid_title`, `invalid_version_label`, `invalid_body`, `not_current` to
  `API_ERROR_CODES` and their copy to `src/ui/copy/api.ts`, so this ticket uses `apiErrorMessage` and does not touch
  those files. It also adds the `\p{Cf}` refusal to `validateAnnouncementPublish`, which `fieldErrors` picks up.
- **A2 SIM-180 shared pieces — reconciled** with `/home/user/simap-wt180/work/tickets/SIM-180/plan.md` (READY,
  approved, built before SIM-181), *Files to create / modify* and *Assumptions* "Shared pieces owned here":
  - `src/lib/announcements/format-body.ts` (`formatAnnouncementBody`, `collapseAnnouncementBody`, `linkifyLine`,
    `BodyBlock`, `BodyPart`) and `src/ui/announcements/AnnouncementBody.tsx` (`AnnouncementBody`): used only inside
    `AnnouncementBannerView`; SIM-181 imports neither.
  - `src/ui/shell/AnnouncementBanner.tsx` → `AnnouncementBannerView` with props `{ title; versionLabel: string | null;
    body; onClose?; region?: boolean (default true); initialExpanded? }`, owning its `expanded` state. Preview =
    `region={false}` and no `onClose`: root is a `<div>`, no landmark, no close button (SIM-180 test "region={false}
    and no onClose"). Its title stays an `h2`; in the preview this sits under the page's `h2` "Preview", which is
    accepted rather than changing SIM-180's view (R4).
  - `src/ui/copy/announcements.ts` → `announcementsCopy` with `banner` and `help`; SIM-181 adds `admin` only.
  - `src/ui/announcements/AnnouncementsProvider.tsx` → `useAnnouncements().announceChanged()`: posts a `changed`
    message to the account's other tabs (same org) and re-reads `/api/me` in this tab. The default context is a no-op,
    so SIM-181 renders and tests without the provider. SIM-181 calls it after a successful publish (201 or 200
    replay) and a successful withdraw; no org id or announcement id is passed.
  If a merged name differs, use the merged one and record it in impl-log; if the view lacks `region` / optional
  `onClose`, stop (do not fork a second view).
- Hotspots: no ticket is `IN_PROGRESS`, `REVIEW` or `DONE`. Shared with SIM-180 (same batch, built first):
  `src/ui/copy/announcements.ts` (SIM-180 creates, SIM-181 adds `admin`) and `src/ui/AppShellView.test.tsx`
  (SIM-180 adds banner-slot cases, SIM-181 adds one path to a list). SIM-180 does not touch `src/ui/index.ts`,
  `src/ui/copy/shell.ts` or `src/lib/nav.ts`. Branching after SIM-180 merges avoids a rebase.
- `usePointsHistory` and `formatAuditTime` are imported across feature folders (ui → ui is allowed by R1). Moving them
  to a shared place is a follow-up, not this ticket. `formatAuditTime` already parses the same microsecond timestamps
  (audit rows), and falls back to the raw string.
- Nav: Announcements is the **seventh** child, after Points. SHL-05 says "sixth" (l.1173) and "four sub-entries"
  (l.1164) because Music was added later; the binding part, "after Points", holds. The spec wording is not edited here
  (R4); the implementer records a spec-wording follow-up in impl-log.
- Decided defaults (non-blocking, listed for approval):
  - D-a: an edit after an unknown publish outcome mints a new request id, so corrected text is never silently dropped
    by a replay. Risk accepted: if the first attempt did land, the corrected one is published as a newer
    announcement (it replaces the first, which is the Admin's intent).
  - D-b: Withdraw has a light confirm (a withdrawn announcement never comes back, spec l.1306–1307).
  - D-c: sender fallback "Super admin"; the `sub` is never shown.
  - D-d: icon `auto_awesome`.
  - D-e: page size is the server default (20), "Load more" (keyset), no numbered pages.
- Closed counts are a snapshot from the last history load; no live refresh beyond the reloads after publish/withdraw.

## Blocking questions
None. Defaults worth a look at approval: D-a to D-e above, and the seventh-position / spec-wording follow-up.

## Split proposal
None. Estimate: ~480 lines of product code (view ~220, page ~130, api ~70, form/state ~80, nav/copy ~40) and
~450 lines of tests. Slightly above the guide, but history cannot be split off: "current" is derived from history
page 1, so the Withdraw slice needs it. If review finds it too large, split off the history list rendering and
"Load more" (keep the page-1 fetch) as SIM-181.1.
