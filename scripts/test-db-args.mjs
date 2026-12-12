// Pure argv builder for `pnpm test:db` (kept apart from test-db.mjs, which exits or spawns at top level).
export function buildVitestArgs(vitestBin, extraArgs) {
  return [vitestBin, "run", "-c", "vitest.db.config.ts", ...extraArgs];
}
