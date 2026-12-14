# Consult — database-optimizer — SIM-119.6d

**SIM-119.6d consult: migration, image load, generate binding, schema-check, DB tests**

I read the migrations, `runs.ts`, `size.ts`, the head of `generate.ts` and `plan-image.ts`. I did not read `layout-ai.ts` or `prompts.ts`.

**Migration** `db/migrations/20261214090000_ai_layout_runs_image.sql`
- Start with `set local lock_timeout = '5s'`, as the other migrations do.
- Add `image_sha256 bytea null`, `image_width integer null` and `image_height integer null`. Nothing is dropped or retyped, and the previous image ignores them.
- Add one constraint, `ai_layout_runs_image_check`, with `NOT VALID`. It means either all three columns are null, or `octet_length(image_sha256)=32` and both dimensions are between 1 and 2048.
- Put `VALIDATE CONSTRAINT` in a second file, `20261214090100_ai_layout_runs_image_validate.sql`. This follows the `20261211150000` / `20261211150100` chat_images precedent.
- Leave the prompt check and the index alone.
- Never store bytes.

**Loading the image**
- Add `loadPlanImageForAi(db, scope, roomId, version)` in `plan-image.ts`. It runs one statement: `select bytes, mime, width, height, sha256, version from room_plan_image where org_id=$1 and room_id=$2 and version=$3`, through `orgQuery`.
- One statement reads a single snapshot, so the bytes, sha and dimensions always describe the same row. No transaction or `for share` lock is needed.
- A null result becomes 409 `plan_image_changed`.
- In `size.ts`, load the image after credential and `loadAiRoomContext` (so 404 and `room_occupied` come first) and before `acquireLease`. No run row exists yet.
- The run uses the loaded bytes, so a replace during the run is harmless. Record the sha, width and height of the bytes actually sent.

**Binding in generate**
- Extend `readSizeRunPrompt` to return `{prompt, image: {sha, w, h} | null}`, selecting the three new columns from the same size-run row.
- If the size run had an image, load the room's current image and require `sha256 = run.image_sha256`. This is by hash, not version, so re-uploading identical bytes still works. If it does not match, answer 409 `plan_image_changed`, before the lease and with no run row.
- If the size run had no image, send none, even if the request carries a version. Ignore it or reject it with 422. Pick one and test it.
- If the request does carry a version, also check it. The server binding stays authoritative.
- Add `image?: {sha256, width, height}` to `AiRunInput` and extend the `insertRun` insert with `$11..$13`.
- Add `image: true` to the audit meta for the "with floor plan image" label. Add no bytes and no sha to the audit row.
- Runs that fail after the image was sent (`provider_error`, `bad_output`, `prompt_invalid`) record it too. `recordLayoutRun` passes it through.

**schema-check (`scripts/schema-check.mjs`)**
- Update check 42:
  - Add the three columns, all nullable, to the `ai_layout_runs` column list.
  - Add `ai_layout_runs_image_check` to `wantNames`.
  - Leave the index list unchanged.
  - Add `badRun` cases: only sha set, a sha of 31 bytes, width 0, height 2049.
  - Add one good full insert and one all-null insert.
  - Check `convalidated = true` after the validate migration.
- Add the two new files to the "later run applies" checks near line 377.

**DB tests**
- Test 409 `plan_image_changed` in three cases: the version is stale, the room has no image, and generate runs after the image was replaced. Each case asserts no provider call, no `ai_layout_runs` row and no lease.
- Test that a size run with an image stores the sha, width and height, and that `bytes` appears in no column. Test that a size run without an image stores nulls.
- Test that a layout run copies the sha, width and height of its size run.
- Test that org B asking for org A's room gets 409 or 404 and never loads the bytes.
- Test that replacing with identical bytes still lets generate pass.
- Test that the request body of every provider call, repairs included, carries the image. This is a unit test with a fake `layoutAi`.
