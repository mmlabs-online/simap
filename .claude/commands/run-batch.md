---
description: Run several tickets in one go — plan all, one approval round with Ming, then build each and open its PR (optionally merge Low/approved-Medium PRs and continue).
argument-hint: "[ID ...] [--next N] [--max N] [--auto-merge] [--plan-only] [--one] [--resume [batch id]] [--close <batch id>]"
---

<!-- spaceM project-kit. Builds on /run: every per-ticket step (claim, consult, plan, gate, implement, review,
     rework, PR, Handoff, board on main) is exactly the /run step named here; this file only adds batching,
     the single approval round and the merge rule. Settings: `.claude/loop.config.md` → Batch, Cost controls. -->

You are the **batch orchestrator** for: `$ARGUMENTS`. Read `.claude/loop.config.md` and `.claude/commands/run.md` first;
follow `run.md` for every per-ticket step and its guardrails. Reports to Ming are in Vietnamese.

## Arguments
- `ID ...` — the tickets to run, in any order. Or `--next N` — the first N runnable tickets in pick order (`run.md` step 0.2)
  (a row that depends only on tickets earlier in this batch counts as runnable when `--auto-merge` is set).
- `--max N` — at most N tickets (default: **Batch size** in `loop.config.md`, else 5). Extra IDs are listed as "next batch".
- `--auto-merge` — after each PR, merge it when the **merge rule** below allows, then continue with the next ticket.
- `--plan-only` — stop after the approval round (phase 1).
- `--resume [batch id]` — continue an open batch in `work/batches/` (after Ming answered, merged a PR, or a stop). Without
  an ID: the only open batch; when several are open, list them (ID, phase, tickets, last update) and stop.
- `--close <batch id>` — give up an open batch: clear its claims, set the phase `DONE` with a `closed by Ming` log line, free
  its tickets and checkout. Open PRs and ticket branches stay. Only when Ming asks for it.
- `--one` — in phase BUILD, finish **one** ticket (through its PR, and its merge with `--auto-merge`), record it in the
  batch file and stop cleanly. Keeps this session's context small: Ming runs `/clear` (or opens a new session), then
  `/run-batch --resume <batch id> --one` for the next ticket.

## Batch file
Shared state for the batch (CLAUDE.md §9): `work/batches/<YYYY-MM-DD>-<n>.md` from `work/templates/batch.md`,
written on `main` through the board (`run.md` → Board rule): edit it under `$BOARD/work/batches/`, then
`board.sh commit -m "chore: batch — <id> <event>"`. Sync before each edit: Ming or the hub may have ticked a box meanwhile.
A batch is **open** until its phase is `DONE`. An open batch **reserves** every ticket in its `## Tickets` table, also while it
waits for Ming; a ticket that leaves the batch moves to `## Left out of this batch`, which frees it.

## Parallel batches
**Parallel batches** in `loop.config.md` (default `1`) is how many batches may be open in this project. One session runs one
batch, its tickets one after another; two batches are two sessions. `board.sh` enforces the limit and the reservations.
- **`1`:** the batch works in the project folder.
- **`2` or more:** the batch works in its own checkout, also when it is the only one open.
  - New batch: `bash .claude/scripts/board.sh worktree --new` prints `<batch id> <path>`; use that batch id.
  - Resume: `bash .claude/scripts/board.sh worktree <batch id>` prints the same, and re-creates the checkout if this device
    does not have it.
  - Move the session there with the `EnterWorktree` tool (`path: <path>`); without that tool, `cd <path>` and use absolute
    paths under it. Then follow `run.md` → Checkout. Run **Prepare** there: a new checkout has no installed dependencies.
  - A check that needs an untracked file (`.env*`…) which only the project folder has: do not copy or read it. Stop
    (`WAITING-MING`) and tell Ming what is missing.
  - When the batch is `DONE` or closed: leave the checkout (`ExitWorktree`, `action: keep`), then
    `bash .claude/scripts/board.sh remove <batch id>`. If it refuses, report what is uncommitted; never force. Keep the
    checkout while the batch waits.

