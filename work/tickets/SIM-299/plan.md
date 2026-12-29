Status: READY

# Plan — SIM-299: Take a picture in the Tết corner (PRE-17)

## Choices for Ming (gate: plan-approval)
No migration, no server change, no High path. Approving the plan accepts the defaults.

| # | Choice | Default | Alternative |
|---|---|---|---|
| G1 | What is behind the scene in the picture | A plain cream background inside a cream and red paper frame, the same in every room. Red floors make the red roof hard to see, and a scene at the room's edge would leave an empty strip | The room's own floor, so each office's picture looks different |
| G2 | Where the names go when "Show names" is on | In a strip under the picture, each name below its own person, on up to two lines. Names over the heads cover the scene and cut each other off, as they do on the map today | One line listing all names from left to right |
| G3 | The member switches to another tab or app during the 3-2-1 | The countdown stops and no picture is made. The map pauses in a hidden tab, so the picture could miss someone. This adds one line to the spec | The countdown goes on and the picture is waiting when they come back |
| G4 | Size: about 600 to 700 changed lines plus tests, over the 400-line guide | One PR, as for the two scenes before it | Two PRs, see *Split proposal* |

Ming sees real pictures of both scenes in the PR and can still ask for changes to the frame there.

### Settled from the spec, no answer needed
| Question | Answer | Basis (`docs/spec-v1.md`) |
|---|---|---|
| An Admin renamed the item, e.g. "Góc Tết" | The picture and the file name use the Admin's name | "the item's catalog name" (:2740); the name "which an Admin can rename (e.g. 'Góc Tết') and which prints on the picture" (:6319). The fixed names (:2702) are only for the texts on the map |
| Someone still walking to a place at the flash | Not in the picture | :2739 |
| A pet beside the bench, outside its edge | In the picture; the picture gets wider for it | "with their pets" (:2738), "the pet resting as beside any sit spot" (:2700) |
| Closing the preview | Discards the picture | :2744 |

## Scope summary
`docs/spec-v1.md`, PRE-17 *Taking the picture* (:2729-2750) and *Data and privacy* (:2752-2758), for both scenes (:2698-2702):
> "A **Take photo** button shows on the member's own screen only, while their character stands on a spot (not while walking to it). The map's Capture button is unchanged."
> "It starts a 3-2-1 countdown, then a short flash, then opens the preview. [...] Esc or a Cancel control stops the countdown, and so does losing the spot (moved, taken over, scene removed, check-out): no picture is made."
> "Reduced motion: no flash and no animated numbers; the countdown is plain text. Screen readers hear the countdown and 'Picture ready'."
> "The scene and every character standing on its spots at the flash, with their pets, all in still poses, in a polaroid-style frame with the item's catalog name and the date (UTC+7)."
> "**Names** are off each time the preview opens. A 'Show names' switch adds the display names of everyone in the picture (diacritics kept, long names shortened) and redraws it without a new countdown."
> "The PNG is scaled by a whole number with sharp pixels, its long edge between 800 and 1,600 px. [...] An open preview stays usable when the member leaves the scene or the scene is removed; Retake is then disabled."
> "Download saves `<scene name> <YYYY-MM-DD>.png` [...] Copy is hidden where the browser cannot copy images; when a copy fails, a message points to Download."
> "The picture is made in the browser and never sent to or stored on the server".

Also OQ-389, OQ-390, D262, D264.

## Acceptance criteria → verification
| # | Criterion | How the reviewer verifies it |
|---|---|---|
| 1 | Take photo only for a member on a spot; 3-2-1 and flash lead to the preview; losing the spot or Esc cancels | `flow.test.ts`, `cast.test.ts`; GIF from the dev demo |
| 2 | Scene, everyone on its spots, their pets, item name, date (UTC+7); nobody else | `cast.test.ts`, `useSceneCast.test.ts`, `text.test.ts`; screenshots of both scenes with a member behind the scene and one beside it |
| 3 | Names off each time; the switch adds them with no countdown | `flow.test.ts`, `text.test.ts`, `compose.test.ts`; screenshots |
| 4 | Sharp PNG, long edge 800 to 1,600 px; Copy hidden or pointing to Download | `frame.test.ts`, `clipboard.test.ts`; pixel size of a file saved from the demo |
| 5 | No request to the server | `no-request.test.ts`; Playwright request log from the click to the saved file |
| 6 | Reduced motion; keyboard; 390 px | `ScenePictureHost.test.tsx`; Playwright with reduced motion, by keyboard, at 390 px |

## Ming verification after merge
- A phone: Take photo, Download, press and hold on the preview, Copy. On an iPhone also from the home-screen app.
- A scene with uploaded item art, and members wearing uploaded items.

