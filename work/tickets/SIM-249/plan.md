Status: READY

# Plan — SIM-249: Draw the wave pose for lobby characters

**Read first**
- No High path, no migration, no API change, **no new art**. About 140 changed lines (code, tests, demo), Size S.
- **Art limit (not new in this ticket).** Wave art exists only for the base body and base shirt. No outfit has it: none of the 6 bundled outfits (Casual, the two uniforms, the three áo dài) and no uploaded art (`public/sprites/office.json` has no `avatar.top.*.wave` or `.sitwave` key; `hasWave`, `character.ts:86-97`). A lobby member wearing one shows the badge only, as a seated member does today. PRE-11 AC 2 allows this. Drawing it is a follow-up (see `## Split proposal`), not part of this ticket.
- **Only lobby characters cannot wave because of the key.** Members with a seat who walked away, stand at a scene spot or sit at a xì dách chair already wave: their motion keeps `seatId`, and `waves` is seat-keyed (`depth.ts:346`). They need no change. The same change gives lobby characters the same cases (walked, scene spot, sit spot, chair).

## Scope summary
- `docs/spec-v1.md` PRE-16 *On the map*: "chat (PRE-08), status (PRE-10), emotes (PRE-11) and find a colleague (PRE-12, which names the lobby) work as in any room."
- PRE-11 AC 2: "`wave` also plays the 2-frame `wave` character animation (D135; original art, D45): a standing character turns to face the viewer and waves (SIM-090.2); a character seated facing the viewer waves from its chair with its own seated frames (SIM-090.3, D193). Characters seated facing away or sideways, walking characters and looks without wave art show the emote only. Reduced motion: the emote appears and disappears without animation and `wave` shows a static frame."

Corrections to the ticket (dated 2026-12-17):
- `wave.ts`, `WalkLayer.tsx` and `RoomMap.tsx` are still the right files. `depth.ts` is also needed: the wave is chosen there (`:334-357`).
- "Key the wave pose by member": only seatless characters need a member key. The map takes the key `followKey(m)` already gives (`move.ts:100`: seat id, or member id without a seat). Seated entries stay seat-keyed, so `idle.ts` and `placement.ts` do not change.
- Lobby characters are remote or own `Motion`s drawn by the walk layer, never by the idle or static layer.

## Acceptance criteria → verification
| # | Criterion | How the reviewer verifies it |
|---|---|---|
| 1 | A lobby character plays the wave pose when its member sends the wave emote | `depth.test.ts` lobby wave tests (remote and own); `RoomMap.test.tsx` lobby emote reaches `WalkLayer` `waves` under the member id; `/dev/roommap-lobby`, **Wave** |
| 1b | Reduced motion: the emote shows without the animation, as for seats (static frame 0, PRE-11) | `depth.test.ts` reduced lobby wave is frame 0 at 0, 300 and 4999 ms; demo with reduced motion emulated |
| 2 | Seated characters wave exactly as before | `placement.golden.test.ts` passes with no snapshot change; existing wave tests in `idle.test.ts`, `depth.test.ts`, `placement.test.ts` pass (only the `own` helper changes, `depth.test.ts:240-246`) |

## Ming verification after merge
Two browsers in a lobby: a member without an outfit sends wave; the other browser sees the character wave once (about 1.2 s) and the badge stay about 5 s.

## Files to create / modify
| File | Change | Required because | High path? |
|---|---|---|---|
| `src/lib/sprites/wave.ts` | Add `waveEmotes(seatEmotes, lobby)`: seat emotes by seat id plus each lobby member's `emote` by member id. Update the "by seat id" comments (`:50-53`) | Pure merge, testable | No |
| `src/lib/sprites/wave.test.ts` | Tests below | R5 | No |
| `src/lib/sprites/depth.ts` | `:346` remote key = `followKey(m)`. `:353` own key = `o.own.motion ? followKey(o.own.motion) : undefined`. Remove `own.seatId` from the type (`:211-219`); update comments (`:225`, `:334`) | Lobby motions have `seatId === null` | No |
| `src/lib/sprites/depth.test.ts` | `own` helper passes `motion: atSeat("s1", who)` instead of `seatId`; add lobby tests | R5 | No |
| `src/ui/roomlayout/WalkLayer.tsx` | Delete `seatId: cur.own.seatId ?? undefined` in the `own` argument (`:236`; `motion` is already passed). `:239` `petTargets` keeps `cur.own?.seatId`. Comment on prop `waves` (`:49`) | Follows the `depth.ts` type | No |
| `src/ui/roomlayout/RoomMap.tsx` | `:673-692`: `wavesFrom(waveEmotes(emotes, presenceView?.lobby), …)`, lobby added to the memo deps; `wavingKey` keeps only seat keys (`emotes?.[k]`), so a lobby wave never rebuilds the static draw list | Wiring | No |
| `src/ui/roomlayout/RoomMap.test.tsx` | Wrap `WalkLayer` in a `vi.fn` mock (same pattern as `FollowTags`, `:59-62`); add the lobby wave test next to the lobby render (`:870`) | R5 | No |
| `src/app/dev/roommap-lobby/LobbyDemo.tsx` | **Wave** button: a `{ seq, startedAt }` state; each press gives every member (and the pocket-door own member) a new wave. Keep the initial one on `ids[0]`. Move one standing member (`ids[2]`) onto the horizontal sofa (`positions`, `{ x: 7, y: 4, sit: true }`) if that spot faces `s`, to show the seated wave; update the comment (`:113-116`) | Demo and PR media | No |
| `work/tickets/SIM-249/screenshots/` | `lobby-wave.gif`, `lobby-wave-reduced.png` | CLAUDE.md UI rule | No |

