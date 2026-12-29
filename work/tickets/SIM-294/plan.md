Status: READY

# Plan — SIM-294: Tug-of-war play sheet and match (slice 1 of 2: the match, playable in the demo)

**High path: none.** No file below matches `high:` in `.github/risk-tiers.yml`; the PR is Medium (default tier).
`package.json` gets one script line and no dependency.

**Defaults Ming should see in the PR**
1. **Two PRs.** This one is the sheet and the match, to try in the demo. Calls to the real server, re-sending a result and
   the "Leave this match?" question come in a second ticket (*Split proposal*). Nobody can play in production in between:
   nothing opens the sheet and the server refuses to switch the game on (D258).
2. **Warnings last 0.7 to 0.8 s** and a brace needs 0.2 s, so the player has about 0.5 s to press. An unbraced buffalo or
   dragon yank loses the match from the middle. These are the SIM-289 numbers; changing them means new golden cases.
3. **A press of 0.2 s or longer is a brace, not a pull.** Slow tappers see "Braced" instead of a pull.
4. **The member's side is their own character** with today's walk, sit and wave frames; no new art.
5. **Each warning says what to do** ("Yank coming. Hold!"), and its word is also spoken to screen readers. A screen reader
   user probably still cannot react in time; the PR says so.

## Scope summary
- GAM-19: "After 3-2-1 a match lasts at most 15 s. Each tap pulls the rope towards the member; [...] **holding** braces";
  "Each shows what it is about to do, by its pose and by a word and icon."; "the same start value and input always give
  the same result".
- GAM-21 *Sheet*: "The five opponents with reward and state (open, locked, beaten this week), the fee, the balance and
  'Just for fun. Cookies have no cash value.' Paying starts 3-2-1. The match shows the rope, the opponent and its warning,
  the time left and one big button. Space or the button: tap to pull, hold to brace. Key repeat is not a tap."
- GAM-21 *Hold to play*: "holding pulls at a steady 6 taps a second and letting go braces. [...] The browser remembers it."
- GAM-21 *Accessibility*: "With reduced motion nothing shakes or flashes and warnings still show as a word and icon. [...]
  The time and the result are announced once each, not every second."
- GAM-21 *Phone*: "Works at 390 px with one thumb; tapping never zooms, scrolls or selects text."
- GAM-20 *Reward*: "Playing a beaten opponent again costs 50 and pays nothing; the sheet says so before the member pays."
- GAM-20 *Result*: "sends only its list of presses and releases, never a result".
- OQ-383: "Ming tries them in the pull request of the sheet, before the switch is shown." D261 (3): the start carries the
  client's rules version.

Slice 2 covers GAM-20 *Leaving* and *Re-sends* on the browser side.

## Acceptance criteria → verification
| # | Criterion (ticket.md) | How the reviewer verifies it |
|---|---|---|
| 1 | Each opponent shows as open, locked or beaten; a beaten one says before paying that it pays nothing | `TugChoose.test.tsx`; `/dev/tug?state=ladder` |
| 2 | Space and the big button both work; key repeat is not a tap | `input.test.ts`, `runner.test.ts`; Playwright on `/dev/tug`: Space and pointer each move the marker, and a held Space with repeats gives one brace and no pull |
| 3a | The result shown is the one from the server | `play-flow.test.ts › shows the answer, not the local winner`; no win or loss text before the answer |
| 3b | After a network loss the same input is sent again for up to 2 minutes | **Slice 2** |
| 4 | Leaving asks first and says the fee is lost | **Slice 2** |
| 5 | Hold to play pulls at 6 a second, braces on release, and is remembered | `runner.test.ts` (hold mode), `hold-pref.test.ts`; reload `/dev/tug` with the switch on |
| 6 | Reduced motion: nothing shakes, warnings are word and icon, time and result announced once | `TugMatch.test.tsx`, `announce.test.ts`; Playwright with `reducedMotion: "reduce"` |
| 7 | 390 px, one thumb, no zoom, scroll or selection | Playwright, 390 x 844 with touch: after 30 fast taps and a 2 s press, `visualViewport.scale` is 1, scroll is 0 and the selection is empty |
| 8 | The demo works from one file (OQ-383) | `pnpm demo:tug` writes `.cache/tug-demo.html`; opened offline and in `<iframe sandbox="allow-scripts">` a full match plays with no request and no error; `html.test.ts` |
| 9 | The demo shows opponent, result, length, pulls, braces and warnings answered after each match | `match-stats.test.ts`; screenshot |

