Status: READY

# Plan — SIM-223.1: Tidy the SiLoteri kiosk info panel layout (GAM-05)

## Scope summary
Restyle the kiosk info panel only. No data, API, Buy button or Buy sheet change.

- Spec GAM-05 *Panel* (docs/spec-v1.md, the same section SIM-223 quotes at 3260-3273): the panel is the information panel
  for every viewer: jackpot, draw no. and time (UTC+7) with a live countdown, the commitment hash, "My tickets", the last
  results each expandable to number, salt and hash, and the line "Walk up to the kiosk to buy" while the member is away.
  Keyboard-operable, screen-reader labelled (the countdown is not announced every second), works at 390 px. Content stays
  as it is.
- work/decisions.md D212 (line 219): "The kiosk panel stays for every viewer as an information panel … without a Buy area."
- Ticket scope: hero card (jackpot large, draw pill with draw no./time UTC+7 and countdown, price small); commitment
  folded in `<details>` ("Fairness"), truncated, full value on expand; "My tickets this draw" as ball chips reusing
  SIM-223's ball style; results as a bordered list (verify details unchanged); the walk-up line as a muted info row;
  token cards only (no new hex); SiLoteriCard unchanged.
- Style guide docs/art/style-guide.md §4: "Gradients: none. Use 2–3 flat tones". `scripts/check-tokens` forbids hex,
  `rgb(` and arbitrary px.
- Ticket Out of scope: the Buy button and Buy sheet (SIM-223), data or API changes.

## Acceptance criteria → verification
| # | Criterion | How the reviewer verifies it |
|---|---|---|
| 1 | The panel shows the hero card, the folded commitment, ball chips and bordered results; content and verify details unchanged. | `LotteryPanel.test.tsx` › "hero card", "commitment folded", "my tickets as ball chips", "results bordered, verify details unchanged" (below). The existing content assertions (jackpot, "Draw #12", "16:00 (UTC+7)", "Ticket price: 5 cookies", fun line, winners, salt, hash, "How to check", ids and `aria-expanded`) stay green; the only assertion that changes is the commitment `<code>` class (see Tests). |
| 2 | The My Portal card is unchanged (its tests still pass untouched). | `SiLoteriCard.test.tsx` is not in the diff; `git diff main -- src/ui/gaming/SiLoteriCard.tsx src/ui/gaming/SiLoteriCard.test.tsx` is empty. `LotteryParts.test.tsx`-style card tests pass without edits. New panel pieces live in a new file, and the shared `JackpotBlock`, `DrawCountdown` and `MyTickets` are not edited. |
| 3 | Keyboard and screen-reader accessible; works at 390 px. | `LotteryPanel.test.tsx` › "a11y after the tidy": the dialog stays labelled, one `aria-live="polite"`, the countdown text stays `aria-hidden` with the sr-only draw line, `<summary>` is a native focusable element with visible text, the ball chip list is a labelled `<ul>`, the away row has a decorative `aria-hidden` icon plus real text. 390 px: classes `min-w-0`, `flex-wrap`, `truncate`/`break-all` asserted; local run in devtools at 390 × 844: no horizontal scroll, the hash never overflows. |
| 4 | Token classes only. | `pnpm test` (runs `scripts/check-tokens.test.ts`) and `pnpm check:layers`. No gradient classes in the new file (`grep -n "gradient" src/ui/gaming/LotteryPanelParts.tsx` is empty). |

## Ming verification after merge
Open the kiosk panel on a phone and on desktop, near and away from the kiosk, with and without own tickets and with at
least one result: it looks like a game screen, the commitment is folded, and a result row still opens to its salt and hash.