## Data model / migration
None.

## API contract
None. `CheckinPage.tsx:752-761` already gives each lobby member its live `emote`, keyed by member.

## Tests to write
| Test (file › name) | Covers |
|---|---|
| `wave.test.ts` › `waveEmotes` returns seat entries unchanged and adds lobby members with an emote by member id; members without an emote are skipped; no seats and no lobby gives an empty result | AC1, AC2 |
| `depth.test.ts` › a lobby character at its spawn tile with a wave under its member id draws wave frames 0 and 1, then stand after 1.2 s (`atLobby`) | AC1 |
| `depth.test.ts` › a lobby character at a stand rest facing `e` waves facing the viewer; sitting `s` draws `sitwave`; sitting `n` draws none | AC1 |
| `depth.test.ts` › the own lobby character waves; while walking it does not; a walk that ends inside 1.2 s shows the rest of the wave | AC1 |
| `depth.test.ts` › reduced lobby wave is frame 0 at 0, 300 and 4999 ms | AC1b |
| `RoomMap.test.tsx` › a lobby member with a `wave` emote: `WalkLayer` gets `waves` keyed by the member id; with a `heart` emote, no entry | AC1 (wiring) |

## Approach
1. Add `waveEmotes` and its tests (R1: pure lib).
2. Change the two keys in `depth.ts`, drop the `WalkLayer` line, update the tests.
3. Wire `RoomMap.tsx`. One `wavesFrom` call over the merged record keeps the existing per-`seq` start latch for both.
4. Demo, then media with Playwright on `next dev`: GIF of one **Wave** press (about 2 s), still with `reducedMotion: "reduce"`.
5. Checks: `pnpm format:check`, `pnpm typecheck && pnpm check:layers`, `pnpm test`, `pnpm build`.

Behaviour that follows from existing code (no extra work; the reviewer should not expect changes):
| Case | Result |
|---|---|
| Walking (walk-in, walk-out, move) | No wave pose (`resting` is false); badge follows the tag |
| Walk starts during a wave | Wave pose stops; if the walk ends before 1.2 s, the rest of the wave plays |
| Direction | Standing turns to the viewer, then back to its old direction (also a tug-of-war player facing the machine). Sitting waves only when facing `s` |
| Waves in a row | New `seq` restarts at frame 0; the 2 s rate limit keeps 1.2 s waves apart. Another emote replaces the wave and stops it |
| Member leaves | Gone from `lobby`, so from `waves`; the walk-out does not wave |
| Room change | Emotes are per room; entries are rebuilt from the new room's read |
| Reduced motion | Still wave frame 0 until the emote expires (about 5 s). There is no separate idle-animation switch: idle is off under reduced motion or when the overlay cannot paint (then lobby characters are not drawn at all) |
| Follow tag badge | Unchanged |
| Pets | No wave art; a pet stays at its rest. A Butterfly follows the drawn head as it does today |
| Large lobby | No extra cost without a wave. With one: a map lookup per character per draw, art check only for wavers, repaint only on a frame change (`waveFrameKey`) |

## Specialist input used
None (Size S, Gate none: fast lane).

## Assumptions
Defaults Ming should see:
1. Members wearing any outfit show the badge only, in a lobby as at a seat.
2. Lobby members sitting sideways or facing away (both vertical sofas) show the badge only (PRE-11).
3. Under reduced motion the still wave frame stays for the whole emote, as for seats.

Other:
- Seat ids and member ids never collide (both UUIDs; `followKey` already relies on it).
- Hotspot: SIM-304.1 (`DONE`) may also edit `RoomMap.tsx`, `RoomMap.test.tsx` and `depth.ts`, in other ranges; expect a rebase if it merges first. Re-check line numbers then.

## Blocking questions
None.

## Split proposal
None for this ticket.

Follow-up to record (not built here): wave frames for outfits.
- Bundled: 6 outfits x (`wave` 2 + `sitwave` 2) = 24 frames plus the generator in `scripts/sprites/`, pinned-atlas tests and a sheet review (D138). Estimate M.
- Uploaded tops and outfits: optional wave frames in the wardrobe template and upload validation. A separate ticket, estimate M; needs Ming's go.
