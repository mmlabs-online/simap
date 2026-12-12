// `pnpm test:db`: runs the DB integration tests (vitest.db.config.ts) against a throwaway database made from
// DATABASE_URL. Refuses a non-local DATABASE_URL and NODE_ENV=production (exit 2) before Vitest starts or anything
// connects. Never prints the URL. Extra CLI arguments (test file paths, `-t <name>`) pass through to Vitest.
import { spawnSync } from "node:child_process";
import { createRequire } from "node:module";
import { dirname, join } from "node:path";
import { assertDevSeedTarget } from "../db/seeder.js";
import { buildVitestArgs } from "./test-db-args.mjs";

const databaseUrl = process.env.DATABASE_URL;
if (!databaseUrl) {
  console.error("test:db refused: DATABASE_URL is not set");
  process.exit(2);
}
try {
  assertDevSeedTarget({ databaseUrl, nodeEnv: process.env.NODE_ENV });
} catch (err) {
  console.error(`test:db refused: ${err instanceof Error ? err.message : "bad target"}`);
  process.exit(2);
}

// `vitest/vitest.mjs` is not in vitest's `exports`; resolve the exported package.json and take the bin next to it.
const vitestBin = join(
  dirname(createRequire(import.meta.url).resolve("vitest/package.json")),
  "vitest.mjs",
);
const r = spawnSync(process.execPath, buildVitestArgs(vitestBin, process.argv.slice(2)), {
  stdio: "inherit",
});
process.exit(r.status ?? 1);
