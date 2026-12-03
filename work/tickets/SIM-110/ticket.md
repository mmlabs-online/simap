# SIM-110: Presence at desk-only and chair-only seats

| Field | Value |
|---|---|
| State | MERGED |
| Priority | P2 |
| Size | M |
| Areas | ui, ux |
| Gate | none |
| Depends on | SIM-109 |
| Needs Ming | — |
| Attempts | 1 |
| Created | 2026-12-02 |
| Claimed by | — |
| PR | https://github.com/mmlabs-online/simap/pull/249 |

## Goal
Checked-in members show correctly at seats with no chair or no desk.

## Scope reference
`docs/spec-v1.md` PRE-06, PRE-07 (D107 notes), LAY-07 phase 2; D107 (4), (5); D77 (open tag).

## Scope
- Avatar view, walk target and idle/monitor rules per mode; away cues; open tag anchor.

## Out of scope
- New art (standing frames reuse existing avatar frames).

## Acceptance criteria
- [ ] Desk-only: walk ends on the standing spot; present = standing with typing idle and monitor on; away = no character, grey name tag and an "away" icon or text.
- [ ] Chair-only: present = seated on the chair, no typing idle, no monitor glow; away = empty chair and grey name tag.
- [ ] The open tag (PRE-06) shows on the desk, or on the chair for chair-only seats.
- [ ] Reduced motion and the no-door fade fallback work on every mode.
- [ ] Standard seats behave exactly as before.

## Technical notes
- Files: `src/lib/sprites/{avatar,placement,walk-path,walk}.ts`, `src/ui/roomlayout/**`, presence view components.
- Risks / open questions: none open (OQ-79 to OQ-88 answered, D107).

## Test plan
- Unit: avatar view and walk target per mode.
- Manual: check a Standard room is unchanged.

## Notes / answers from Ming
- 2026-12-03 Ming: "duyệt hết; cho merge 110, 112; các câu theo mặc định" — Plan approved (2026-12-03, batch 2026-12-03-3). Merge approved (2026-12-03, batch 2026-12-03-3). Answers (defaults): Q1 "Away" text in full tag, crescent glyph in dot, desk-only only; Q2 idle/glow only with a monitor; Q3 open tag centred on the chair tile; Q4 standing spot not blocked (follow-up).
- 2026-12-02: Ming accepted every default of OQ-79 to OQ-88 ("đồng ý tất cả"), D107.

## Handoff
### 2026-12-03 — claude — DONE
- Agent calls: 5 (consult frontend-developer×1 ~47k, ux-architect×1 ~67k, planner×1 ~102k, implementer×1 ~67k, reviewer×1 ~46k)
- Done: desk-only away cue (Away text / crescent dot) via `SeatBox.standing`; per-mode presence tests; SIM-109's two skipped tests. Review PASS attempt 1. PR #249.
- In progress / next: SIM-111 slice 1 (High), then SIM-112; SIM-111.3 depends on this merge.
- Gotchas: tests run in node env (no jsdom), so click/memo tests are follow-ups.