## Files to create / modify
| File | Change | Required because | High path? |
|---|---|---|---|
| `src/ui/gaming/LotteryPanelParts.tsx` (new) | Panel-only pieces: `PanelHero` (jackpot at `text-title`, draw pill with draw text and countdown, price small; keeps the sr-only draw line and the `aria-hidden` ticking text), `FairnessFold` (`<details>` + `<summary>` "Fairness" with a truncated hash preview; full `<code class="break-all">` inside), `TicketBalls` (ball chips per open draw), `InfoRow` (muted row with a decorative `info` icon and the gate text). Imports `drawTimeLabel`, `formatCountdown`, copy, `Icon`, and the ball style from `./BallPicker`. | The shared `LotteryParts.tsx` is also the card's source; panel-only variants go in a new file so the card renders exactly as before. | no |
| `src/ui/gaming/LotteryPanelParts.test.tsx` (new) | Static render tests for the four pieces. | R5. | no |
| `src/ui/gaming/LotteryPanel.tsx` | In `LotteryPanelView` (the body after SIM-223): replace `JackpotBlock` + `DrawCountdown` by `PanelHero`, the commitment `<section>` by `FairnessFold`, `MyTickets` by `TicketBalls`, the gate paragraph by `InfoRow`. Body stays `flex flex-col gap-4`. Gate, mode and super-admin conditions are unchanged. | The panel markup. | no |
| `src/ui/gaming/LotteryPanel.test.tsx` | Update the commitment `<code>` assertion (line ~60 on main) and add the cases below. Nothing else removed. | R5; the exact class string of the commitment changes. | no |
| `src/ui/gaming/LotteryParts.tsx` | Only `ResultsList` and its private `ResultRow` change (outer list becomes a bordered, rounded block; rows keep the same button, ids, `aria-expanded`, detail content). `JackpotBlock`, `DrawCountdown`, `MyTickets` untouched. | `ResultsList` is imported only by the panel (checked: `SiLoteriCard.tsx:18` imports `DrawCountdown, JackpotBlock, MyTickets`), so restyling it does not change the card. If the implementer finds another importer, stop and add a `variant` prop defaulting to today's markup instead. | no |
| `src/ui/gaming/BallPicker.tsx` | Only if SIM-223 did not already export its ball look: export one small `BALL_CHIP` class constant (or `BallChip` component) and use it inside the file. No behaviour change. | Reuse of "SIM-223's ball style" (ticket scope). Skip when it is already exported. | no |
| `src/ui/copy/lottery.ts` | Add `fairness: "Fairness"` (the summary label; the existing `commitment` text is reused inside the fold). Add nothing else unless needed; keep every existing key (the card and tests read them). | D36: UI copy in `src/ui/copy/lottery.ts`. | no |
| `src/ui/copy/lottery.test.ts` | Only if a new copy function is added (default: none, `fairness` is a plain string). | R5. | no |

No High path is touched (checked against loop.config.md *High paths*). A pure helper `shortHash(hash)` (first 8 + "…" + last 6)
goes in `src/lib/lottery/panel.ts` only if the implementer prefers it over CSS `truncate`; then add it to
`src/lib/lottery/panel.test.ts` ("keeps short strings whole"). Default: CSS `truncate` only, no helper.

## Data model / migration
None.

## API contract
None.

## Tests to write
| Test (file › name) | Covers |
|---|---|
| `LotteryPanel.test.tsx` › "hero card: jackpot at text-title, draw pill with 'Draw #12 · 16:00 (UTC+7)' and 'Draws in 1:00:00', price 'Ticket price: 5 cookies'" | AC1 hero |
| `LotteryPanel.test.tsx` › "pending jackpot note still shows in the hero (jackpotPending)" | content unchanged |
| `LotteryPanel.test.tsx` › "commitment folded: `<details>` without `open`, `<summary>` contains 'Fairness', full 64-char hash in `<code>` inside the details" | AC1 fairness |
| `LotteryPanel.test.tsx` › "my tickets as ball chips: '001' and '472' in chips with the ball class, `<ul aria-label='My tickets this draw'>`; empty state text; none for super-admin" | AC1 balls |
| `LotteryPanel.test.tsx` › "results bordered list: `border` and `rounded` on the list; salt, hash, 'How to check', `aria-controls`/`id` pairs and `aria-expanded` unchanged" (the existing results test stays green untouched) | AC1 results |
| `LotteryPanel.test.tsx` › "away line is a muted info row with an `aria-hidden` icon and the text 'Walk up to the kiosk to buy'; 'Check in to this room first.' elsewhere; super-admin text" | AC1 info row |
| `LotteryPanel.test.tsx` › "a11y: one aria-live, labelled dialog, countdown aria-hidden, sr-only draw line still present" (existing a11y test stays green) | AC3 |
| `LotteryPanelParts.test.tsx` › "PanelHero in phases open, salesClosed ('Sales closed · mm:ss'), drawing ('Drawing…')" | countdown text unchanged |
| `LotteryPanelParts.test.tsx` › "TicketBalls: groups per draw, leading zeros kept ('007'), no chips markup when empty" | leading zeros |
| `SiLoteriCard.test.tsx` (existing, untouched) | AC2 |
| `pnpm test`, `pnpm typecheck`, `pnpm check:layers`, `pnpm format:check` | checks, tokens |

