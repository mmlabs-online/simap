# Impl log — SIM-102.2

## Attempt 1 — 2026-12-03

Slice 1 of 2 (AC 1, 2, 5, 6). AC 3 (suppression) and AC 4 (chat hint) are slice 2, as approved.

### Files touched
| File | Required because |
|---|---|
| `public/sw.js` | AC2/AC5: worker with `push`, `notificationclick`, `install`, `activate`; no `fetch`, no `caches` |
| `public/icons/icon-192.png`, `icon-512.png`, `icon-maskable-512.png` | AC6: manifest icons |
| `src/app/manifest.ts` | AC6: `/manifest.webmanifest` |
| `src/app/layout.tsx` | AC6: `appleWebApp` metadata |
| `src/lib/security/headers.ts` | AC5 (High): `worker-src 'self'`, `manifest-src 'self'` |
| `src/proxy.ts` | AC5 (High): matcher skips `sw.js`, `manifest.webmanifest`, `icons/` |
| `scripts/check-headers.mjs` | AC5: require `worker-src 'self'`; `/sw.js` and `/manifest.webmanifest` carry no CSP |
| `src/lib/push/opt-in.ts` | AC1/AC6: `pushStatus`, `iosNeedsHomeScreen`, `base64UrlToUint8Array` |
| `src/lib/push/open-room.ts` | AC2: `?roomId=` parse, resolve, worker message check |
| `src/ui/push/push-client.ts` | AC1: enable, disable, resync, env and key reads (injected deps) |
| `src/ui/push/usePushOptIn.ts`, `PushCardView.tsx`, `PushCard.tsx` | AC1/AC6: Profile card |
| `src/ui/push/usePushOpenRoom.ts`, `src/ui/AppShell.tsx` | AC2: focus an open tab (ack, then `router.push`) |
| `src/ui/copy/push.ts` | D36 copy |
| `src/ui/portal/ProfileTabView.tsx`, `ProfileTab.tsx` | AC1: `push` slot under the membership card |
| `src/ui/checkin/CheckinPage.tsx` | AC2: resolve `?roomId=` to `?room=<code>`, Chat tab |
| Test files (see below) | R5 |

### Tests added / changed
- `src/lib/push/opt-in.test.ts` (status table, iOS cases, base64url)
- `src/lib/push/open-room.test.ts` (query, target, message)
- `src/ui/push/service-worker.test.ts` (loads the real `public/sw.js` in `node:vm`: mapping, diacritics, caps, malformed, no URL from payload text, push handler, click paths, no caching)
- `src/ui/push/push-client.test.ts` (permission first, denied, PUT body, InvalidStateError retry, PUT failure, disable, resync)
- `src/ui/push/PushCardView.test.tsx`, `src/ui/portal/ProfileTabView.test.tsx` (slot added; base props gain `push: null`)
- `src/app/manifest.test.ts` (fields, icon files and IHDR sizes)
- `src/lib/security/headers.test.ts`, `src/proxy.test.ts`, `scripts/check-headers.test.ts` (updated/extended)

### Icons (one-off script, not committed)
A scratchpad script rasterised the 8 axis-aligned rects of `public/brand/simap-icon.svg` (viewBox 500) with `encodePng` from `scripts/sprites/png.mjs`, nearest-pixel sampling at pixel centres. 192 and 512: brand `#A56540` background with the SVG's 16/500 rounded corners (transparent outside). Maskable 512: full-bleed `#A56540`, pin scaled 0.8 about the centre.

### Checks (actual output summary)
- typecheck: `pnpm typecheck && pnpm check:layers` exit 0; "check-layers: 1257 files, no violations"
- format:check: "All matched files use the correct format."
- test: Test Files 489 passed | 1 skipped (490); Tests 4839 passed | 7 skipped (4846)
- build: exit 0; `/manifest.webmanifest` listed as static

### Out-of-plan files
- `scripts/check-tokens.mjs` — the token guard flags the literal colours in `src/app/manifest.ts` (a manifest cannot read CSS tokens); added an ALLOWLIST entry with a reason. Without it `pnpm test` fails.

### Follow-ups (noticed, not done)
- `pushsubscriptionchange` is not handled (the worker has no token); `resyncPush` on Profile mount covers it.
- No monochrome `badge` icon for Android (design asset).
- Org mismatch on click silently lands on the default room; a message is optional.
- Not verified in a real browser (needs VAPID keys and a push service); Ming's post-merge checks in plan.md apply.
- `Notification.requestPermission` is used with the promise form; very old Safari (callback form only) reads as a failed enable, not a crash.

### Scope self-check
- Could the diff be smaller? No; every file is in the plan except the one token-guard allowlist line.
- Diff size: +1240 / -6 lines (about 60% tests, icons and the log).
