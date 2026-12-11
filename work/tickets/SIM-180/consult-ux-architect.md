SIM-180 consult (UI architecture). Read-only. Nothing built yet. SIM-179.1 is still BACKLOG, so SIM-180 can only be built against its planned HTTP contract.

## Findings

1. **API contract SIM-180 can rely on.** It is fixed in `work/tickets/SIM-179/plan.md:154-162`.
   - `GET /api/me` gets `announcement: MemberAnnouncement | null`, best-effort.
   - `MemberAnnouncement = { id, title, versionLabel: string|null, body, publishedAt, closed: boolean }` (plan.md:146). It has no sender and no counts.
   - Close is `POST /api/announcements/[id]/close` for every tier. It answers 204 with an empty body, 404 for a bad or cross-org id, and is idempotent.
   - The type lives in `src/lib/announcements/types.ts`, which exists in the worktree. The UI may import it under R1 (ui to lib).
   - `/api/me` is read in many places: AuthGate (`src/ui/auth/AuthGate.tsx:329`), DevGate, `useMyCharacter`, `ProfileTab`, `chat-api`, `kudos-api`, `my-seats`. None of them reads `announcement` today.

2. **Existing wiring SIM-180 should copy: how `season` reaches the shell from `/api/me`.**
   - `readMeResult` (`src/lib/identity/flow.ts:130-162`) parses `season` and `effects` defensively.
   - `viewForMe` (flow.ts:80-100) puts them in the `ready` view.
   - AuthGate (`AuthGate.tsx:253-266`) and DevGate (`DevGate.tsx:134-135`) copy them into `Session` (`src/lib/session.ts:5-16`).
   - `SeasonController` (`src/ui/shell/SeasonController.tsx`) consumes them. `AppShell` mounts per org generation, so an org switch remounts everything.
   - `MeResult.me` (flow.ts:52-60) has no `announcement` field yet.

3. **The OQ-105 rule already has a tested implementation.** `src/ui/shell/season-sync.ts:31-87` re-reads on `visibilitychange`, throttled by `recheckDue` (`@/lib/season`, about 5 minutes). It tracks `lastReadAt`, aborts its in-flight read, never retries, and keeps the old state on error. Cross-tab sync there uses the `storage` event, which needs a localStorage key.

4. **BroadcastChannel precedent.** `src/ui/auth/authChannel.ts:66` wraps it with a fake for tests (`fakeTabs.ts`).

5. **Shell placement problem.** The banner goes inside `<main id="main" class="flex-1 min-h-0 overflow-auto relative">` (`src/ui/AppShellView.tsx:195-214`), before `children`.
   - `CheckinView.tsx:91` uses `lg:h-full lg:min-h-0` with grid rows. A block sibling above it would make main scroll by the banner's height on lg.
   - Fix: make `main` `flex flex-col`, make the banner `flex-none`, and keep the `lg:min-h-0` child shrinkable.
   - The spec requires the banner to push the map down, not overlay it (spec:1364-1369).

6. **`AppShellView` is presentational.** It takes slots as props, like `bell` (line 57) and `onReport` (line 55). Mirror that with `banner?: ReactNode` and `onWhatsNew?: () => void`. The banner renders only inside `session ? children : …`, so sign-in and org-picker screens are covered.

7. **`HelpFab` constraints.**
   - `src/ui/HelpFab.tsx:66-106` has a pill stack: version, Credits, Report. Report closes the panel and calls `onReport`.
   - `src/ui/shell/snow-z.test.ts:15` greps the literal `"fixed right-4 z-30"` in `HelpFab.tsx`. Do not touch that class string.
   - `HelpFab.test.tsx` uses `renderToStaticMarkup`. Add the entry behind an optional prop and keep `initialOpen` working.
   - The panel unmounts on click, so the dialog must live outside `HelpFab`, as `ReportProvider` does (`src/ui/report/ReportProvider.tsx:79-91`).

8. **Dialog primitives.** Native `<dialog>` with `showModal()` is the house pattern (`src/ui/EntityFormDialog.tsx:61-70`; also SeatDetailPanel, MusicPanel). `EntityFormDialog` is form-oriented (submit footer), so a small read-only dialog on the same pattern fits better.

