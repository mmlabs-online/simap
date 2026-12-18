# SIM-225: Redesign the My Portal Profile tab to match Ming's mockup

| Field | Value |
|---|---|
| State | MERGED |
| Priority | P2 |
| Size | L |
| Areas | ui, ux, architecture |
| Gate | none |
| Depends on | — |
| Needs Ming | — |
| Attempts | 3 |
| Created | 2026-12-17 |
| Claimed by | — |
| PR | https://github.com/mmlabs-online/simap/pull/503 |

## Goal
Make the Profile tab of My Portal (`/portal`, tab Profile) easy to edit: the character preview stays in view
while the member picks options, nothing is clipped or covered, and the shell chrome around it is clearer. Ming
asked for one ticket (2026-12-17), not a split, although the work is size L.

## Scope reference
- Spec POR-04 (name, email), POR-05 (photo), POR-06 (pixel character, Pet section), PTS-09 (wardrobe shop),
  VIS-08 *Picker and shop*, SHL-05 (Configurations nav, D147), PSH (push card).
- Decisions: D70, D71, D136, D147, D160, D179, D208.
- Source: Ming's mockup and brief, 2026-12-17 (conversation; image not in the repo).

## Scope
**P0 — bugs**
- Save bar: the Save label is never clipped; the Help FAB never covers the bar (more right padding plus the FAB
  lifted above it, or hidden while the bar shows).
- Disabled buttons: a real disabled style (background `#eceef1`, border `--color-border`, text `#9aa3b0`,
  `cursor: not-allowed`) instead of `opacity: .5`, in the shared `Button` (all routes; it is a fix).
- Header avatar initials come from the same source as the profile card (display name), not the email local part.
- Card radios (Hair style, Top/outfit, Headwear, Face, Pet) expose the human label as accessible name; `value`
  stays the id.
- Configurations nav: verify in a browser that only one variant is exposed at each width; the three variants are
  intentional (D147, `NavGroup.tsx`), so remove nothing unless one is visible or announced by mistake.

**P1 — layout**
- Sticky live preview: character preview plus pose controls stick at the top of the character card (offset by
  the header height).
- Pose picker: two segmented controls, Pose (Standing / Walking / Sitting / Typing) and Facing (Front / Side /
  Back), same state as the current 3 x 4 grid.
- Columns: left column (Personal information, Workspace membership, push notice) capped at about 420 px; the
  character card takes the rest and lays its option groups in a 2-column grid.
- Pet and priced items: price and lock state inside each card (dashed border, dimmed art, a lock + price pill);
  no separate price row or detached Unlock button; choosing a locked item opens the existing
  `WardrobeUnlockDialog` (same unlock API). Spec PTS-09 / VIS-08 say "price and an Unlock action": this keeps the
  action, moved into the card; record it as a decision.
- Push notifications: when the server does not support push, one inline warning (icon + one sentence) instead of
  the full card.
- Email field: read-only look (background `#f1f3ee`, `cursor: default`, lock icon kept).
- Header: the org switcher becomes a labelled chip ("ORGANIZATION" / org name); Sign out and Refresh permissions
  move from the top bar into an avatar dropdown menu (the profile link stays in that menu).
- Sidebar: headings Workspace (Dashboard, Home, Search, Rooms, Members), Me (My Portal, Missions), Admin (Devices,
  Approvals, Audit log, Configurations); entries still hidden by tier, a heading with no visible entry is hidden.

**P2 — consistency**
- One accent for selection: `--color-workspace-primary` for rings, borders and selected tabs; filled buttons with
  white text keep `--color-workspace-action` (primary is only 3.4:1 with white). Green only for saved/success.
- Colour swatches carry a `title` and `aria-label` with the option's name (the Admin-set option name; no names
  invented from hex codes).
- Section headers: one component (icon + title + one-line description) on every Profile card, Push included.
- One locale for UI copy on the touched screens: en-US ("Hair color").
- Cookie count in at most two places (header pill and Cookies tab): drop the inline "You have N cookies" line in
  the picker.

**Kept decisions**
- Manual save: the photo upload stops saving on its own and joins the same dirty state, Save changes and Cancel
  flow as the name and the character.
- The currency stays "Cookies".

## Out of scope
- API contracts, the avatar / look data model, migrations, seed data (renaming default colour options such as
  "Pants 1" is a follow-up for the seed or the Admin).
- Visual changes to other routes beyond the shared Button disabled style, the Help FAB rule, header and sidebar.

## Acceptance criteria
- [ ] Save bar: at 360 px, 768 px and 1280 px the Save label is fully visible and the Help FAB does not overlap the
      bar; disabled buttons use the new style everywhere (component tests).
- [ ] Header avatar and profile card show the same initials, derived from the display name (test).
- [ ] Every look radio's accessible name is its human label (with lock/price or owned wording where it applies),
      never an id; swatches have `title` and `aria-label` with the option name (tests).
- [ ] The preview with Pose and Facing segmented controls stays visible while scrolling the options; choosing a
      pose and a facing shows the same frame as the old grid cell (tests for the mapping; manual scroll check).
- [ ] A locked item shows its price and lock inside its card; selecting it opens the unlock confirm dialog and,
      after a successful unlock, the item is selected in the draft; no separate Unlock button remains (tests).
