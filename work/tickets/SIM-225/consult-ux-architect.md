# Consult — ux-architect (SIM-225)

**Findings**
- Disabled colours fail contrast: #9aa3b0 on #eceef1 ≈ 2.2:1 (hand-computed). WCAG 1.4.3 exempts disabled controls, but the ticket constraint says text ≥ 4.5:1 everywhere — needs a decision. #eceef1 is light-only; dark theme (src/styles/tokens.css L141–163) would show a pale chip, so disabled needs tokens with dark values.
- Accent: --color-workspace-primary (#ed5b35) is non-text only (3.4:1 w/ white) — fine for rings/borders/selected tab underline (1.4.11 needs 3:1), verify vs card surface (#fff light, #1c1f27 dark). --color-border (#e1e4de) is decorative only; control boundaries must use --color-border-strong.
- --size-control-min = 44px (tokens.css L114).
- Did not read component code; header-height token and current breakpoints unverified.

**Recommendations**
1. Disabled style: tokens --color-disabled-bg / -border / -text. Light: bg #eceef1, border --color-border, text #5f6877 (≈4.8:1). Dark: e.g. bg #2a2e38, text #a9b2c0 (verify ≥4.5:1). Keep cursor:not-allowed, disabled/aria-disabled, no hover. If the mockup's light text must stay, record the 1.4.3 exemption as an explicit decision.
2. Layout (ProfileTabView): mobile-first single column <768px, character card first when stacked. ≥768px: grid-template-columns: minmax(0,420px) 1fr — at 768 that leaves ~300px for the character card, so keep its option grid 1-col there; 2-col from ~1024px or use a container query on the card (repeat(auto-fit,minmax(240px,1fr))), safer than a fixed 2.
3. Sticky preview: position:sticky; top:var(--header-height) (add token if absent). Opaque surface bg, bottom border/shadow, z-index below the header. Ensure no ancestor has overflow≠visible (silently breaks sticky). On phones cap stage height (~160–200px) or stick only the preview and let pose controls scroll; account for the mobile bottom bar.
4. Segmented controls: radio inputs + labels inside fieldset/legend; each segment min-height var(--size-control-min), min-width ~44px; flex-wrap (or grid repeat(auto-fit,minmax(5.5rem,1fr))) — at 360px four poses wrap 2×2. Selected: 2px workspace-primary border + check icon + font-weight 600 (not hue alone). Arrow-key nav comes from native radios.
5. In-card locked: dashed border, dimmed art (opacity on the image only, never on label/pill), pill with lock icon + price as text; pill solid bg with ≥4.5:1 text. Accessible name e.g. "Red uniform, locked, 100 cookies" via the radio's label/visually hidden text, no duplicate announcement. Selecting a locked card opens WardrobeUnlockDialog; return focus on close; draft unchanged on cancel. Locked never uses the selected ring; selected/owned keep the check mark.
6. Accent: selection rings, selected tabs, focus rings → workspace-primary; filled buttons → workspace-action with white text; green only in the saved status. Swatch ring 2px + inner check.
7. Header: org chip is a labelled control (caption ≥12px text-secondary above org name, native select/button inside, aria-labelledby); on phones visually hide the caption but keep it for SR. Avatar menu: button aria-haspopup="menu", aria-expanded; menuitems Profile, Refresh permissions, Sign out, each ≥44px; Esc/outside click closes, focus returns to button; max width fits 360px.
8. Sidebar: each group a ul labelled by its heading; hide groups with no visible entries. Icons-only rail: visually hide heading text (keep for SR) and show a 1px separator between groups. Mobile bottom bar: no headings (room for only 4–5 items); groups flatten in order.
9. Save bar vs Help FAB: prefer hiding the FAB while the bar is mounted; alternative: lift with bottom:calc(bar height + gap) from a shared CSS var. Bar padding-inline-end ≥ FAB width + gap (~72px), flex-wrap so Save never clips at 360px. Account for env(safe-area-inset-bottom) and sit above the mobile bottom nav.

**Risks**
- Shared Button/HelpFab/shell changes touch every route; snapshot/visual tests may shift.
- Sticky inside an overflow ancestor silently breaks; tall preview on short viewports (landscape phone) can hide options. Test at 360×640 and landscape.
- Deferred photo upload changes dirty state; Cancel must revoke object URLs.
- Dark theme needs the new disabled and locked-pill tokens too; a missing [data-theme=dark] block leaves light chips on dark.
- Accessible names for locked/owned items can become verbose/duplicated.

**Open questions**
- Disabled text: mockup light grey (≈2.2:1, relying on the exemption) or compliant #5f6877? Recommend #5f6877.
- Existing header-height token? Does it differ phone vs desktop?
- Hide the Help FAB while the bar shows, or lift it? Recommend hide.
- At 768px, option grid 1 or 2 columns given the 420px cap?
- Do the avatar menu / org chip need a keyboard test beyond component tests?