The reviewer leaves 3b and 4 open for slice 2; they do not block this PR.

## Ming verification after merge
Before the merge: Ming plays the HTML demo on his phone and desktop and judges difficulty and feel (OQ-383).
After the merge: none; the sheet is not mounted anywhere.

## Files to create / modify
| File | Change | Required because | High path? |
|---|---|---|---|
| `src/lib/tug/runner.ts` + `.test.ts` | New. Wall-clock driver around `tugStep`; records the input list | AC2, 3a, 5 | no |
| `src/lib/tug/input.ts` + `.test.ts` | New. Merges Space and pointer ids into one down/up state | AC2, 7 | no |
| `src/lib/tug/hold-pref.ts` + `.test.ts` | New. `simap.tug.hold` in localStorage, same pattern as `src/lib/push/hint.ts` | AC5 | no |
| `src/ui/tug/play-flow.ts` + `.test.ts` | New. `TugPlayApi` type and the phases | AC1, 3a | no |
| `src/ui/tug/useTug.ts` | New. React hook: flow, 25 ms timer, DOM input | AC2, 7 | no |
| `src/ui/tug/TugHost.tsx` | New. The one dialog; focus per phase, live region | AC1, 6 | no |
| `src/ui/tug/TugChoose.tsx` + `.test.tsx` | New. Opponents, balance, switch, how-to, Pay | AC1, 5 | no |
| `src/ui/tug/TugMatch.tsx` + `.test.tsx` | New. Countdown, time, rope track, warning, big button | AC2, 6, 7 | no |
| `src/ui/tug/TugStage.tsx` | New. Opponent sprite, member figure, rope in the scene | GAM-19 | no |
| `src/ui/tug/member-figure.ts` + `.test.ts` | New. Boxed member poses on one shared frame | figure must not jump | no |
| `src/ui/tug/TugResult.tsx` + `.test.tsx` | New. Checking, result and failure views | AC3a | no |
| `src/ui/tug/announce.ts` + `.test.ts` | New. Pure text for the live region | AC6 | no |
| `src/ui/copy/tug.ts` | Add `tugSheetCopy`; `tugSettingsCopy` stays as it is | D36 | no |
| `src/lib/icons.ts` | Add `back_hand`, `bedtime`, `touch_app` in alphabetical order | warning, brace and tap icons | no; **shared** |
| `src/app/dev/tug/page.tsx` + `page.test.tsx` | New. Same dev gate and test as `/dev/xidach/sheets` | demo | no |
| `src/app/dev/tug/TugDemo.tsx` | New. Real `TugHost` over an in-memory server, and the numbers table | AC8, 9 | no |
| `src/app/dev/tug/demo-server.ts` + `.test.ts` | New. In-memory `TugPlayApi` using `tugReplay` | real rules in the demo | no |
| `src/app/dev/tug/match-stats.ts` + `.test.ts` | New. Numbers for Ming from the replay | AC9 | no |
| `scripts/tug-demo.mjs` | New. Builds the single HTML file | AC8 | no |
| `scripts/tug-demo/main.tsx`, `scripts/tug-demo/assets.d.ts` | New. Browser entry; types for `?inline` and `?raw` imports | AC8 | no |
| `scripts/tug-demo/html.mjs` + `html.test.ts` | New. Pure assembly, escaping and the self-contained check | AC8 | no |
| `package.json` | Add script `demo:tug`; no dependency | AC8 | no; **shared** |
| `README.md` | Two lines on `/dev/tug` and `pnpm demo:tug` | findable | no |
| `work/tickets/SIM-294/screenshots/*` | Phone and desktop PNGs and one GIF | UI PR rule | no |

