# Consult — ux-architect (SIM-090.3)

**Findings**
- Draw order (style guide §5.3): `sit.s` is drawn before the desk, so the desk hides the legs; upper body and arms stay visible, so a raised arm is feasible. `sit.n` is drawn after the desk; back view, raised arm visible but no face. Sprites are ~24-28 px tall, so the arm is only a few pixels.
- The spec says `wave` is "front-facing" and "2 frames, front only" (PRE-11, README §5.2, D135). The ticket extends that to seated characters, so the amendment must say which seat views are covered.
- The 👋 badge sits above the name tag and always shows ~5 s; the sprite wave (~1.2 s) is only a reinforcement.
- Seated `type` is 2 frames, frame 0 = `sit`. A seated wave overrides the typing frame for 1.2 s, then hands back to `type` or idle; the typing phase offset should not be reset.
- Reduced motion (§5.3): static frames only; wave frame 0 (static raised arm) fits the spec text.

**Recommendations**
1. Front seats (`sit.s`): add the wave; same arm and style as the standing wave; hand clear of head/hair silhouette, one outline-dark pixel row; never behind the desk edge.
2. Back seats (`sit.n`): badge only for v1 (AC 2 allows it): high art cost, low payoff, hard to read at ~24 px. Revisit after Ming reviews the `sit.s` sheet. Spec: "front seats wave, others badge only".
3. Side seats (`e`/`w`): badge only.
4. Frames: 0 = arm raised; 1 = arm raised, shifted 1-2 px with the hand tilted; make the contrast large (small shifts vanish at low zoom).
5. Check the sheet at 1x, 2x and the minimum map zoom; the badge stays the primary cue, never removed or delayed.
6. One selector: wave active (`now - start < 1200 ms`) and pose `sit.s` and look has seated wave art → wave frame `floor((now - start)/300) % 2` (same timing/shared clock as SIM-090.2); else normal `type`/idle frame. Redraws must run for the 1.2 s even where the idle overlay is paused.
7. The seated wave body frame keeps the same head anchor as `sit` (no head jump); blink and hair layers unchanged.
8. Reduced motion: frame 0 for the emote's lifetime (~5 s), no alternation.
9. Looks without seated wave art (wardrobe tops, hand items): badge only (`hasWave` per pose).

**Risks**
- Desk/chair may clip the raised arm at some seats (`depth.ts`); arm above the desk top line; check each chair orientation and desk type.
- Atlas rebuild shifts every key; D138 review needs a sheet diff, not only the new frames.
- Arm may overlap a monitor or a neighbour in dense rows.
- Visible jump at the end (wave 1 → `type`): acceptable at 1.2 s; keep the head anchor stable.

**Open questions**
- Back-view and side-view seat waves later, or badge only for good? (Recommend badge only; plan decides.)
- End the wave early if the member stands up or is moved before 1.2 s? (Recommend yes: the pose decides.)
- Also change README §5.2 "front only" to "front, seated and standing"?
