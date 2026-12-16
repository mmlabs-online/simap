# Review — SIM-223.1

## Attempt 1 — 2026-12-16
Verdict: PASS

Reviewed commit 78efc065 against `origin/main` (which contains SIM-223), with the plan's three amendments (D213,
SIM-223 review dot fix, D213-b) taking precedence over the plan body.

### Checks (run by reviewer)
- `pnpm format:check` — exit 0, "All matched files use the correct format." (log: `$TMPDIR/sim2231-review-format.log`)
- `pnpm typecheck` — exit 0, route types generated, tsc clean (`$TMPDIR/sim2231-review-typecheck.log`)
- `pnpm check:layers` — exit 0, "check-layers: 2476 files, no violations" (`$TMPDIR/sim2231-review-layers.log`)
- `pnpm test` — exit 0, "Test Files 977 passed | 1 skipped (978)", "Tests 10123 passed | 7 skipped (10130)"
  (`$TMPDIR/sim2231-review-test.log`). This is the full run the implementer had not repeated after its last test edit;
  it is green, `scripts/check-tokens.test.ts` included.

### Acceptance criteria
- [x] The panel shows the hero card, ball chips and bordered results, with no disclaimer line and no hash, salt or
  "how to check" anywhere in the UI (D213); result rows still show draw no., time, number, winners and prize. Evidence:
  - Hero: `src/ui/gaming/LotteryPanelParts.tsx:19-60` (`PanelHero`, jackpot `text-title` at :37, draw pill :43-54,
    price :55), wired at `src/ui/gaming/LotteryPanel.tsx:76`; tests `LotteryPanel.test.tsx:34` ("open hero card …"),
    `LotteryPanelParts.test.tsx` "PanelHero" (open / salesClosed / drawing / no phase).
  - Fun line removed from the panel (`LotteryPanel.tsx:50` area, old `<p>{copy.fun}</p>` gone); open-draw commitment
    `<section>` removed; asserted by `LotteryPanel.test.tsx:34` (`not.toContain(copy.fun)`, no 64-char `a` hash, no `<details`).
  - Ball chips: `TicketBalls` `LotteryPanelParts.tsx:64-88` using `BALL_CHIP` (`BallPicker.tsx:16`); tests
    `LotteryPanel.test.tsx:105`, `LotteryPanelParts.test.tsx` "TicketBalls" (leading zeros `007`, no `<ul>` when empty).
  - Bordered results with no expand: `LotteryParts.tsx:85-98` (`ResultRow` plain content), `:115` (bordered `<ul>`);
    test `LotteryPanel.test.tsx:75` asserts winners, count, "Draw #11", "472", the bordered `<ul>` class, and the absence
    of `aria-expanded`, `aria-controls`, `salt-11`, the 64-char `b` hash, any `[0-9a-f]{64}`, "SHA-256", "How to check".
  - UI-wide grep (`src/ui`, `src/app` minus `src/app/api`) for `sha-?256|how to check|salt|commitment|hash`: the only
    hits are `lottery-api.ts:42,52-53` (DTO parsing, must stay), `lottery-fixtures.ts` (test data), the doc comment at
    `LotteryParts.tsx:101`, the negative assertions in `LotteryPanel.test.tsx`, and unrelated `url.hash` /
    `imageSha256` code. No render path shows a hash, salt or check steps.
- [x] The My Portal card is unchanged. `git diff --stat origin/main...HEAD -- src/ui/gaming/SiLoteriCard.tsx
  src/ui/gaming/SiLoteriCard.test.tsx` is empty; the card still renders `copy.fun` (`SiLoteriCard.tsx:88`) and its test
  still asserts "Just for fun. Cookies have no cash value." (`SiLoteriCard.test.tsx:27`), green in the full run.
  `JackpotBlock`, `DrawCountdown`, `MyTickets` (imported by the card at `SiLoteriCard.tsx:18` and the Buy sheet at
  `LotteryBuySheet.tsx:12`) are byte-identical to main.
