Status: READY

# Plan — SIM-289: Tug-of-war match rules and simulation (GAM-19)

## Scope summary
`docs/spec-v1.md` lines 4323-4341 (GAM-19):

> "After 3-2-1 a match lasts at most 15 s. Each tap pulls the rope towards the member; without taps it drifts to the machine; **holding** braces: no pull, but the rope hardly moves. Pulling the marker over the member's line wins at once, and over the machine's line loses at once. When the time ends, the side with the marker wins; exactly in the middle the machine wins."
> "Each shows what it is about to do, by its pose and by a word and icon." 1 Sleepy cat (50): "falls asleep now and then. Pull while it naps." 2 Buffalo (100): "lowers its head, then yanks hard. Brace in time or lose much rope." 3 Monkey (200): "pulls in an irregular rhythm. Pull in its pauses." 4 Elephant (300): "starts slowly and gets heavier until the end. Take the lead early." 5 Dragon (500): "naps, yanks and changes rhythm."
> "The cat is open to everyone; each next opponent opens by beating the one before it in the same week. The week is Monday to Sunday, UTC+7 (as PTS-08), taken from the start of the play; the ladder starts again each week."
> "At most 10 taps a second count; more are ignored. A test simulation shows that a steady 6 taps a second with the right reactions beats every opponent, that 4 taps a second beats the cat, and that fast tapping without ever bracing loses to the buffalo and the dragon."
> "The match is a pure lib function in fixed time steps with whole-number maths, used by the browser and the server: the same start value and input always give the same result."

Also: GAM-21 line 4381 "**Hold to play.** ... holding pulls at a steady 6 taps a second and letting go braces. Same opponents and rewards"; line 4375 "Key repeat is not a tap"; D256 / D257 (`work/decisions.md:263-264`): fee 50, rewards 50/100/200/300/500, "at most 15 s", Hold to play.

## Acceptance criteria → verification
| # | Criterion | How the reviewer verifies it |
|---|---|---|
| 1 | Same seed and input give the same positions and result; golden cases pinned | `match.test.ts` golden cases (literal `endTick`, `winner`, positions); replay twice and step-by-step equal |
| 2 | Ends on crossing a line, or after 15 s for the marker's side; middle = machine | `match.test.ts` both lines, time-up positive / negative / zero |
| 3 | Each opponent warns before it acts; holding braces against a yank | `schedule.test.ts` warnings over 1000 seeds; `match.test.ts` braced vs unbraced yank |
| 4 | Taps above 10 a second do not count | `match.test.ts` tap limit; `balance.test.ts` 20/s equals 10/s |
| 5 | Balance claims; result in the PR | `pnpm test src/lib/tug/balance.test.ts` prints the table; copied to `impl-log.md` and the PR body |
| 6 | Ladder rule is a tested pure function | `ladder.test.ts` |

## Ming verification after merge
None. Ming tries the feel in the SIM-294 PR (spec OQ-383).

## Files to create / modify
| File | Change | Required because | High path? |
|---|---|---|---|
| `src/lib/tug/rules.ts` | Constants, opponents, versioned rules table | Fee, rewards, tuning, version | No |
| `src/lib/tug/schedule.ts` | Seeded random, `tugSchedule`, `tugCue` | Opponents and warnings | No |
| `src/lib/tug/match.ts` | `createTugMatch`, `tugStep`, `tugReplay` | The match function | No |
| `src/lib/tug/ladder.ts` | `tugLadder` | Ladder rule | No |
| `src/lib/tug/bots.ts` | Simulated players, `playTugBot` | Repeatable simulation | No |
| `src/lib/tug/match.test.ts`, `schedule.test.ts`, `ladder.test.ts`, `balance.test.ts` | Tests | R5 | No |

## Data model / migration
None.

## API contract
None (no endpoint). The exported library API is under Approach §6.