## Files to create / modify
| File | Change | Required because | High path? |
|---|---|---|---|
| `src/lib/scene-picture/cast.ts` (new) | Who is in the picture; the key of the own place | AC1, AC2 | No |
| `src/lib/scene-picture/frame.ts` (new) | Picture area, scale, boxes of the frame | AC2, AC4 | No |
| `src/lib/scene-picture/text.ts` (new) | Name lines, shortening, date, file name | AC2 to AC4 | No |
| `src/lib/scene-picture/flow.ts` (new) | States and cancel rules as a pure reducer | AC1, AC3 | No |
| `src/ui/roomlayout/useSceneCast.ts` (new) | Reads the map at the flash; reports the own place. **No "photo" anywhere in this file** (`no-photo-on-map.test.ts`) | AC1, AC2 | No |
| `src/ui/roomlayout/RoomMap.tsx` | Three small edits, see below | AC1, AC2 | No |
| `src/ui/scene-picture/compose.ts` (new) | Paints the art, then the frame and texts; makes the PNGs | AC2 to AC4 | No |
| `src/ui/scene-picture/clipboard.ts` (new) | Can this browser copy images; copy | AC4 | No |
| `src/ui/scene-picture/useScenePicture.ts` (new) | Timers, Esc, hidden tab, blobs and URLs | AC1, AC3 | No |
| `src/ui/scene-picture/ScenePictureButton.tsx` (new) | Take photo, then Cancel | AC1 | No |
| `src/ui/scene-picture/ScenePictureHost.tsx` (new) | Countdown, flash, announcements, preview dialog | AC1, AC3, AC6 | No |
| `src/ui/copy/scene-picture.ts` (new) | Texts (D36). No "Tết" in it: names come from the item | UI copy rule | No |
| `src/ui/dashboard/save-blob.ts` | URL released after 10 s instead of 1 s, as in `exportPng.ts:31` | AC4 on slow phones | No |
| `src/ui/checkin/CheckinPage.tsx` | Four small edits, see below | AC1 | No |
| `src/app/dev/tet-scene/PictureDemo.tsx` (new), `TetSceneDemo.tsx` | Early look and screenshots | Step 2 | No |
| `docs/spec-v1.md` (PRE-17 :2732-2742, changelog) | G1 to G3 as decided | Spec is the source of truth | No |
| `work/tickets/SIM-299/screenshots/*` (new) | Both scenes, names on and off, 390 px, a GIF | UI PR rule | No |

Test files are listed under *Tests to write*.

### Edits in the two shared files
Other sessions edit these files, so nothing else in them is touched. Line numbers are from today's `main`.

| File | Place | Edit |
|---|---|---|
| `RoomMap.tsx` | imports, after :106 | one import |
| | `PresenceMapProps`, after `move` (:211) | `sceneCast?: { current: SceneCastReader \| null }` and `onScenePlace?: (key: string \| null) => void` |
| | after `useArenaStage` (:655) | one `useSceneCast({...})` call |
| `CheckinPage.tsx` | imports; after `away` (:677-680) | `const picture = useScenePicture()` |
| | `presenceView`, after `positions: remote` (:739) | the two fields |
| | `mapActions`, after "Back to my seat" (:972) | `<ScenePictureButton …/>` |
| | the three returns, **before** `{petBattleHost}` (:893, :917, :1206) | `{pictureHost}` |

SIM-302.1 plans `RoomMap.tsx` :682-688, :865-890, :994-1005 and :1104-1117. SIM-295.1 will most likely add to the `tug` field and beside `xidachHost`. None of these places is used here.

## Data model / migration
None.

## API contract
None.

## Tests to write
The repo has no DOM test environment (node, static markup), so the logic lives in pure modules.

| Test (file › name) | Covers |
|---|---|
| `src/lib/scene-picture/cast.test.ts` › standing and sitting on a place: in; walking in, walking out, at a seat, on a sofa, on the floor beside: out; a member whose pet is still arriving: in; one person per place, left to right; own place key is null while walking and changes with room, scene and place | AC1, AC2 |
| `src/lib/scene-picture/frame.test.ts` › long edge 800 to 1,600 and whole scale for the bare scene, wide pets, tall custom art, names on and off; same scale with and without names; scene at row 0 keeps its headroom; scene centred when only one side has a pet | AC4 |
| `src/lib/scene-picture/text.test.ts` › one and two lines; ellipsis; one very long word; NFD input drawn as NFC; no letter split from its marks; date at 16:59 and 17:00 UTC; file name with `/ : ?`, only dots, empty, over 80 characters with the date kept | AC2 to AC4 |
| `src/lib/scene-picture/flow.test.ts` › 3-2-1 then flash; Cancel, Esc, hidden tab, another place, no place: idle and no picture; losing the place after the flash keeps the picture; names off on every open; Retake only on a place; failure then Try again | AC1, AC3 |
| `src/ui/roomlayout/useSceneCast.test.ts` › the reader's pure part: only the scene's ops, no floor, seat or other fixture; a pet behind the scene is masked by it; no scene frame or image gives null; Admin's name, else the library name | AC2 |
| `src/ui/scene-picture/compose.test.ts` (fake canvas) › art painted before the call returns; names on redraws from the same art; a null blob or a throwing `toBlob` gives "failed" | AC3 |
| `src/ui/scene-picture/clipboard.test.ts` › no `ClipboardItem`, no `clipboard.write`, `supports` false: hidden; rejected write: "failed" | AC4 |
| `src/ui/scene-picture/no-request.test.ts` › compose, save and copy with `fetch`, `XMLHttpRequest` and `sendBeacon` throwing; text scan: no file of the feature names them or imports `apiFetch` | AC5 |
| `src/ui/scene-picture/ScenePictureHost.test.tsx` › static markup of countdown, preview and failure; reduced motion has no flash or animation class; reason shown when Retake is disabled; status regions | AC6 |
| `src/ui/roomlayout/RoomMap.test.tsx` › same markup with and without the two new fields | No change to the map |