## Approach
1. Create `LotteryPanelParts.tsx` (`"use client"` like `LotteryParts.tsx`; imports only `@/lib/**`, `../copy`, `../Icon`, siblings, so R1 holds).
   - `PanelHero({ draw, serverMs, phase, mode })`: a card `rounded-xl border border-border bg-surface-variant p-4 flex flex-col gap-2`; the jackpot as `<p class="text-title font-semibold">` under a `<section aria-label={copy.jackpot}>` with the same `<h3>` caption; the pill `rounded-full bg-surface px-3 py-1 text-label` holds the `copy.draw(...)` text and the countdown line, both inside the `aria-hidden` wrapper; the sr-only `copy.drawSr` line stays outside it; price as `text-caption text-text-secondary`. The countdown is shown only when `mode === "open"` as today; the pending note keeps its current paragraph above the card.
   - `FairnessFold({ commitment })`: `<details class="rounded-xl border border-border bg-surface">`; `<summary class="flex min-h-11 cursor-pointer items-center gap-2 px-4 text-label">` with "Fairness" and an `aria-hidden` truncated preview (`min-w-0 flex-1 truncate text-caption text-text-secondary`); body `<p>` caption `copy.commitment` and `<code class="text-caption break-all">`. Native `<details>` gives keyboard and screen-reader behaviour with no state code.
   - `TicketBalls({ groups })`: same section/heading and empty text as `MyTickets`, but the numbers in a `<ul aria-label>` of small round chips using the SIM-223 ball style at the small size (flat fill, border, top-left highlight dot; no gradient, §4).
   - `InfoRow({ children })`: `flex items-start gap-2 rounded-xl border border-border bg-surface-variant px-4 py-3 text-label text-text-secondary` with `<Icon name="info" … aria-hidden>`.
2. Wire them into `LotteryPanelView` without changing any condition (`mode`, `phase`, `viewer.superAdmin`, `gate.reason !== "closed"`).
3. Restyle `ResultsList`: `ul` becomes `overflow-hidden rounded-xl border border-border` with `px-4` rows and the existing `border-b` dividers; row markup, ids and `hidden` logic untouched.
4. Copy additions in `src/ui/copy/lottery.ts` only; existing keys kept.
5. Update and add tests, then run `pnpm test`, `pnpm typecheck`, `pnpm check:layers`, `pnpm format`.
Rules: R1 (UI imports lib/copy/siblings only), R4 (nothing beyond the list), R5 (tests), token-only classes.

## Specialist input used
From SIM-223 (no consults of its own, fast lane):
- ux-architect *Info panel*: hero card with `text-title` jackpot and draw/countdown pill, price small; ball-style "My tickets"; bordered results; `<details>` "Fairness" with `truncate`; token cards with `border-border`, `rounded-xl`, 16 px gaps; muted info row with an icon for the away line. Adopted.
- Rejected: the "copy button" on the commitment (not in the ticket scope); the radial-gradient ball (style guide §4: no gradients; SIM-223 already chose flat balls).
- frontend-developer: static render tests in the node env, the panel stays a pure view, token classes only. Adopted.