## Tests to write
| Test (file › name) | Covers |
|---|---|
| `match.test.ts` › golden: one case per opponent, plus one hold-mode case | Pins `winner`, `endTick`, final `pos`, `positions` at ticks 0, 50, 100 (if reached); one case pins the whole array |
| `match.test.ts` › replay equals stepping tick by tick | Browser and server agree |
| `match.test.ts` › tap pulls 40; release after 4+ ticks pulls nothing | Tap versus hold (3 ticks = tap, 4 = hold) |
| `match.test.ts` › brace starts on the 4th tick and divides force by 10, rounded up | Brace |
| `match.test.ts` › braced yank loses 140, unbraced 1400 | Criterion 3 |
| `match.test.ts` › 11th tap inside 20 ticks ignored, counts again after the window | Criterion 4 |
| `match.test.ts` › member line, machine line, time-up positive, negative, exactly 0 | Criterion 2. Reach exact 0 with a hand-made input against the cat (pulls are 40, force 6, naps 0), found by a small search in the test or pinned from one |
| `match.test.ts` › events after the end are ignored | Client keeps pressing |
| `match.test.ts` › rejects non-integer, negative, >= 300, decreasing, more than 1000 entries, non-array; unknown version | Timeline validation |
| `match.test.ts` › accepts empty input and an unreleased last press | Null/empty |
| `match.test.ts` › hold mode: 6 pulls per 20 down ticks; fast toggling never exceeds 6/s; braced from tick 0 while up | Hold to play |
| `schedule.test.ts` › every event warns for the table's ticks (>= 12), acts do not overlap, force is unchanged during a warning | Criterion 3 |
| `schedule.test.ts` › per opponent: cat naps, buffalo yanks, monkey bursts, elephant forces 8/11/14/18, dragon starts yank, yank | Opponents |
| `schedule.test.ts` › same seed same schedule; seeds 0 and 2^32-1 work; values stay in table ranges | Determinism |
| `schedule.test.ts` › `tugCue` returns warn before act, warn wins over a running act (elephant) | SIM-294 API |
| `ladder.test.ts` › only cat open; each win opens the next; Sunday 23:59:59 and Monday 00:00 UTC+7; last week's win ignored; duplicate wins | Criterion 6 |
| `balance.test.ts` › claims and table (§7) | Criterion 5 |

## Approach

Pure code under `src/lib/tug/` (R1: imports only `@/lib/**`). No floats (integer division is always `(a / b) | 0`; `Math.imul` is allowed), no `Math.random`, `Math.sin` or clock reads. No UI copy here: cue kinds are identifiers, words go in `src/ui/copy/tug.ts` (SIM-294).

### 1. Units and time (`rules.ts`)
- `TUG_TICK_MS = 50`, `TUG_MATCH_TICKS = 300` (ticks 0..299, 15 s), `TUG_COUNTDOWN_MS = 3000` (before tick 0, not simulated).
- Rope `pos`: integer, 0 middle, positive towards the member. `TUG_LINE = 1000`: `pos >= 1000` member wins, `pos <= -1000` machine wins. `pos` may overshoot; the UI clamps it.
- `TUG_FEE = 50`. `TUG_OPPONENTS` in order: `cat` 1/50, `buffalo` 2/100, `monkey` 3/200, `elephant` 4/300, `dragon` 5/500 (`{ id, no, reward }`; `no` is the 1-5 value of spec line 189).
- Tap pull 40. Tap/hold threshold `braceAfter = 4` ticks (200 ms). `braceDiv = 10`. Tap limit 10 per window of 20 ticks. Hold rate 6 per 20 ticks. `TUG_MAX_EVENTS = 1000` input entries.
- `TUG_RULES_VERSION = 1`. All tuning numbers of §3 and the four above live in `RULES[1]`; the engine reads them from `RULES[version]`. Comment in the file: after release, a change of behaviour or numbers adds `RULES[2]` (and keeps the version 1 behaviour, by branching in code if needed); version 1's golden tests stay.

### 2. Input, tap counting, brace
- `TugInput = readonly number[]`: tick indexes, alternating press, release, press, ... (even index press, odd release). Non-decreasing, integers in `[0, 299]`, at most 1000. An odd length means the button is still down at the end. Press and release may share a tick. The browser never records key repeat.
- Valid input is applied in order at its tick. Entries after the match ended are ignored, not an error.
- Tap mode: a release at tick `r` of a press at `p` is a **tap** when `r - p < 4` and pulls on tick `r`. Otherwise it was a hold and pulls nothing. **Braced** at tick `t` when the button is down and `t - p >= 4`.
- Hold mode: each tick the button is down, `acc += 6`; when `acc >= 20`, `acc -= 20` and pull once. `acc` is never reset. **Braced** at `t` when the button is up and `t - lastRelease >= 4`; before the first press `lastRelease = -4`, so braced from tick 0. Press/release durations produce no taps.
- Limit, both modes: a pull at tick `t` counts only if fewer than 10 counted pulls have tick `> t - 20`. Ignored pulls are not remembered.