Shared with the parallel xì dách session: only `icons.ts` (three added lines) and `package.json` (one line). Do **not**
touch `LotteryDialog`, `CheckinPage`, `RoomMap`, `copy/api.ts` or anything under `xidach`.

## Data model / migration
None.

## API contract
No endpoint change. `TugPlayApi` follows the merged routes: `mine()` → `TugMyState`; `start(StartPlayInput)` →
`TugStartAnswer`; `result(id, PlayResultInput)` → `TugResultAnswer`; each resolves to `BattleResult<T>`
(`src/ui/pet-battle/battle-api.ts:19`). Slice 2 adds the implementation over `apiFetch`.

## Tests to write
| Test (file › name) | Covers |
|---|---|
| runner › live match equals `tugReplay` for every opponent, 50 seeds, both modes, irregular `advance` gaps | the server decides the same: winner, endTick, pos and every position |
| runner › the recorded input passes `validatePlayResult` after JSON and is never `sentTooEarly` at zero latency | GAM-20 |
| runner › `TUG_BOTS` inputs fed as timestamps give the bot's own result | rules unchanged by the runner |
| runner › press and release in one tick is one pull; several pairs in one tick keep their order | fast taps |
| runner › a button held at Go is a press at tick 0; a tap that ended before Go is nothing | countdown |
| runner › a late event goes to the next unplayed tick; events from tick 300 on or after a winner are dropped; at most 1000 entries | bounds |
| runner › a 5 s stall is caught up in one `advance` | hidden tab |
| input › two sources held, one released: still down; `releaseAll` gives one release | Space plus finger, blur |
| input › a bad `timeStamp` (0, future, over 1 s old) falls back to now | odd WebViews |
| hold-pref › missing, throwing and full storage read as off and never throw | sandboxed frame |
| play-flow › start body has the opponent, tile and `TUG_RULES_VERSION`; Go is 3000 ms after the answer arrived | D261 (3) |
| play-flow › shows the answer, not the local winner; no win or loss while checking | AC3a |
| play-flow › no second start while paying, playing or sending; mode is fixed from Pay | D261 (2) |
| play-flow › a refused start returns to Choose with its message; a failed result shows the failure view | errors |
| TugChoose › open, locked and beaten rows; "pays nothing" above Pay; preselects the highest open opponent, not a beaten one | AC1 |
| TugChoose › Pay is off with the reason: cookies off, event, cannot play, too few cookies, own match running | GAM-20 |
| TugMatch › every kind and stage in both modes has a word and an icon; no scale class with reduced motion | AC6 |
| TugResult › won and paid, won unpaid, lost | GAM-20 |
| announce › countdown, Go, each warning and the result once; nothing per tick or for the act stage | AC6 |
| member-figure › all poses share one box; missing pants art falls back; no hand item | figure |
| demo-server › a bot's input gets the replay's result | demo is honest |
| match-stats › known inputs per opponent; hold mode does not count the brace at tick 0; events after the end do not count | AC9 |
| html › escapes `</script` and `<!--`; rejects a remote script, style, font or image and a non-data `url()` | AC8 |
| dev page › production and test mode never load the demo | R3 pattern |

## Approach
1. **Runner.** `createTugRunner(setup, goAt)` with `press(down, at)`, `advance(now)`, `match()` and `input()`.
   - An event's tick is `floor((at - goAt) / 50)`, never below the next unplayed tick or the previous event's tick.
   - Before Go only the held state is kept, and it becomes a press at tick 0 in both modes.
   - Tick `t` is played once `now >= goAt + (t + 1) * 50`, so a result can never be sent too early.
   - Only real changes of state are recorded, at the tick where they are fed to `tugStep`; `tugReplay` reads press or
     release from the list position (`match.ts:153`).
2. **Timer.** One 25 ms interval calls `advance(performance.now())` and sets React state only when the tick changes
   (20 a second). No `requestAnimationFrame`: a throttled hidden tab still finishes the match. The marker eases with a
   short CSS transition, which `globals.css` already removes for reduced motion. No drawing feeds back into the match.
