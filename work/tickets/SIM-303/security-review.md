# Security review: SIM-303

**SIM-303 security review: no 🔴, no 🟡. Three notes.** Static read only; I ran no tests and did not review the test files.

**Findings**

- 🟢 `src/server/positions/positions.ts:246`, `:275-280`: the new `ownChair` await slightly widens an existing race. If a layout save and a newer write land during it, the clean-up loop re-checks that newer entry against this request's older grid. It can then clear or re-tag another member's position. Impact is a lost in-memory position in the same room. Optional fix, as a follow-up: in the loop, skip entries with `e.layoutVersion > g.version` (this does not cover stamp-only changes).
- 🟢 `positions.ts:204-217`: a sit on an occupied chair by a non-owner runs `activeInRoom` before the refusal, so response time can hint that the chair is occupied. Any member who can see the room already gets positions from the list endpoint, so nothing new leaks.
- 🟢 `chair-owner.ts:25`: a live round past its deadline still grants its chairs until it is settled. The plan accepts this.

**Checked, no issue**

- **R6, injection:** `chair-owner.ts:21-30` filters by `org_id` and `room_id`, joins hands on org, round and member, and is fully parameterized. `memberId` comes from the token's org and `sub`; room visibility and check-in are verified first.
- **Disclosure:** the query selects only the caller's chair and `opened_at`. Every ownership refusal has the same code-only 409 (`route.ts:41`). Another room's or org's round is never consulted.
- **Moving others:** only the chair's current owner can do it, and only to someone on that chair in the same org and room. The target goes to a reachable neighbouring tile or is cleared, and cannot re-sit without owning a chair, so it cannot be repeated at will. Opening needs a bank and is limited to 5 rounds without a bet per 10 min.
- **Races:** no await after the owner query. Late writes from older rounds are refused (`:264-270`). A query failure throws before any store.
- **R7:** the 409 precedes every position write; no late 401/403.
- **Field leaks:** `chair`/`openedAt` are absent from both responses (`:326`, `:397`). `SitSpot.chair` is only public layout geometry.
- **R3:** no secrets or logging added.
- **Cost:** one extra query, chairs only, with matching indexes. The existing limit (5/s, 60 per 10 s per member) runs before database work.

**Follow-ups:** the stale-grid guard above.
