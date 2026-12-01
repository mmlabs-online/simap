# SIM-079.3: Attach images to a problem report

| Field | Value |
|---|---|
| State | MERGED |
| Priority | P2 |
| Size | S |
| Areas | ui, ux, api |
| Gate | none |
| Depends on | SIM-079.1 |
| Needs Ming | — |
| Attempts | 0 |
| Created | 2026-11-30 |
| Claimed by | — |
| PR | https://github.com/mmlabs-online/simap/pull/195 |

## Goal
Let a member add up to 5 images (screenshots taken with their own tools) to a problem report, so the team sees what
went wrong.

## Scope reference
- `docs/spec-v1.md` SYS-05 (images), D90; contract `docs/requests/org-admin-api-bug-reports.md` (ADM-030).
- Split from SIM-079.1 (batch 2026-11-30-5, question 1); plan notes in `work/tickets/SIM-079.1/plan.md` (slice 2).

## Scope
- In the report dialog: "Add images" (hidden file input, `accept` PNG/JPEG/WebP/GIF, multiple), a list of rows with a
  thumbnail (`blob:` URL, revoked on remove/close), name, size and a remove button; at most 5, each ≤ 5 MB, no empty
  files; refused files listed inline with the reason.
- After the report is created, upload each image one at a time with
  `POST /api/v1/auth/bug-reports/{id}/attachments` (raw `File` body, `Content-Type` from the file, cookie mode,
  `X-MM-App`, no manual `Content-Length`), through the SIM-079.1 report client.
- Partial failure: the report id is kept; failed images are marked and "Retry failed images" re-uploads only those,
  never creating the report again; a closed upload window says the report was sent without those images; a 429 stops
  and offers retry.

## Out of scope
- In-app screenshot capture; the sign-in screens (SIM-079.2); error-screen buttons (SIM-079.4).

## Acceptance criteria
- [ ] Up to 5 PNG/JPEG/WebP/GIF images of at most 5 MB each can be added and removed; other files are refused with a
      reason.
- [ ] After a successful create, each image is uploaded once, in order, as a raw body with the session cookie and
      `X-MM-App`.
- [ ] If an image fails, the report is not created again; only the failed images are retried; a closed upload window
      or a 429 shows a clear message.
- [ ] Object URLs are revoked and nothing about the report or images is logged.

## Test plan
- Unit: image validation (type, size, count, empty), upload sequence and retry-only-failed with a fake fetch.
- Browser (Playwright, mocked org-admin-api): two images, one failing then retried; 390 px dialog still scrolls.

## Notes / answers from Ming
- 2026-11-30 Ming: images included (D90); split into this ticket in batch 2026-11-30-5.

## Handoff

### 2026-12-01 — claude — DONE
- Agent calls: 3, tokens ~157k total (planner×1 sonnet 38k (fast lane, no consult), implementer×1 default 63k, reviewer×1 default 56k; in/out split not reported)
- Done: image attachments on the in-app problem report: picker with checks (count, type, size), sequential upload to the org-admin-api attachment path after create, partial phase that keeps the report id and retries only failed images (never re-creates), 429 / closed-window handling, object URLs revoked. PASS on attempt 1. Out-of-plan `image-list.ts` (pure helper, no DOM in Vitest).
- In progress / next: Ming checks with the real org-admin-api (upload window and closed status, A2) and in a browser, then merges the PR.
- Gotchas: no browser here; click interactions untested; mixed failures still offer retry for a closed-window image.