3. **Input.** During countdown and match:
   - Window `keydown`/`keyup` on `code === "Space"`: `preventDefault` on both, ignore `repeat`.
   - Button: `pointerdown` with capture; release on `pointerup`, `pointercancel` and `lostpointercapture`.
   - A `click` with `detail === 0` (assistive tech, Enter) is one tap; repeated Enter is blocked.
   - `blur`, `pagehide` and a hidden tab release everything.
   - An effect sets `touch-action: none`, no selection and no callout on the closest `<dialog>` and cancels `contextmenu`;
     `overscroll-behavior: none` goes on the root. All is undone at the end. The viewport meta stays.
4. **Phases.** closed → choosing → paying → playing (countdown and match) → sending → result or failed. `mine()` is read
   at every opening and on "Play again". One result attempt in this slice. During paying, playing and sending `onClose`
   and the scrim do nothing; the browser's forced close on a second Escape is slice 2.
5. **Views.** `LotteryDialog` size `md`, without `onKeyDown` so the footer stays in view. The warning banner (reserved
   height) and the button (about 140 px, smaller with `tight:`) sit in the footer. Body, top to bottom: opponent, time bar
   with seconds, scene, rope track. Marker: centre minus `pos / 1000` of half the width, so towards the member on the left.
   - Opponent: `tugCue` and `tugPose` at `match.tick`, 2x. At the result its pose is the opposite of the member's.
   - Member: `walk.e` 0 and 1, changing per counted pull; `sit.e` braced; `wave` on a win when `hasWave`, else `stand`;
     `sit.s` on a loss. The code-drawn rope joins the hand to `TUG_ROPE_ROWS`; check the height in a screenshot.
   - Icons: nap `bedtime`, yank `warning`, burst `graphic_eq`, heavier `arrow_downward`, "Braced" `back_hand`, button
     `touch_app`. Request `iconFontHref()` once and see 200: one unknown name breaks every icon in the app.
   - Focus: chosen radio; big button at countdown; result heading. Result buttons are disabled for 1 s, so a player still
     tapping cannot dismiss or pay again.
   - `TugHost` takes `tug` and `art: { atlas, look, sheetUrl? }`. SIM-295 passes the page's own atlas and
     `useMyCharacter`; without them the member side is a grey box and the match still works.
6. **Copy.** Choose, tips, match, warning and result words exactly as in `consult-ux-architect.md` → *Copy*. Reuse
   `tugOpponentNames`, `cookies()` and the existing fun line. Refusals use `apiErrorMessage` here; slice 2 adds the
   sheet's own words.
7. **Demo component**, the same for `/dev/tug` and the file.
   - `demo-server.ts`: 300 ms latency, random uint32 seed from `Math.random`, all five opponents always open, balance reset,
     result from `tugReplay`. Request ids come from a counter through the `newId` option of `useTug`; no code here calls
     `crypto.randomUUID` directly.
   - `?state=ladder|poor|event|refused|failed` for screenshots.
   - Under the sheet, newest first, selectable text: opponent, won or lost, length in seconds, counted pulls (and per
     second), braces, warnings answered in time. "In time" means braced on the first tick of a yank or burst. Naps are
     listed apart as "naps used" (at least one counted pull); "heavier" has no right answer and is not counted.
8. **Single file.** `pnpm demo:tug`, run with Node's type stripping like `sprites:contact`.
   - Bundler: Vite 8, already installed through Vitest. Resolve it from Vitest's own location (`createRequire` on
     `vitest/package.json`), with `configFile: false`, `publicDir: false`, the `@` alias, `write: false`, one IIFE chunk and
     `process.env.NODE_ENV` set to production. CSS: the real `globals.css` through `@tailwindcss/postcss`.
   - `main.tsx` mounts `TugDemo`. It takes `office.png` and `tug.png` as `?inline` and `office.json` as `?raw`, and builds
     the atlas with `loadImage`, `validateSpriteManifest` and `withArtFallbacks`.
   - Fonts: at build time download the Latin files of Be Vietnam Pro and the `iconFontHref()` subset and inline them; set
     `--font-app-sans`. A failed download stops the build with a clear message. The finished file needs no network.
   - `html.mjs` escapes the script, replaces the unused `/seasons/` cursor URLs with `data:,`, adds the viewport meta and
     fails on any remote reference.
   - **Stop points, ask instead of working around:** Vite cannot be resolved this way (then `vite` would be a new dev
     dependency), or the fonts cannot be downloaded in the session.
