# Consult — software-architect (SIM-248)

**SIM-248 consult (architecture): data contract and boundaries**

**Findings**
1. `src/server/presence/read.ts:42-63` already reads `m.pixel_look_v2` for every row. For seatless rows it already loads the look options once (`readLookOptions`), only when such a row exists. That `lookOpts` object is all `petOfStored(v2, opts)` needs (`src/lib/character-look/resolve.ts:150`). So adding the pet costs **no extra query and no SQL change**.
2. Layout (`src/server/layout/layout.ts:247-256`) resolves the pet only for occupied seats and leaves the key out when there is no pet (`...(pet ? { pet } : {})`). It applies **no unlock or visibility filter at read time**. Per `petOfStored`'s doc comment, "Hidden rows are drawn: they are worn". The rules "visible or already worn" and `item_locked` are checked only when the look is saved (spec VIS-08 *Equipping*, line 2751). So read.ts has no extra rule to apply. An unknown id, an id from another org, or an uploaded pet without `imageVersion` all resolve to null, so nothing is drawn.
3. Spec VIS-08 *Following* (line 2760) applies to "every character drawn on the check-in map (own and others')". Pets are display-only (D78), with no position sync and nothing stored. PRE-16 says a lobby works "as in any room". No rule anywhere hides pets in a lobby. The only reason they were left out was the deferral in SIM-229.3 Q4, recorded in the comment at `src/lib/presence/home.ts:25` ("Never a pet (Q4)").
4. On the client, the seat path checks the pet with `isPetDrawKey` (`src/lib/sprites/map-view.ts:138`, regex `^pet\.[a-z0-9][a-z0-9_-]{0,63}$`). That check is the counterpart of `parseCharacterLook` for pets.
5. The follow and rest logic is already keyed on `Who.pet`:
   - `restOwners` (`src/ui/roomlayout/RoomMap.tsx:315`) picks up any own or remote motion with `who.pet` and `rest.kind !== "seat"`, and `offSeatRests` allocates its rest tile (GAME-041.1).
   - Lobby characters get their `Who` from `lobbyMap`, which feeds `useWalks`, `useOwnSync.lobbyWho` and `useRemoteSync.lobby`.
   - So once `lobbyWho()` returns `pet`, rest and follow probably work through the existing allocator. A separate "rest tile near spawn" allocator is likely **not needed**. The plan should confirm this before building one.
6. **Gap:** `uploadedRefsOf(..., Object.values(seatViews).map(v => v.pet))` (`RoomMap.tsx:258`) loads pet sheets only for seat pets. A lobby member's **uploaded** pet (`pet.u-<id>-<v>`) would have no frames loaded. Bundled pets are in the atlas, so they would draw.

**Recommendations**
- R-1 (contract, AC "optional"): add `/** Seatless rows only, absent = no pet or older answer (SIM-248) */ pet?: string` to `RoomPresenceMember` in `src/lib/presence/types.ts`. In read.ts, compute `petOfStored(r.pixel_look_v2, lookOpts)` inside the same `r.seat_id === null && lookOpts` branch and spread it only when it is non-null. Seated rows stay byte-identical.
- R-2 (R6): don't add a new query. `orgQuery` and `readLookOptions(db, scope)` are already scoped to the org. Leave the "one options read, only when needed" gating as it is.
- R-3 (client validation): in `lobbyWho()`, set `...(isPetDrawKey(m.pet) ? { pet: m.pet } : {})`, as map-view.ts does. Drop a malformed value silently; never throw. Update the "Never a pet (Q4)" comment.
- R-4 (AC "follows"): add the lobby pets to the second argument of `uploadedRefsOf`, i.e. `...(lobby ?? []).map(m => m.who.pet)`. Otherwise an uploaded pet is missing in a lobby.
- R-5 (AC "seated unchanged"): add a unit test in read's DB test (`pnpm test:db`) that a seated row has no `pet` key and a seatless row with an equipped pet has `pet`. Add Vitest cases for `lobbyWho` with a valid, an absent and a malformed pet. Keep the golden snapshot unchanged.
- R-6: reuse `offSeatRests` and `restOwners` for the rest tile. Add a lobby-specific allocator only if the demo shows a lobby member at spawn with no motion (so not in `restOwners`).

**Risks**
- Polling cost: the presence read is polled more often than the layout read, but the pet adds pure CPU on already-fetched rows, so the risk is negligible.
- Dedupe: `lobbyKey` (`RoomMap.tsx:280`) serialises `who`, so a pet change re-keys the lobby. That is correct, but check that it doesn't restart walks needlessly. It only changes when the look changes.
- An idle lobby member who was never put into a motion may not be in `restOwners`, so no pet is drawn. Verify on `/dev/roommap-lobby`.
- The Butterfly (D221) must circle the owner's head rather than take a rest tile. The existing `isFlyingPet` paths should cover this. Include it in the demo screenshots.

**Open questions (with defaults)**
- Q1: Show a lobby pet whose item is hidden? Default: yes. Worn means drawn (resolve.ts comment, D208 "hidden never deleted").
- Q2: Show it when points are off or the pet is locked? Default: yes. Read applies no unlock check, same as layout. The save path is the gate.
- Q3: Does the dev demo `/dev/roommap-lobby` need pet fixtures? Default: yes. Give one lobby walker a bundled pet and one the Butterfly, for the PR screenshots.
