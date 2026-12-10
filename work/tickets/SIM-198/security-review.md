# Security review — SIM-198

## SIM-198 security review: 0 blocking, 1 should-fix, 4 notes

I read the plan, the impl-log, the new and changed UI files, and the server paths the UI calls (skip route and `skipLoungeItem`, the add and upload routes, `planSkip` / `musicChargePlan`, `/api/points/me`, `/api/points/settings`, `writeMusicRefunds`). I could not run git, so this covers the files listed in the impl-log, not a full diff.

### Findings

**🟡 Should fix: a free skip of another member's item sends no price, so the server can charge a price the member never saw (OQ-200 / D183)**
- Where: `/home/user/wt-SIM-198/src/ui/music/LoungePanel.tsx:530-533` with `/home/user/wt-SIM-198/src/ui/music/lounge-actions.ts:115`.
- When the skip price is 0, `skipControl` shows "Skip (free)" on another member's item with no confirm. The click calls `p.onSkip(null)`, and `lounge-actions.ts:115` then sends `{}`.
- The server treats a missing `expectedPrice` as "accept the current price" (`/home/user/wt-SIM-198/src/lib/points/music-charge.ts:55`, `planSkip`).
- The risk: an Admin raises the skip price after the panel loaded. The member clicks "Skip (free)" and is charged the new price with no confirm and no `price_changed`. The UI showed a price (0), so it has to send that price.
- The same gap opens if `own` is computed wrong on the client (for example a stale `ownMemberId`). The client then sends `{}` while the server decides the item belongs to someone else and charges.
- Fix: while the cost is `on`, always send the shown price.
  - In the non-confirm branch, call `p.onSkip(ctl.priceShown ?? (p.cost.kind === "on" ? skipPrice(p.cost.prices) : null))`. Simpler: pass `expectedPriceOf(cost, skipPrice)`.
  - In `lounge-actions.ts:115`, drop the `!s.own &&` condition: send `{ expectedPrice }` whenever it is not null. The server ignores `expectedPrice` for one's own item (`planSkip` returns early on `own`), so this is safe for own skips.
  - Add a test: another's item at price 0 sends `{ expectedPrice: 0 }`.

**💭 Note: Add and Upload send no price while points are off**
- Where: `/home/user/wt-SIM-198/src/ui/music/LoungePanel.tsx:665` and `/home/user/wt-SIM-198/src/ui/music/useLoungeUpload.ts:57`.
- While the cost is `off`, `expectedPrice` is null. If an Admin turns points on before the member clicks, `musicChargePlan` (`music-charge.ts:23-29`) charges without a price shown.
- This follows the approved SIM-195 contract (the field is optional), and the window is small. Sending `expectedPrice: 0` while off would close it, because the server ignores the field while off and returns `price_changed` once points are on.
- Follow-up, not in this ticket's scope.

**💭 Note: the add request id is kept for one track only (D168)**
- Where: `/home/user/wt-SIM-198/src/ui/music/lounge-actions.ts:96`.
- `addRef` remembers one track. An unknown-outcome add of track A, then an add of track B, then a retry of A mints a new id for A. The server's `already_queued` check limits the double-charge risk while A is still queued.
- I accept this as designed (the plan says keeping or dropping ids is keyed per track).

**💭 Note: the confirm text can show a negative "left after" amount**
- Where: `/home/user/wt-SIM-198/src/ui/copy/music.ts:111-112` and `/home/user/wt-SIM-198/src/ui/music/LoungePanel.tsx:496`.
- If a cost reload while the confirm is open makes the balance short, the text shows a negative number. The button is correctly `aria-disabled` and the server returns `not_enough_points`.
- This is a display glitch only, not a security issue.

**💭 Note: member ids of whoever added each item are visible to the whole org**
- Where: `/home/user/wt-SIM-198/src/lib/music/lounge-view.ts` (own-item detection uses `addedBy.memberId`).
- Every org member already sees these member ids next to the adder's displayed name, so this is not a new leak. It never identifies the skipper.

### Checked with no findings
- **Secrets / R3:** no `process.env`, `NEXT_PUBLIC_`, keys or tokens in the new UI files. Tokens still go only through `apiFetch`.
- **R1:** no `@/server` imports under `src/ui/music`. `lounge-cost.ts` imports only `@/lib` types and ui.
- **XSS:** no `dangerouslySetInnerHTML` or `innerHTML`. Track titles render as React text (`LoungePanel.tsx:496`, the copy templates).
- **Skipper anonymity (D182 #5, OQ-202):**
  - The skip response is the state plus `skipped` only, with no actor (`/home/user/wt-SIM-198/src/server/music/lounge.ts:617-622`).
  - The refund row's actor is `'system'` and its reason is the title (`/home/user/wt-SIM-198/src/server/points/music-charge.ts:132-133`).
  - None of the skip copy functions take a name (`music.ts:108-117`). Other viewers see only the queue refresh, with no announcement.
- **Server enforcement:**
  - The skip route is wrapped in `withAuth`, checks uuids, validates the exact body, and charges only inside the transaction after `checkInLocked`.
  - Price and balance are re-read on the server (`readMusicPrices`, `readMemberBalance`, `lounge.ts:580-584`).
  - Add and upload pass `expectedPrice` and `requestId` to the services. The upload replay is scoped to `ctx.sub`.
  - Client `costCheck` is UX only; the server stays the authority.
- **Double charge:**
  - Add and upload keep the request id on an unknown outcome (`loungeOutcome`; cancel, network and 5xx count as unknown), so a retry replays.
  - The `apiFetch` re-send on 401/403 carries the same body.
  - Skip is deduped by the item id: the `music_skip` ledger `ref = itemId`, `led.inserted` stops a second refund, and a retry finds the head gone and gets `skipped: false`.
  - The client `busy` flag blocks double clicks.
- **Cross-org (R6 / D161):** `/api/points/me` and `/api/points/settings` read only `ctx.scope` (the token's org). The client makes one call to the current org; there is no summing across orgs.

## Resolution (orchestrator, 2026-12-10)
- 🟡 "free skip of another's item sends no price": fixed in rework attempts 2–3 (384ba363, 3240b461). Every skip now sends the shown price while points are on (`skipControl.send`, `lounge-actions.ts`), pinned by `lounge-cost.test.ts` and `lounge-actions.test.ts`; reviewer PASS (attempt 3).
- 💭 notes carried to the PR follow-ups.
