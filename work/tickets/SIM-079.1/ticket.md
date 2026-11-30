# SIM-079.1: Report a problem from inside the app

| Field | Value |
|---|---|
| State | MERGED |
| Priority | P2 |
| Size | M |
| Areas | ui, ux, api, security |
| Gate | none |
| Depends on | — |
| Needs Ming | M-101 (done) |
| Attempts | 1 |
| Created | 2026-11-30 |
| Claimed by | — |
| PR | https://github.com/mmlabs-online/simap/pull/181 |

## Goal
Let a signed-in member tell the team when something in simap is broken, from anywhere in the app, without simap
storing anything: the report goes to org-admin-api.

## Scope reference
- `docs/spec-v1.md` SYS-05 Report a problem, D89 as amended by D90.
- Contract: `docs/requests/org-admin-api-bug-reports.md` (org-admin-api ADM-028 text, ADM-030 images).
- R1 (UI imports only ui/lib), R3 (no secrets in the client bundle), D36 (copy files).
- Ming, 2026-11-30: report button for users; handled by org-admin-api; nothing stored in simap.

## Scope
- Header: a "Report a problem" icon button (`bug_report`, label from copy) in `AppShellView` next to the theme
  toggle, at every width. Not in the sidebar.
- Error screens (route error view, map load error, unexpected API error message): a "Report this problem" button that
  opens the form with the error code and request id prefilled.
- Report dialog (`EntityFormDialog` pattern): summary, details, type (broken / looks wrong / other), up to 5 images
  from the device (PNG / JPEG / WebP / GIF, ≤ 5 MB each, checked in the browser before upload; previews with remove),
  and "Include technical details" (on by default, expandable preview of exactly what is sent: page path, app version,
  browser, viewport, time, tier, error code and request id when known). Field limits follow the contract.
- Sending: the browser calls org-admin-api directly through simap's existing Identity client in `cookie` mode
  (credentials include + `X-MM-App`): `POST /api/v1/auth/bug-reports`, then one
  `POST /api/v1/auth/bug-reports/{id}/attachments` per image (raw body, `Content-Length`). No simap route, no DB write,
  no app key. Nothing about the report is logged by simap.
- Errors: 401 (session gone) asks the member to sign in again; 403 / 422 / 429 show plain-English messages (429: try
  later). If the report was created but an image failed, say which image failed and offer to retry only that image
  while the upload window is open. The form keeps text and images on any failure.
- Success: dialog closes, toast "Thanks — report sent" with the reference from `BugReportCreated`.
- Copy in `src/ui/copy/report.ts`. CSP/proxy changes only if the current `connect-src` does not already cover the
  Identity host (then the ticket becomes High: plan approval, never auto-merged).

## Out of scope
- The sign-in screens (SIM-079.2, on hold); in-app screenshot capture; report history or status in simap;
  notifications; any simap server route for reports.

## Acceptance criteria
- [ ] A signed-in member of every tier sees the "Report a problem" icon button in the app header (desktop and 390 px),
      not in the sidebar, and "Report this problem" on error screens with the error code prefilled.
- [ ] The form validates the fields within the contract's limits, shows the technical details before sending, and
      sends them only when the box is ticked; images over 5 MB, of another type or beyond 5 are refused in the form.
- [ ] Sending makes one `POST /api/v1/auth/bug-reports` with the session cookie and `X-MM-App`, then one attachment
      upload per image; simap writes nothing to its database and adds no server route.
- [ ] Success shows the returned reference; 401 / 403 / 422 / 429 and network errors show plain-English messages,
      keep the text and images, and a failed image can be retried on its own.
- [ ] No token, report text or personal data is logged or sent anywhere but org-admin-api.

## Technical notes
- Reuse `src/ui/auth/identityClient.ts` (`cookie` mode) and its base URL; check its 401 refresh/retry does not send a
  report twice.
- The body schema and `BugReportCreated` fields are not in simap yet: read org-admin-api `docs/consumers.md` if
  reachable, else state the assumption in plan.md for Ming to confirm in the approval round.
- No DOM test library (D2): pure validator, payload builder and send-flow tests with a fake fetch; a Playwright check at
  review with a mocked org-admin-api.

## Test plan
- Unit: validator (limits, required fields, Vietnamese diacritics kept, image type/size/count), payload with and
  without technical details, error mapping, partial image failure.
- Browser: open from the header (desktop, 390 px) and an error screen; send with two images against a mock; see the
  reference; failures keep the form.

## Notes / answers from Ming
- 2026-11-30 Ming: report button for users when the app has bugs; handled by an org-admin-api API; nothing stored in
  simap's DB. Defaults accepted with the proposal: every signed-in tier, no screenshot, no history in simap.
- 2026-11-30 Ming: "ghi spec và ticket trước, API đang develop" — spec SYS-05 and D89 written; planning waits for M-101.
- 2026-11-30 Ming: "không đưa report vào link ở sidebar" — the entry point moves to a header icon button.
- 2026-11-30 Ming: "duyệt hết" — direct browser call to org-admin-api (no simap route), images included (up to 5), sign-in screens on hold (D90). M-101 done.
- 2026-11-30 Ming (batch 2026-11-30-5): "duyệt, theo mặc định, cho merge SIM-079.1" — Plan approved (2026-11-30, batch 2026-11-30-5). Merge approved (2026-11-30, batch 2026-11-30-5). Questions 1–5 default: this ticket is slice 1 (text report); images → SIM-079.3, error-screen buttons + route error.tsx → SIM-079.4; contract assumptions A1–A5 in `src/lib/report/contract.ts`; no request id; success panel with the reference instead of a toast; error code follows the technical-details checkbox.

## Handoff

### 2026-11-30 — claude — DONE
- Agent calls: 8, tokens ~561k total (frontend-developer×1 49k, ux-architect×1 46k, planner×1 108k, implementer×2 121k+39k, reviewer×2 99k+63k, security-ai-generated-code-auditor×1 36k)
- Done: consult, plan (slice 1; batch 2026-11-30-5, plan + merge approved), attempt 1 REWORK (header wrapper hid Switch organization on phones; focus on Type), attempt 2 PASS; security review clean; PR #181.
- In progress / next: CI, then squash-merge under the merge rule; then SIM-079.3 / SIM-079.4 in a new batch.
- Gotchas: review harness with real fonts in the session scratchpad `rev79/`; `gh api` REST replaces the retired GitHub MCP.