## Approach
1. **Pure modules first** (`cast`, `frame`, `text`) with their tests.
   - `sceneSpotOf` (`scene-spots.ts:43`) alone is **not** an at-rest check: it is also true for someone walking in. `cast` adds: no walk, or a walk in its `petTail` phase (`walkProgress`; the owner already stands and only the pet is arriving). Such a member is drawn at rest, so with the pet in place.
   - The own button uses the stricter "no walk", because the end of a walk is what redraws the map.
   - During a takeover two people can hold one place for a moment: one person per place, own character first.
2. **Early look, before any dialog, timer or button.** Build `useSceneCast`, the three `RoomMap.tsx` edits, `compose.ts` and `PictureDemo.tsx`. The demo composes real pictures through the same code for:
   - the Tết corner and the bench, each with three members, names off and on;
   - pets: small (cat, shiba), big (Dino, Magician) at the left, middle and right place, and the Butterfly;
   - headwear on some; names "Nguyễn Hoàng Phương Thảo", "Trần Đức Anh", "Lê Nguyễn Khánh Huyền"; also one member alone on the right place;
   - a scene in the top row of the room, one seated member behind it and one standing beside it.

   **Open the PNGs at full size and at 390 px wide and look at them.** Check: nothing cut off, faces clear, roof and yellow wall readable on the cream, people do not float, names under the right person and not touching, diacritics whole. Adjust the numbers in `frame.ts`, and look again. Record what was seen and changed in `impl-log.md`, then go on.
3. **Frame, first values** (1 unit = 1 art px, at scale 8). `frame.ts` holds them all:

   | Part | Value |
   |---|---|
   | Paper | `#fff6d8`, 1-unit edge `#b8262f`, 8 units around the picture |
   | Picture area | the scene's drawn box (96 × 128) plus 8 units left and right, 4 above and below; at least that, wider on **both** sides when a pet reaches further; 1-unit gold line `#d4b46a` |
   | Background | `#f1dfae`; if people seem to float, a floor strip in `#e3cc8f` is allowed |
   | Names strip | only when on: 14 units; bold, 4 units, `#243a6e`; columns 30 units wide, centred on each place; an empty place stays empty |
   | Caption strip | 32 units; item name bold, 7 units, `#8f1b26`, one line; date "29 Dec 2026", 4.5 units, `#243a6e` |

   Scale = `floor(1600 / long edge)`, measured with the names strip, so it is the same with names on and off. That gives 1,024 × 1,408 px for the bare scene, and 8 also for a bench with a small pet on each side. Colours come from the style guide (:88, :94).
4. **Reading the map** (`useSceneCast`). At the flash, `read()` returns the scene's ops, the painters of the people and their names, or null.
   - Scene: `buildDrawList` with `seats: []`, `floors: []`, only the scene fixture, `depth: true`, and the map's `items`, `specs` and `itemSize`. A missing custom image then falls back as on the map. Do not filter the live list.
   - People: `layerPainters` with only the cast, no idle, ambient, waves, arena or `pets`, `fly.still: true`, and the map's `offSeat`, `petGrid` and `hiddenPets`. Pass the scene's own `occluders`: a bench pet can rest on the tile **behind** the scene and must be hidden by it.
   - Take the scene's box from the drawn ops, not from `sceneOf`, which cuts the headroom at the room's top edge.
   - Names: `seatViews[seatId].name`, or the lobby list by member id. Item name: the row in `items`, else the library name (`map-items/library.ts:45`).