Tick order for tick `t`: (1) apply this tick's events, pulling for counted taps; (2) hold-mode accumulator; (3) if `pos >= 1000`, member wins and the tick ends; (4) `f` = force at `t`, `pos -= braced ? ((f + 9) / 10) | 0 : f`; (5) if `pos <= -1000`, machine wins. Append `pos` to `positions`. After tick 299 with no winner: `pos > 0` member, else machine. `endTick` = ticks played (1..300).

### 3. Opponents (`schedule.ts`, numbers in `rules.ts`)
An event is `{ kind: "nap"|"yank"|"burst"|"heavier", warnAt, actAt, endAt, force }`. Force at `t` is the `force` of the event with `actAt <= t < endAt`, else the opponent's base. `actAt = warnAt + warn`. During the warning the force is unchanged. Ranges are inclusive, in ticks.

| Opponent | Base | Warn | First `warnAt` | Gap (previous `endAt` to next `warnAt`) | Acts |
|---|---|---|---|---|---|
| cat | 6 | 14 | 24..40 | 30..50 | nap: 20..32, force 0 |
| buffalo | 5 | 16 | 16..28 | 32..48 | yank: 10, force 140 |
| monkey | 3 | 14 | 12..24 | 16..32 | burst: 10..14, force 80 |
| elephant | 4 | 14 | see note | see note | heavier: forces 8, 11, 14, 18 |
| dragon | 6 | 16 | 24..32 | 32..40 | yank: 10, force 150; nap: 20..30, force 0; burst: 10..14, force 70 |

- Elephant: four events with `actAt` = 80, 140, 200, 250, each plus a seeded offset -6..6; `endAt` = the next `actAt`, the last 300.
- Dragon: events 1 and 2 are always yanks; from event 3 the kind is drawn evenly from yank, nap, burst, and a nap never follows a nap (redraw as `yank` or `burst`).
- Generate events while `warnAt < 300`.
- Random: splitmix32 on a uint32 state starting at `seed`: `s = (s + 0x9e3779b9) >>> 0`, then the `fmix32` steps of `src/lib/pet-battle/attack-style.ts:12-16`; `range(lo, hi) = lo + (next % (hi - lo + 1))`. Keep it local to `schedule.ts`. Draw order per event: gap, kind (only when drawn), duration (only when a range).
- `tugCue(schedule, t)` returns `{ kind, stage: "warn"|"act", ticksLeft } | null`; an event in its warning takes precedence over a running act.

### 4. Why the numbers should meet the claims (hand-derived, not yet run)
- 10/s without brace (+20 per tick) against buffalo: net +15, so at most 660 at the first yank and never at the line before it. Each yank is net -1200, each gap plus warning at most +960, so it is lost by the third yank (tick <= 192 for the yank start).
- Against dragon: net +14, at most 672 at the first yank, -1300 per yank, +784 at most between, lost during the second yank.
- 6/s with an 8-tick reaction: each yank or burst cycle is net positive in the worst draw (buffalo about +50, monkey about +10, dragon about +6), and the worst first dip is far from -1000. Dragon has the thinnest margin.
- 6/s against elephant: about +640 by tick 80, still about +540 at the end.

### 5. Ladder (`ladder.ts`)
`tugLadder(wins: readonly { opponent: TugOpponentId; startedAt: Date }[], now: Date): Record<TugOpponentId, "locked"|"open"|"beaten">`. Keep wins whose `weekWindowUtc7(startedAt).weekStart` (`src/lib/points/week.ts:16`) equals that of `now`. A kept opponent is `beaten`; otherwise `open` if it is the cat or the one before it is `beaten`; else `locked`. `beaten` stays playable.