- [ ] Photo upload no longer saves on its own: it marks the form dirty, Save changes uploads it, Cancel discards
      it (tests).
- [ ] Header has the org chip and an avatar menu holding Sign out and Refresh permissions; sidebar shows the three
      headings per tier; all targets ≥ 44 px, text contrast ≥ 4.5:1, real buttons/links/inputs, selection not by
      hue alone; columns stack and controls wrap on tablet and phone (tests + manual).

## Technical notes
- Files: `src/ui/portal/{ProfileTab,ProfileTabView,PersonalInfoCard,ProfilePhoto,ProfilePhotoSection,useOwnPhoto,
  MembershipCard,PixelLookPicker,LookStage,LookGrid,WardrobeUnlockDialog}.tsx`, `pixel-look-state.ts`,
  `wardrobe-shop-state.ts`, `profile-draft.ts`, `src/ui/push/PushCard.tsx`, `src/ui/{AppShellView,AppShell,
  NavGroup,NavLink,HelpFab,FormFooterBar,Button,SectionCard,Avatar}.tsx`, `src/lib/nav.ts`,
  `src/ui/copy/{portal,shell}.ts`, `src/styles/tokens.css`.
- Initials from display name in the header need the member's display name in the shell (one shared `/api/me`
  read, no new API).
- Risks: size L in one ticket (Ming's choice); shared Button/HelpFab/shell changes touch every route; deferred
  photo upload changes the POR-05 flow; PTS-09/VIS-08 wording needs a decision entry for the in-card unlock.

## Test plan
- Unit/component: Button disabled classes, initials source, radio accessible names, swatch labels, pose/facing
  mapping, in-card lock + dialog, photo dirty/save/cancel, nav headings per tier, avatar menu.
- Manual: `/portal` Profile at 360/768/1280 px, light and dark; scroll with sticky preview; unlock a pet; upload a
  photo then Cancel and then Save; keyboard and screen-reader pass on the pickers and the avatar menu.

## Notes / answers from Ming
- 2026-12-17 Ming: mockup + brief (P0/P1/P2, kept decisions, constraints); "gom thành 1 ticket".
- Defaults proposed by Claude, to confirm at PLAN: keep the three Configurations variants (D147); filled buttons
  stay on `workspace-action` for contrast; shared disabled style fixed in `Button`; swatch names from option data;
  in-card unlock as a new decision; en-US copy.
- 2026-12-17 Ming: "Run SIM-225 now" — run without a plan-approval stop; the proposed defaults above apply.

- 2026-12-17 Ming (UI review of screenshots): the option area under the sticky preview looks odd. Agreed fix: compact sticky preview (≤ ~240px: 4x figure + one compact Pose/Facing row; 1x figure and caption not sticky); colour groups (Skin, Hair color, Shirt, Pants) in 2 columns, card groups (Hair style, Top/outfit, Headwear, Face, Pet) each full width; card groups use an even grid (repeat(auto-fill, minmax(...))) instead of flex-wrap; scroll-margin so group headings are not hidden under the sticky preview; phone save bar status on one line. "sửa r cho tôi review UI".
- 2026-12-17 Ming (after attempt 2 screenshots): "Keep as shown" — the sticky preview height stays as in the attempt 2 screenshots (controls under the figure; sticky on phone).

## Handoff
- 2026-12-17 — claude — BACKLOG; created from Ming's Profile tab mockup brief.

### 2026-12-17 — claude — DONE
- Agent calls: 6, about 611k subagent tokens in total. Per-call in/out splits were not reported. Calls: frontend-developer×1 (78k), ux-architect×1 (33k), planner×1 (166k), implementer×1 (185k), reviewer×1 (107k), security-ai-generated-code-auditor×1 (42k). Each agent ran on the model in its own file; no override.
- Done: consult, plan (READY, no High path), implement attempt 1, review PASS, security review with no 🔴 or 🟡. Rebased onto origin/main, where tests passed again (10250). Opened PR https://github.com/mmlabs-online/simap/pull/503.
- In progress / next: Ming's manual pass and decisions (listed in the PR); the AvatarMenu onBlur should-fix is a follow-up.
- Gotchas: worked on the session branch `claude/vibrant-babbage-isu35h`, not `ticket/SIM-225`. The board row on `main` was not updated, because this session may push only its own branch. The `work/backlog.md` change on the branch was reverted to main's copy, so the PR leaves the board alone.

### 2026-12-17 — claude — DONE (attempt 3)
- Agent calls since the PR: 5, about 188k subagent tokens in total (implementer×3, 59k + 29k + 26k; reviewer×2, 47k + 27k sonnet).
- Done: Ming's UI review rework (attempt 2): compact sticky stage, colour groups in 2 columns, full-width card groups with equal cards, scroll margin, one-line phone save status, pose segments no longer overflow. Ming chose "Keep as shown" for the preview height. Attempt 2 review gave REWORK (error status truncated on phone); fixed in attempt 3, review PASS. The full pnpm test passes (10253).
- Next: Ming reviews and merges PR #503. The board row on main still says attempts 1; updating it to attempts 3 needs Ming's OK to push main.
- Gotchas: the reviewer saw one transient pnpm test failure (its log was not captured); the re-run and the orchestrator's run were green.