5. **Composing.** `compose.ts` paints the art **synchronously** at the flash: `paintRoom` on one canvas, `paintWalkers` on a second one (it clears its own), then both on a frozen art canvas. Frame and texts are drawn from that canvas, so Show names, a closed map or an Admin's save change nothing. Text is drawn at final size, never enlarged; the font family is read from the computed style and `document.fonts.load` is awaited when the button appears and again before drawing. Both PNGs, names off and on, are made before the buttons are enabled, because Safari needs `clipboard.write` directly in the click.
6. **Button.** Under the map beside "Back to my seat", which shows in the same situation. That keeps it off pets, name tags and the xì dách and arena buttons, works at 390 px and needs no edit in the overlay code of `RoomMap.tsx`. The same button becomes **Cancel** during the countdown and so keeps the focus; a held Enter key must not start and cancel (ignore `repeat`). When it disappears while focused, focus goes to the map frame, so the arrow keys walk.
7. **Countdown.** Three steps of 1 s, shown as a fixed layer in the upper third that lets the pointer through, then one white fade of about 200 ms. With `useReducedMotion`: plain digits, no animation, no flash. One `role="status"` region outside the dialog says 3, 2, 1. Esc, Cancel, `document.hidden`, a changed place key and unmount clear the timers.
8. **Dialog.** `LotteryDialog` unchanged, with `closeLabel="Close"`, `scrimCloses={false}` and `fallbackFocus` = the button, then the map frame. The host focuses Download in its own effect, which runs after the shell has opened.
   - Title "Your picture"; a real `<img>` (`max-w-full`, limited height, so press and hold works), with alt text naming the item, the date and, when on, the people; the "Show names" checkbox.
   - Footer: **Download**, **Copy**, **Retake**. When Retake is off, the reason shows: "Step back onto a spot to retake."
   - A status line inside the dialog: "Picture ready", "Picture copied.", "Could not copy the picture. Use Download."
   - Failure: "Could not make the picture." with **Try again**. It uses the frozen art if there is any, else reads the map again.
   - The state lives in the hook in `CheckinPage`, not in the dialog, because the page swaps to other views (a check-out) and the preview must stay.
   - Blob URLs are released on Retake, close and unmount.
9. **Finish**: demo of the full flow (own character placed with `ownRemote`), screenshots, GIF, spec lines, all Checks.

Rules: R1 (lib is pure; pages and ui import no server code), R3 and R6 not touched (no server, no org data read beyond what the map already shows), R5 (tests above).

## Specialist input used
**`consult-ux-architect.md`**
- Adopted: names in columns by place under the picture; plain cream background; frame, colours and sizes as first values; dialog content, texts, focus order, alt text; reduced motion; two status regions; both PNGs made up front.
- Changed: names may take two lines, because one line cuts most full Vietnamese names, and the last word is the one people use.
- Rejected: the button on the map 4 px below the scene, for the reasons in step 6; the `initialFocusRef` prop, not needed.

**`consult-frontend-developer.md`**
- Adopted: painters and two canvases, own draw list, `walk === null` beside `sceneSpotOf`, hook and ref instead of edits inside the map, reading at the flash, hidden tab, copy in the click, font handling, date and file name, `mapActions`, folder names.
- Rejected: *room floor*. The consult only noted that uncovered areas need a fill. A fill alone looks the same everywhere and never clashes with the scene (G1).
- Rejected: *names as a list*. With a place empty, or two similar people, a list does not say who is who; the columns do (G2).
- Corrected: `occluders: []` would draw a pet that rests behind the bench on top of it.
- Not a problem: blurred custom art. LAY-07 fixes the image width to 32 px per tile, so `smoothFor` never smooths it. No change to `paint.ts`.

## Assumptions
- **Shared files.** `RoomMap.tsx` and `CheckinPage.tsx` with SIM-302.1 (IN_PROGRESS) and SIM-295.1 (PLANNING). `work/backlog.md:586-588` says one map ticket at a time: start the build after SIM-302.1 is merged, or expect a small rebase. The orchestrator decides the order.
- The spec changelog is also edited by other tickets; expect a one-line conflict.
- A pet that is away in a pet battle is not beside its owner on the map, so it is not in the picture either.
- After an accepted takeover the server's answer can reach the map a moment late; the countdown stops when the character leaves the place on this screen.
- A bench with very wide pets may use scale 7 instead of 8; still inside 800 to 1,600 px.
- Fonts are static files the page already preloads. If one is missing, the text uses the system font; no member data is sent.
- Not verified by me (nothing was run): `toBlob` with uploaded art, image copy per browser. Item art is loaded as blob URLs, so the canvas should stay readable.

## Blocking questions
None. G1 to G4 have defaults and are answered by the approval.

## Split proposal
Over the ~400-line guide. Default (G4): one PR, because a button without its picture is of no use. If Ming prefers two:
1. SIM-299: pure modules, `useSceneCast`, compose, countdown, preview with Download and Close.
2. SIM-299.1: Show names, Copy, Retake.

If time is short, drop Copy first (ticket note): about 60 lines, and press and hold still copies on phones.
