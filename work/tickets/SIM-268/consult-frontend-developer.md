# Consult: frontend-developer (condensed by the orchestrator, not verbatim)
- The points gate reads settings once per org, so it would be stale: `RankingPage` reads `eventRankingOn` from the public settings GET on every mount (absent = off), then mounts normal or event boards, each with its own loads. Unknown mode: heading and title-less skeleton. Error: Retry, never a default to the normal boards.
- Event boards return 409 `not_allowed` while off (R7) and the page re-reads the mode. Current boards stay served while on (old tabs, old image); hiding is UI only. No polling.
- PUT: strip the optional key before the exact-shape check; the client omits it when draft equals saved, so a stale form cannot revert another Admin's toggle.
- `points-api.ts`: a missing key reads as false. Add to `BOOLEAN_KEYS`, `BooleanKey`, `BOOLEAN_FIELDS`.
- Form: own "Event" group after the master switch; hint: replaces the boards, counts from 24 Dec 00:00 (UTC+7), needs cookies on.
- Leave `RANKING_BOARDS` as is; add `EVENT_RANKING_BOARDS = ["eventRichest","eventEarners"]`; widen `RankingDto.board`, validator and API method. `readRanking` needs explicit branches (its ternary falls through to spenders). `RankingView` gets an optional event variant, two-column grid, `weekStart` null, subtitle with the start date.
- Also: `app/dev/ranking` event view, `copy/{ranking,points,shortcuts}.ts`, `copy/no-literals.test.ts`, spec PTS-02/PTS-08, schema-check, fixtures.
- Risks: empty boards before the start (empty text names it); an open page keeps its mode until revisited.
- Open: shortcut hint "Richest and top of the week" during the event (default: unchanged); event titles same as the current ones (default: yes, subtitle marks the event).
