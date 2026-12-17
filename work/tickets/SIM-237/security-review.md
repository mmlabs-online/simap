# SIM-237 security review — security-ai-generated-code-auditor

## Attempt 1

**Verdict: no blockers. I found no 🔴 or 🟡 security issues.** The change adds one integer column to paths that were already Admin-only and org-scoped, and it adds no new route handler. I only had Read, Grep and Glob, so I could not run `git diff` or the check commands. I reviewed the files named in the plan and impl-log and did not re-run the checks reported there.

### Findings

🟢 **Admin-only write and org scoping (R6) are correct.**
- `/home/user/simap/src/app/api/lottery/settings/route.ts:26-34` and `:37-55`: GET and PUT both go through `withAuth(..., { tier: "admin" })`, and the handlers are unchanged.
- `/home/user/simap/src/server/lottery/admin-settings.ts`: every query runs through `orgQuery(c, scope, ...)`.
  - The upsert at lines 96-117 takes `org_id` only from `$1`, which `orgQuery` fills from the scope. The new value is `$7` and `actorSub` is `$8::uuid`, and the parameter order matches the 6 values plus the actor.
  - The write runs inside `withTx` after `lockLottery`, and the current row is read `for update` (line 87).
- `/home/user/simap/src/server/lottery/state.ts:52-56`: the public read is a left join keyed on the scoped `$1` org.

🟢 **No 401/403 after a side effect (R7).** PUT returns 400 or 422 before any DB access, 409 `points_off` before the write (`admin-settings.ts:91-92`), and 200 after. `settleQuietly` catches its own errors. Nothing in the handler returns 401 or 403.

🟢 **Validation cannot be bypassed.** `/home/user/simap/src/lib/validate/lottery-settings.ts`:
- Lines 25-28 require exactly the six keys, so extra keys like `carried_jackpot` or `org_id` are rejected.
- Line 37 rejects strings, null and booleans with `typeof twoDigitPrize !== "number"`.
- Lines 16-17 and 49 apply `Number.isInteger` plus the range check. That rejects NaN, ±Infinity (for example `1e400`), fractions, -1, 10001 and huge values like `1e20`. `-0` passes but is stored as 0 and compares equal to 0, so it is harmless.
- The DB check constraint on 0..10000 (SIM-234 migration) is a second line of defence.
- The value is never interpolated into SQL; it is always passed as a bound parameter.

🟢 **The audit record is accurate.**
- `admin-settings.ts:93-95`: the diff covers every key in `LOTTERY_SETTINGS_COLUMNS`, so `twoDigitPrize` is included automatically.
- `old` comes from the locked row, or from the defaults (100) when no row exists. pg returns `integer` columns as JS numbers, so `!==` compares like with like.
- No change means no write and no audit row.
- The audit insert (lines 118-124) runs in the same transaction as the upsert, and the actor comes from the verified token (`ctx.sub`), not from the request body.

🟢 **The dev page is not served in production and contains no secrets.**
- `/home/user/simap/src/app/dev/gaming/page.tsx:5-9` renders only when `NODE_ENV === "development"` and otherwise calls `notFound()`. This is the same pattern as `src/app/dev/roommap-busy/page.tsx` and `roommap/page.tsx`.
- `/home/user/simap/src/app/dev/gaming/GamingDemo.tsx:8-13` holds only made-up display data: default settings, draw 12, jackpot 1234, room C302. There are no tokens, keys, real addresses, salts or drawn numbers.
- It imports only `@/lib` and `@/ui`, so the R1 layer rule holds.

🟢 **No draw secrets leak.**
- The Admin view (`admin-settings.ts:35-42`) still selects named columns only, never `number` or `salt`.
- In `state.ts` the only change is adding `ls.two_digit_prize` to the settings select (line 52). The `number`/`salt` select at lines 145-151 was already there and is limited to `status = 'settled'`.
- `two-digit.ts` is display-only arithmetic and is not used for payouts.

### Notes (💭, not blocking)
1. 💭 `/home/user/simap/src/app/api/lottery/settings/route.ts:36`: the doc comment still says "saves the five settings". Fix: change it to "six". The plan's stale-comment sweep (step 5) missed this file.
2. 💭 `/home/user/simap/src/ui/gaming/lottery-api.ts:72` and `:94`: the reader accepts a missing `twoDigitPrize` during rollout but returns the body unchanged, so `settings.twoDigitPrize` can be `undefined` while typed as `number`. This is not a security problem, but SIM-238 will read it. Fix: fill in the default the same way the kiosk fallback does, for example `settings: { ...s, twoDigitPrize: s.twoDigitPrize ?? LOTTERY_SETTINGS_DEFAULTS.twoDigitPrize }`.
3. 💭 `/home/user/simap/src/server/lottery/state.ts:259`: the default is hardcoded as `?? 100`. Fix: use `LOTTERY_SETTINGS_DEFAULTS.twoDigitPrize` so the public and Admin defaults cannot drift apart. The neighbouring fields have the same existing pattern.
4. 💭 The new dev page has no test proving the production 404, unlike `src/app/dev/roommap/page.test.tsx:21-33`. Fix: copy that test with `vi.stubEnv("NODE_ENV", "production")` and expect `notFound`.

### Follow-ups (out of scope)
- When SIM-238 starts reading `settings.twoDigitPrize`, check how it handles `undefined` (see note 2).

## Attempt 2

I found no security problems in the attempt 2 rework of SIM-237. I checked it by reading the code only; I did not run anything.

**Findings**

- 🟢 **No XSS through the copy text.** /home/user/simap/src/ui/copy/gaming.ts:51-52: `twoDigit.average(n, price)` builds an ordinary string from a template literal. /home/user/simap/src/ui/gaming/SiLoteriSection.tsx:149-153 puts that string inside a `<span>` as a normal text child, so React escapes it when rendering. SiLoteriSection.tsx has no `dangerouslySetInnerHTML`, no `innerHTML` and no `eval`. Its only `href`s are the existing `Link`s to fixed path constants at lines 91 and 277.
- 🟢 **The inputs are safe.** `n` comes from `expectedCookiesPerTicket(Number(...))`, so it is a formatted number. `price` is a `number`: either the saved setting `form.saved.settings.ticketPrice` or `Number(d.ticketPrice.trim())` from the admin's own form. Neither can carry HTML or script. If the field is invalid, the saved price is used instead.
- 🟢 **No data exposure.** The hint only shows the org's ticket price, which the admin is already editing on the same form. The rework makes no new API calls, adds no server imports (R1 holds; the impl-log reports `check:layers` clean), and contains no secrets or env reads.
- 🟢 **No new attack surface.** The test file and the two re-taken screenshots (work/tickets/SIM-237/screenshots/gaming-prize-{default,edited}.png) don't add anything that could be exploited. I did not open the PNGs; the impl-log says they show the gaming prize form.

There are no 🔴 or 🟡 findings, and the result from security-review.md (attempt 1) still stands.

**Follow-ups:** none on security. The non-security nit in the impl-log (an `aria-describedby` left pointing at nothing when the hint is hidden) is still open.

Files reviewed:
- /home/user/simap/src/ui/copy/gaming.ts
- /home/user/simap/src/ui/gaming/SiLoteriSection.tsx
- /home/user/simap/work/tickets/SIM-237/impl-log.md