9. **Copy.** Help copy is in `src/ui/copy/shell.ts:44-51`. The new file `src/ui/copy/announcements.ts` is required by D36.

10. **Z-order comment** at `AppShellView.tsx:19-22`. A non-sticky in-flow banner needs no z-index, which satisfies "below dialogs, menus, toasts, snow".

## Recommendations (tied to acceptance criteria)

**State (AC1, AC2, AC4)**
- Add `announcement?: MemberAnnouncement | null` to `MeResult.me`, `MeView.ready` and `Session`, parsed defensively in `readMeResult`. A malformed value becomes `null` and must never fail the sign-in gate. Thread it through AuthGate and DevGate beside `season`.
- Add `src/ui/announcements/AnnouncementsProvider.tsx`, mounted in `AppShell.tsx` inside the existing provider stack. It is seeded from `session.announcement`.
- It exposes `{ current, visible, close(), refresh() }`. It reads `apiFetch("/api/me")` on visibility, throttled with `recheckDue`, using the `season-sync.ts` shape. It should be a pure `createAnnouncementSync(deps)` with injected `now`, `doc`, `fetch` and `channel`, so Vitest can test it with fakes.
- On a new announcement id, `visible = !closed`. A local close flag is held per id in memory only. A failed close POST keeps it hidden in this tab, and the next load shows it again (spec:1343-1344). Do not retry in the UI.
- Pure helper in `src/lib/announcements/` (for example `banner-state.ts`): `(current, locallyClosedIds) -> visible`. This covers the show/hide unit test.

**Cross-tab sync (AC2). Settle at PLAN: use BroadcastChannel.**
- It needs no persisted key, which suits a closed-state-only signal. It has an existing wrapper and fake, and degrades silently when absent.
- Name the channel per org and account, and include `accountId` (`rt.store.accountId()`) in the message. Tokens live in memory and the app supports several accounts in one browser, so an org-only key would hide another account's banner.
- Messages are `{type:"closed", id}` and `{type:"changed"}`. On `closed`, apply only if the id equals the tab's current id. On `changed`, run `refresh()`.
- Export a `postAnnouncementChanged()` helper for SIM-181 to call after publish or withdraw (spec:1352).
- The `storage`-event alternative works but writes data to localStorage and needs cleanup.

**Body formatting (AC3).**
- Pure `src/lib/announcements/format-body.ts` returns tokens: `{kind:"list", items}`, `{kind:"para", parts}` and link parts. React renders text nodes only, so there is no `dangerouslySetInnerHTML`.
- Linkify with `https://` only. Parse with `new URL` and require `protocol === "https:"`. Strip trailing punctuation (`.,)`). Render `target="_blank" rel="noopener noreferrer"`. Test `javascript:`, `http://`, `<script>`, `<b>` and bidi characters.
- Group consecutive "- " lines into one `<ul>`. Keep blank lines (the stored body has LF only).

**Banner component `src/ui/shell/AnnouncementBanner.tsx` (AC1, AC3, AC5)**
- Use `<section aria-labelledby={titleId}>` or `role="region"` with the accessible name "What's new". Do not use `role="alert"` or `aria-live`.
- The title is a heading (h2). The label "What's new" and the sparkle `Icon` are visible. Check the sparkle icon exists in `src/lib/icons` (it is an `IconName` type).
- Use the `info` tint tokens, with no hard-coded colours.
- "Show more" is a `<button aria-expanded aria-controls>` that toggles "Show less". The close button is an `IconButton` named "Close What's new".
- No Esc handler and no timer. Add a visible focus ring. Use `min-w-0` and `break-words` for 320px reflow.
- Place it in `AppShellView` main as described in finding 5. Do not make it sticky.

**Help entry and dialog (AC4)**
- Add a fourth pill in `HelpFab` (a `button`, using the Report pill style), labelled "What's new" with a `new_releases`/`auto_awesome`-style chip. It calls an `onWhatsNew` prop.
- The provider owns a native `<dialog>` that renders the same formatted body (shared `AnnouncementContent`) or "Nothing new right now".
- Opening it never calls close.
- Focus return: the pill unmounts when the panel closes, so `<dialog>` cannot restore focus to it. Pass a ref and focus the FAB trigger on dialog close. The existing Report entry has the same weakness.

