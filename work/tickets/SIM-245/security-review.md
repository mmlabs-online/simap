# Security review: SIM-245

## Attempt 1

**Verdict: PASS. No blockers and nothing that should be fixed.** I read the files directly. I had no Bash in this run, so I ran no checks and did not look at `git diff`; R5 (green checks) still has to come from the main review.

### Findings
- 🟢 **Input validation.**
  - `lottery-settings.ts:26-28` requires exactly six keys; an old `intervalHours` key or any extra key gets 400.
  - A non-number interval gets 400 (lines 34 and 39). A non-integer, or a value outside 1–1440, gets 422 with field `drawInterval` (line 41, `interval.ts:7-8`).
  - The DB check (1–1440) blocks a bad value a second time.
  - The browser-side `joinParts` only helps the user; the server check is what enforces the rule.
- 🟢 **Auth tier and R7.**
  - GET and PUT both stay `tier: "admin"` (route.ts:33,54).
  - 400 and 422 are returned before any DB work.
  - The 409 `points_off` is decided inside the transaction, before the upsert.
- 🟢 **R6 and SQL.**
  - Every query in `admin-settings.ts` and `state.ts` goes through `orgQuery`.
  - `LOTTERY_SETTINGS_SELECT` is built only from fixed constants, and all values are bound parameters.
  - Nothing returns the drawn number, the salt or buyers.
  - The audit stores only the changed settings and the actor's sub.
- 🟢 **The dev page is not served in production.** `/dev/gaming` renders only when `NODE_ENV === "development"` and calls `notFound()` otherwise. The `?h=`/`?m=` values only reach the draft state.
- 🟢 **Safe rendering.**
  - No `dangerouslySetInnerHTML`, `innerHTML` or `eval` in the changed UI.
  - The hint and the wording are fixed copy or built from numbers.
  - `readLotteryRule` checks `Number.isInteger` before using the value.
- 🟢 **R1 and R3.** Layering is kept and there are no new env vars, secrets or logs.
- 💭 **No production-404 test for `/dev/gaming`.** `/dev/roommap` has one: `src/app/dev/roommap/page.test.tsx`.

### Follow-ups
1. Add a production-404 test for `/dev/gaming`. Also add one for `/dev/roommap-busy` and `/dev/shell` if they have none.
2. Rollout drift: the old image writes hours but leaves minutes unchanged. This concerns SIM-244 and SIM-247; mention it in the SIM-247 plan.
3. The public `intervalHours` can be stale for minute values the old hours list can't represent. SIM-247 removes it.