## Assumptions
- This plan builds on SIM-223's plan (`LotteryPanel` without the inline buy form, `BallPicker`'s ball style available for reuse) and is built after SIM-223 merges. Line numbers above refer to main before SIM-223; rebase on the merged main first and re-read `LotteryPanel.tsx` and `LotteryPanel.test.tsx` (SIM-223 edits both heavily).
- Hotspots: `LotteryPanel.tsx`, `LotteryPanel.test.tsx`, `BallPicker.tsx`, `src/ui/copy/lottery.ts` are also edited by SIM-223 (IN_PROGRESS); no overlap once it is merged.
- If SIM-223 did not export a reusable ball class, the small `BALL_CHIP` export in `BallPicker.tsx` is allowed (recorded in the impl log).
- Tokens named here (`bg-surface-variant`, `text-title`, `rounded-xl`, `border-border`) come from the ux consult; the implementer confirms each exists in globals.css and uses the nearest existing token if not (no new hex).
- Size: about 150 product lines and 120 test lines; one cycle.

## Blocking questions
None.

## Split proposal
None.

## Amendment D213 (2026-12-16, Ming: "bỏ 2 dòng text này") — overrides the parts above where they conflict
- **No Fairness fold.** Drop `FairnessFold`, the `fairness` copy key and the "commitment folded" test. Remove the open draw's commitment `<section>` from `LotteryPanel.tsx` entirely. Settled results keep their expandable number, salt and hash (`ResultRow` verify details unchanged, `LotteryParts.tsx:124`).
- **No disclaimer on the panel.** Remove the "Just for fun. Cookies have no cash value." line from `LotteryPanel.tsx`. Keep the `fun` copy key: `SiLoteriCard` still renders it and its tests stay untouched.
- **Tests:** replace the old commitment `<code>` assertion and the panel's fun-line assertion with: the panel HTML contains neither `copy.fun` nor `copy.commitment` nor the open draw's commitment hash; a settled result still shows its salt and hash. `SiLoteriCard.test.tsx` still asserts the fun line (unchanged).
- AC1 reads: the panel shows the hero card, ball chips and bordered results, with no disclaimer line and no open-draw commitment (D213); verify details of settled results unchanged.
- Leave the `commitment` copy key in place if anything else still reads it; remove it only if nothing does (check with grep).

## Amendment: SIM-223 review 🟡 (2026-12-16)
- Fix the hidden highlight dot on the three big balls: in `src/ui/gaming/BallPicker.tsx` the shared `DOT` class string sets `after:bg-transparent` (and `after:top-*`), which Tailwind emits after `PickBalls`' `after:bg-surface/50`, so the dot never shows. Keep only position-free shape classes in `DOT` and give each use its own colour and position. Add a render test that the big balls carry the dot colour class without `after:bg-transparent`. (See `work/tickets/SIM-223/review.md` Issue 1 after SIM-223 merges.)

## Amendment D213-b (2026-12-16, Ming: "ẩn tất cả SHA hash khỏi UI k để user thấy") — overrides the parts above where they conflict
- **No verify details anywhere in the UI.** In `src/ui/gaming/LotteryParts.tsx`, `ResultRow` no longer expands: drop the toggle button, `aria-expanded`/`aria-controls`, the hidden detail `<div>` (salt, hash, how-to-check) and its `useState`/`useId`; render the row (draw no. and time, number, winners or winner count, prize) as plain content in the bordered list. Drop the `openId` prop of `ResultsList` and its callers if nothing else needs it.
- **Copy:** remove `commitment`, `results.saltLabel`, `results.hashLabel`, `results.howToCheck` from `src/ui/copy/lottery.ts` (and their cases in `lottery.test.ts`) once grep shows no reader.
- **Do not touch** `lottery-api.ts` parsing, the DTOs, fixtures or any server code: the API still returns commitment and salt (spec: API unchanged).
- **Tests:** the panel HTML (open draw and settled results, row "opened" or not) contains no 64-char hash, no salt, no "SHA-256", no "How to check", no `aria-expanded` on result rows; result rows still show number, winners and prize. Replace the old verify-details assertions. `SiLoteriCard` is unchanged (it never showed them).
- Revised AC1: the panel shows the hero card, ball chips and bordered results; no disclaimer line and no hash, salt or "how to check" anywhere in the UI (D213).