## 0. Select
1. Get the batch id and checkout (**Parallel batches**; with limit `1` the id is today's date and the next free number), then
   refresh the board as `run.md` step 0.1. High PR cap reached (`run.md` step 0.2): stop here.
2. Resolve the ticket list. Drop and list (with the reason) tickets that are `DONE`, `MERGED`, `ESCALATED`, claimed by
   someone else (claim < 12 h), are in another open batch, wait on an unticked `Needs Ming` item, or depend on a ticket that is neither `MERGED`
   nor in this batch. Without `--auto-merge`, a ticket that depends on another ticket of this batch is moved to
   "next batch" (it cannot start before that PR is merged).
3. Order: S1 bugs first, then dependencies before dependents, then pick order. Apply `--max`.
4. Create the batch file (tickets, order, flags, phase `PLAN`) and commit it with
   `board.sh commit -m "chore: batch — <id> open" --reserve <id>`. Nothing is claimed before this succeeds.
   - Exit 5 (batch limit): list the open batches for Ming (resume or close one); remove the new checkout and stop.
   - Exit 6 (another batch took a ticket first): sync, drop those tickets, create the file again. No ticket left: remove the
     new checkout and stop.
   - Exit 4 (another device used the same id): remove the checkout and start step 0 again for a new id.

## 1. Phase PLAN (every ticket, one at a time, in order)
For each ticket: `run.md` steps 0.4–0.7 (clean tree, branch `ticket/<ID>`, prepare, claim), step 1 (consult, with
**Cost controls**) and step 2 up to the plan only: dispatch `planner`, read `plan.md`, commit `<ID>: plan`, push the
branch. Do not apply the plan-approval stop here — every plan is reviewed in the round below.
A plan for a ticket that depends on an earlier batch ticket must say which earlier plan it builds on (`## Assumptions`).
Predict each ticket's tier: `python3 -I .github/scripts/risk_tier.py --files <plan's file list>` (`high` if the plan
names a High path). Record status, tier and blocking questions in the batch file, and every file of the plan's
**Files to create / modify** in `## Planned files` (exact paths, comma-separated), so other batches can see them.

**Overlaps.** When every ticket is planned: sync, then `bash .claude/scripts/board.sh overlaps <id>`. It compares with the other
open batches on `main`.
- `FILE <ID> <path> <batch>:<ID>` — both change that file. Show it in the approval round and propose, as the default, to
  leave the later ticket out of this batch until the other PR is merged. Ming decides.
- `MIGRATION <ID> <batch>:<ID> wait` — both add a migration, and the other one goes first: move this ticket to "left out"
  (clear its claim); it is not offered for approval. `… first` — this ticket goes first; just mention it.

## 2. Approval round (one message to Ming)
Go to main, update the batch file (phase `APPROVAL`) and commit it. Then send **one** message in Vietnamese:
- the batch id, and a table: ID · title · predicted tier · plan link · blocking questions (numbered across the batch, each with a default);
- the overlaps with other open batches, and the tickets left out because of them;
- what Ming must answer: (a) the blocking questions; (b) plan approval — required for tickets whose Gate is
  `plan-approval`, and for the batch as a whole; (c) with `--auto-merge`: **"cho merge"** per **Medium** ticket.
  Low tickets merge without asking only if **Auto-merge Low** is `on` in `loop.config.md`; **High tickets are merged by
  an agent only under workspace D19** (Ming names the PR or says "all ready PRs"; ticket `DONE`, reviewer `PASS`,
  no open 🔴, CI green, not draft, no conflict; never Dependabot, never a merge that deploys to production).
- Accept answers in chat ("duyệt hết; merge T-031, T-032; câu 2 theo mặc định") or as ticks Ming commits in the batch file.
Record each answer in the ticket's *Notes / answers from Ming* with today's date: `Plan approved (YYYY-MM-DD, batch <id>)`
and, when given, `Merge approved (YYYY-MM-DD, batch <id>)`; mirror them in the batch file. Release the claims of
tickets left unanswered or BLOCKED and move them to "left out" (they leave the batch).
With `--plan-only`, or when Ming is not answering in this session: clear every claim, append Handoff entries, set the
batch phase `WAITING-APPROVAL`, append the run record
(`bash .claude/scripts/run-log.sh --root "$BOARD" --batch <id> --batch-phase WAITING-APPROVAL --needs-ming "approval round: <n> plans, <q> questions"`),
commit it with the batch file, report, and stop. `--resume <id>` continues from here.

## 3. Phase BUILD (approved tickets, one at a time, in order)
Before each ticket: the **High PR cap** (`run.md` step 0.2; at the cap → **Stop and wait**, `WAITING-MERGE`), and
`board.sh overlaps <id>` again, because another batch may have been planned since. A `MIGRATION … wait` line for this ticket:
skip it for now and build the next one; when only such tickets are left → **Stop and wait** (`WAITING-MERGE`, naming the other PR).
For each ticket: re-claim, re-plan only if its blocking answers changed the plan (`run.md` step 2), then `run.md`
steps 3–6b (implement, review with review agents, rework ≤ 2, latest main merged in, PR, Handoff, board on `main`).
After the PR is open:
- **Without `--auto-merge`:** continue with the next ticket.
- **With `--auto-merge`:** wait for CI on the PR (`gh pr checks <url> --watch`, at most 30 minutes), then apply the
  **merge rule**. If it allows: squash-merge exactly the commit you checked
  (`gh pr merge <url> --squash --match-head-commit <sha>`, or the GitHub MCP with `merge_method: squash`). No
  `--delete-branch`: it fails in a batch checkout. Go to main, then delete the ticket branch (`git push origin --delete
  ticket/<ID>`, `git branch -D ticket/<ID>`; "not found" is fine). Set `MERGED` on the board and in ticket.md on `main`, then
  run the **Checks** on the updated `main`. If the rule does not allow, or merging fails: go to **Stop and wait**.

A ticket that ends `ESCALATED` or `BLOCKED` → **Stop and wait** (later tickets may depend on it).
With `--one`: after the first ticket of this run is finished (PR open, merged if the rule allowed), record it in the batch
file (phase stays `BUILD`), clear the claim, write the Handoff, and stop with "next: `/clear`, then `/run-batch --resume <id> --one`".

### Merge rule (all must hold; otherwise do not merge)
1. The PR was opened by this batch, its ticket is `DONE` with `Verdict: PASS`, and no review-agent 🔴 is open.
2. The PR contains the latest code on `main`: after `git fetch origin main`,
   `git diff --quiet HEAD...origin/main -- . ':(exclude)work'` succeeds (commits that touch only `work/` do not count). Otherwise
   merge `origin/main` into the ticket branch (`run.md` step 6.1), run the **Checks**, push, wait for CI again and start this
   rule over; after 3 rounds → **Stop and wait**.
3. Every CI check is green on that same head commit, the PR is mergeable (no conflict) and has no "changes requested" review.
4. Tier now, from the real diff: `python3 -I .github/scripts/risk_tier.py --base origin/main` on the PR branch
   (and the `risk:` label, when the `risk-tier` workflow ran, must agree):
   - `low` → **Auto-merge Low** is `on` in `loop.config.md`;
   - `medium` → the ticket has `Merge approved (…, batch <this id>)` from Ming;
   - `high` → **never**.

### Stop and wait
Leave the open PR as is. Clear the claim, append the Handoff entry (why it stopped, the PR link), set the batch phase
`WAITING-MERGE` (or `WAITING-MING` for ESCALATED/BLOCKED), append the run record
(`bash .claude/scripts/run-log.sh --root "$BOARD" --batch <id> --batch-phase <that phase> --needs-ming "<what Ming must do>"`),
commit it with the batch file (board), and stop. The report names what Ming
must do ("merge PR …", "answer …") and says: then `/run-batch --resume <id>`. Never revert, never force-merge, never lower a tier.
If the Checks fail on `main` after a merge: stop the same way, report the failing check and the merged PR, and any PR another
batch merged since your last green run. Do not revert.

## 4. Final report
When every ticket is done (or after a stop), set the batch phase (`DONE` or the waiting phase) and report in Vietnamese
(on `DONE`, also append `bash .claude/scripts/run-log.sh --root "$BOARD" --batch <id> --batch-phase DONE` and commit it with the batch file, then remove the batch checkout if it has one):
per ticket — final state, PR, tier, merged by agent / waiting for Ming; agent calls and tokens per ticket (from the
Handoff entries) and the batch total by agent; PRs left for Ming in suggested merge order; tickets moved to the next batch; next command to run.

## Guardrails
- Everything in `run.md` → Guardrails and `loop.config.md` → Guardrails.
- Merge only under the merge rule; never approve a PR, never enable GitHub auto-merge, never merge a PR this batch did
  not open, never merge into anything but `main`. Never change another batch's file, claims, branches or checkout. Never push to `release/*` (a release stays Ming's step).