### 6. Exported API (SIM-293, SIM-294)
```ts
export type TugOpponentId = "cat" | "buffalo" | "monkey" | "elephant" | "dragon";
export type TugMode = "tap" | "hold";
export type TugSetup = { version: number; opponent: TugOpponentId; seed: number; mode: TugMode }; // seed: uint32
export type TugWinner = "member" | "machine";
export type TugMatch = TugSetup & {
  tick: number;            // next tick to play = ticks played
  pos: number;
  down: boolean;
  braced: boolean;         // as of the last played tick
  winner: TugWinner | null;
  schedule: readonly TugEvent[];
  // plus internal fields: pressedAt, releasedAt, holdAcc, counted pull ticks
};
export function createTugMatch(setup: TugSetup): TugMatch;             // throws RangeError on unknown version or bad seed
export function tugStep(match: TugMatch, events: readonly boolean[]): TugMatch; // true = press; returns a new object; no-op after a winner; a repeated press or release is ignored
export function tugReplay(args: TugSetup & { input: unknown }):
  | { ok: true; winner: TugWinner; endTick: number; pos: number; positions: number[] }
  | { ok: false; error: "unknown_rules" | "invalid_timeline" };
export function tugSchedule(version: number, opponent: TugOpponentId, seed: number): TugEvent[];
export function tugCue(schedule: readonly TugEvent[], tick: number): TugCue | null;
```
- `tugReplay` is built on `tugStep`, never a second copy of the rules.
- SIM-293: call `tugReplay` with the stored seed, opponent and rules version; map errors to 422 `invalid_timeline`; "sent too early" = now - `startedAt` < `TUG_COUNTDOWN_MS + endTick * TUG_TICK_MS` (tolerance is its choice).
- SIM-294: run a 50 ms fixed-step loop calling `tugStep`; stamp each physical press/release with the `match.tick` that consumes it, so the recorded list replays identically; draw the warning from `tugCue(match.schedule, match.tick)`.

### 7. Balance simulation (`bots.ts`, `balance.test.ts`)
`playTugBot(bot, setup)` steps a match, lets the bot choose the events of each tick, returns `{ winner, endTick, input }`. Bots see only the cue of events already warned.
- `isTapTick(t, r)`: `t > 0 && ((t * r / 20) | 0) > (((t - 1) * r / 20) | 0)`. A tap is press and release in the same tick.
- `tap(r)`: taps at rate `r`, never braces. Used with 4, 6, 10, 20.
- `react6`: taps at 6/s; for each `yank` or `burst` event it holds from `warnAt + 8` until `endAt + 8` (8 ticks = 400 ms reaction), with no taps while holding. It keeps tapping through naps and elephant steps.
- `hold` (mode hold): button down from tick 0, released over the same `[warnAt + 8, endAt + 8)` windows.
- `idle` (no input) and `braceAlways` (press at 0, never release).

Seeds 0..999 (fixed). Assertions, each over all 1000:
1. `react6` wins against all five.
2. `hold` wins against all five.
3. `tap(4)` wins against the cat.
4. `tap(10)` and `tap(20)` lose to buffalo and dragon, with identical results.
5. `idle` and `braceAlways` lose to all five.

The test prints one markdown table (bot x opponent, wins out of 1000) with `console.log`, including the combinations not asserted. Put it in `impl-log.md` and the PR body. Also round-trip: a bot's `input` given to `tugReplay` yields the same winner and `endTick`.

If an assertion fails, change only numbers in the §3 table (not the claims, bots, reaction time, tap pull, brace threshold, lines or duration), and record old and new values and why in `impl-log.md`. Do not reduce the seed count.

### 8. Steps
1. `rules.ts`, `schedule.ts`, `match.ts`, `ladder.ts`.
2. `bots.ts` and `balance.test.ts`; tune only as above.
3. Pin golden values from the settled rules (check at least one by hand for the first 20 ticks).
4. Run the Checks of `loop.config.md`. R2, R6, R7: not touched.

## Specialist input used
None (fast lane, no consult files).

## Assumptions
- A rules version has to be stored per play, but the TugPlay row (spec line 189) lists no such field. SIM-290 should add `rules_version` (small integer, not null) and store the seed as `bigint` (uint32 does not fit `integer`). The orchestrator should carry this into SIM-290; this ticket does not depend on it.
- The server needs the mode to replay, so SIM-293's result request carries `hold: boolean` beside the press/release list. Both modes pay the same, so trusting it gains nothing beyond OQ-381 / OQ-386.
- The seed is visible to the browser, so a script can know the schedule in advance; accepted by OQ-381.
- "Pulls in an irregular rhythm" is modelled as warned bursts of varying length and spacing with a weak pull between; bracing is the right reaction to a burst.
- Numbers are first values by calculation (OQ-383: "speeds are first set by simulation"); Ming tries them in SIM-294.
- The line count with tests may pass 400, mostly tests; it is one cycle.
- All files are new; no hotspots with open tickets.

## Blocking questions
None.

## Split proposal
None.