9. **Evidence.** Screenshots at 390 px and desktop of choose, a warning, braced, result and the numbers table, plus a GIF
   of one match. Record the file size and the offline and sandbox runs in `impl-log.md`. The orchestrator delivers the HTML
   to Ming; it is not committed.

Rules: R1 (ui and lib only; `scripts/` is outside the layers), R3 (nothing secret in the file), R4, R5, D36.

## Specialist input used
- UX: adopted shell, order of the match view, figure poses, copy, focus and the 1 s guard. Banner moved from the body to the
  footer so it never scrolls away.
- UX "ignore countdown presses in tap mode": covered by the frontend rule (only the held state counts at Go).
- Frontend: adopted runner, input, injected `newId`, hold preference, demo server and test list.
- Frontend preview step and rAF loop: rejected. They save at most one 50 ms tick and add a second match state.
- Open questions, settled:

| Question | Answer |
|---|---|
| UX 1: late-confirmed start | Play it from 3-2-1 if at least 28 s remain until `resultUntil` (18 s match, 10 s to send); else say the match is lost |
| UX 2: 400, 401, 403 on the result | Stop on 400 and `member_deactivated` (D261 (1)); keep retrying the other auth errors until the deadline |
| UX 3: unpaid practice | Demo page only |
| UX 4: new icons | Yes, three |
| FE 1: Ming's local server | Not needed: the single HTML file |
| FE 2: announce warnings | Yes, the word once at its start |
| FE 3: "the fee is lost" after leaving | Yes: GAM-20 *Leaving* gives no refund, and the money is the same |

## Assumptions
- Vite's defaults compile the JSX without a React plugin. If not, set its JSX option; add no plugin.
- `crypto.randomUUID` is passed in by SIM-295, not used as a default inside `useTug`.
- Between the two slices the sheet is merged but mounted only on the dev page.
- `tug-art` stays: it reviews the art, not the play.
- SIM-286 to SIM-288 may also add icons: expect at most a trivial rebase of `icons.ts`.
- Follow-up, not here: name `pnpm demo:tug` in the CLAUDE.md command list.

## Blocking questions
None.

## Split proposal
The whole ticket is roughly 1,600 changed lines of code plus tests, too much for one good review. Even slice 1 is above the
~400-line guide (about 900 lines of product code, 400 of demo and build script, plus tests); cutting it further would leave
Ming nothing real to play.

- **Slice 1, this plan:** the sheet, the match, Hold to play, the demo page and the single file.
- **Slice 2, new ticket (next free ID, depends on SIM-294; SIM-295 then depends on it):** AC 3b and 4.
  - `src/ui/tug/play-api.ts` over `apiFetch`, with shape checks as in `src/ui/xidach/table-api.ts`.
  - Lost start: repeat the same body and `requestId` after 1, 2 and 4 s, then "Try again" with the same id. A 429 after a
    lost try is still unknown. Late start as settled above.
  - Result: body built once, 10 s per try, waits of 1, 2, 4, 8, then 10 s (longer if `Retry-After` says so), at once on
    `online` or when visible again, until `resultUntil` on the server clock. Stop on 400, 404, 409 `play_closed`, 422 and
    `member_deactivated`. The sender goes on with the sheet closed or the page left; the server checks org and owner, so
    after a change of org or account it gets a 404 and stops.
  - Leave question for countdown, match and an unconfirmed start; the match goes on meanwhile; `beforeunload` also while
    sending. A small optional `LotteryDialog` prop reopens it after the browser's forced close. **Shared** with xì dách.
  - `busyUntil` countdown, the sheet's own refusal words and the Reload button on `tug_rules_changed`.

If Ming changes numbers after trying the demo, that is a change to SIM-289 code and its golden cases, best done before slice 2.