**Tests (R5)**
- Unit tests for format-body, banner-state, the sync factory (visibility throttle, abort, error keeps state, channel closed/changed, other account ignored), `readMeResult` with and without `announcement`, and `HelpFab` markup with the new entry.
- SSR-markup tests for the banner: region name, `aria-expanded`, close-button name, no `role=alert`.
- Run `pnpm check:layers`.

## Risks
- **SIM-179.1 not built.** Without it `/api/me` has no `announcement`. Build against the plan contract and gate on 179.1 merging, or code defensively (absent means `null`). The 179.1 ticket's `isCanonicalUuid` and `\p{Cf}` notes are unrelated to this ticket, but formatting should still drop or neutralise bidi characters.
- **Check-in layout** (finding 5). A naive banner above the map breaks `lg:h-full`. Verify visually at lg, md and 320px, including with the dev "overdue" banners and with chat/music panels.
- **Multi-account in one browser** (cross-tab sync, above). Keying by org only is a correctness and privacy bug.
- **Double `/api/me` load.** Gate reads plus visibility re-reads add traffic; the 5-minute throttle contains it. The visibility re-read must not re-enter the gate's state machine (do not use AuthGate's `runCheck`). Use a direct `apiFetch("/api/me")` read and take only `announcement`.
- **Org switch / generation remount** resets provider state, which is correct. Make sure the channel is closed on unmount.
- **Mobile.** A four-line banner above the content on a 320px screen costs vertical space. It scrolls away because it is not sticky.
- **R7/apiFetch.** Close is a POST that `apiFetch` may re-send once on 401/403. This is safe because close is idempotent.

## Open questions
1. "First two lines of the body" (spec:1355): logical newline-separated lines, or visually wrapped lines (CSS `line-clamp-2`)? Recommend slicing logical lines, with a CSS clamp as a safety net for very long lines. Then decide when "Show more" appears: when logical lines are more than 2, or a length threshold (about 160 characters), since wrap cannot be detected without measuring. Should the button always show for any body that is clamped?
2. Help entry wording when none exists. Spec:1360 says the entry itself shows "Nothing new right now"; the ticket says the dialog does. Recommend a constant "What's new" entry label and "Nothing new right now" inside the dialog. Confirm this, or show the text on the entry, since the spec wins on conflict.
3. Should the dialog be the only place the version chip appears on the help entry, or should the entry also show a dot or version? The spec says nothing, so assume none.
4. Cross-tab: confirm BroadcastChannel (recommended) over `storage` events. It is unsupported only in very old browsers, where it degrades to refresh-on-visibility.
5. Should the banner appear on the `profile` (needs-profile) gate screen? The spec says every signed-in page, and that gate renders no shell, so assume no.
6. Does SIM-181 need the `postAnnouncementChanged` helper in this ticket? Recommend yes, to avoid a second channel definition.

Key files:
- `/home/user/simap-wt180/src/ui/AppShell.tsx`
- `/home/user/simap-wt180/src/ui/AppShellView.tsx`
- `/home/user/simap-wt180/src/ui/HelpFab.tsx`
- `/home/user/simap-wt180/src/ui/shell/season-sync.ts`
- `/home/user/simap-wt180/src/lib/identity/flow.ts`
- `/home/user/simap-wt180/src/lib/session.ts`
- `/home/user/simap-wt180/src/ui/auth/AuthGate.tsx`
- `/home/user/simap-wt180/src/ui/auth/DevGate.tsx`
- `/home/user/simap-wt180/src/ui/auth/authChannel.ts`
- `/home/user/simap-wt180/src/ui/checkin/CheckinView.tsx`
- `/home/user/simap-wt180/src/ui/report/ReportProvider.tsx`
- `/home/user/simap-wt180/src/ui/shell/snow-z.test.ts`
- `/home/user/simap-wt180/work/tickets/SIM-179/plan.md`