- [x] Keyboard and screen-reader accessible; works at 390 px.
  - One live region: `LotteryPanel.tsx:51` is the only `aria-live` in the panel, its parts and `LotteryDialog`;
    test `LotteryPanel.test.tsx:124`.
  - sr-only draw line outside the hidden pill (`LotteryPanelParts.tsx:42`), ticking text `aria-hidden="true"` (:44).
  - Results readable without the toggle: each row is a plain `<li>` with text (`LotteryParts.tsx:88-96`), so screen
    readers read every field in list order; nothing is hidden behind `hidden`. No focusable element was lost that held
    content.
  - Info row icon is decorative (`Icon` is `aria-hidden` without a label, `src/ui/Icon.tsx:28`), real text follows;
    test `LotteryPanel.test.tsx:114`.
  - 390 px: `min-w-0` on the hero and pill (:34, :45), `flex-wrap` on the pill and chip list (:45, :76), `min-w-0` text
    in the info row (:95), winners line keeps `CLIP` (`LotteryParts.tsx:91`). No fixed widths. Manual phone check stays
    with Ming (plan *Ming verification after merge*).
- Ming verification after merge (not reviewer-verifiable; carry into the PR): open the kiosk panel on a phone and on
  desktop, near and away from the kiosk, with and without own tickets and with at least one result: it looks like a game
  screen, there is no "Just for fun" line, no hash, salt or "how to check", and result rows do not expand.

### Plan amendments
- D213-b "do not touch": `git diff --stat origin/main...HEAD -- src/ui/gaming/lottery-api.ts
  src/ui/gaming/lottery-fixtures.ts src/server src/lib src/app` is empty. DTOs, parsing, fixtures and server untouched.
- Removed copy keys (`commitment`, `results.saltLabel`, `results.hashLabel`, `results.howToCheck`,
  `src/ui/copy/lottery.ts`): grep of `src` finds no reader left; typecheck green confirms. `fun` kept (card reader).
- `openResultId` / `openId` / `orgId` props removed: the only caller (`LotteryPanel.tsx:129-138`) never passed
  `openResultId`; no other reader (grep).
- Dot fix (SIM-223 review Issue 1): `DOT` is shape only (`BallPicker.tsx:13`); each use sets its own position and colour
  (`:16`, `:50`, `:80`). In `DigitRow` the base `after:bg-transparent` and `peer-checked:after:bg-surface/50` are on
  different variants, so the checked colour wins; `PickBalls` and `BALL_CHIP` have no competing class. Test
  `BallPicker.test.tsx` (2 cases).

### Deviations judged
- `bg-surface` instead of the nonexistent `bg-surface-variant`: accepted; the plan's Assumptions told the implementer to
  use the nearest existing token.
- Extra `BallPicker.test.tsx`: accepted; the dot-fix amendment asks for that render test, and impl-log lists it under
  *Out-of-plan files*.
- No `fairness` copy key: correct; D213 drops the Fairness fold.
- Countdown as one wrapping flex row instead of `DrawCountdown`'s two `<p>`: accepted; it is the "draw pill" the ticket
  asks for, stays `aria-hidden` with the sr-only line outside it, and wraps at 390 px. The countdown strings are unchanged
  (`LotteryPanelParts.test.tsx` phases).

### Issues
None.

### Rules (CLAUDE.md)
No violations found.
- R1: new file imports only `@/lib/**`, `../copy/*`, `../Icon`, `./BallPicker`; `check:layers` clean.
- R4: every changed file is in the plan or its amendments; `BallPicker.test.tsx` is justified. No High path touched.
- R5: checks green; new pieces covered by `LotteryPanelParts.test.tsx`, `BallPicker.test.tsx`, updated `LotteryPanel.test.tsx`.
- D36: all new text comes from `lotteryCopy`; no inline UI strings added.
- Style guide §4: no `gradient` in the changed files (grep); only token classes, no hex or arbitrary px (check-tokens green).

### Blockers from review agents
None.

### Nits (do not block)
- 💭 `LotteryPanelParts.tsx:76`: every group's `<ul>` reuses `aria-label={copy.myTickets}`, the same label as the
  enclosing `<section>`; with a selling and a pending group a screen reader hears two identical list names. Labelling
  each list with `copy.myTicketsGroup(g.drawNo)` would be clearer. (The plan's test text asked for this label, so not
  a defect.)
- 💭 `LotteryPanelParts.tsx:34`, `:93`: hero and info row use `bg-surface`, likely the same tone as the dialog body, so
  the cards stand out by border only. Fine for now; revisit if Ming finds the panel flat.

### Follow-ups (out of scope)
- Spec conflict to flag: `docs/spec-v1.md:3167-3168` (GAM-02 *Fairness by commit-reveal*) still says "the panel shows
  how to check the hash", which contradicts GAM-05 (`docs/spec-v1.md:3257-3258`) and D213. A spec-only edit should
  drop that clause (D213 amends GAM-05; GAM-02 was missed).
