import { spawnSync } from "node:child_process";
import { describe, expect, it } from "vitest";
import { buildVitestArgs } from "./test-db-args.mjs";

describe("buildVitestArgs", () => {
  const bin = "/x/vitest.mjs";

  it("no extra args gives the unchanged vitest argv", () => {
    expect(buildVitestArgs(bin, [])).toEqual([bin, "run", "-c", "vitest.db.config.ts"]);
  });

  it("appends file paths after the config flag", () => {
    const files = ["src/a.db.test.ts", "src/b.db.test.ts"];
    const args = buildVitestArgs(bin, files);
    expect(args.slice(0, 4)).toEqual([bin, "run", "-c", "vitest.db.config.ts"]);
    expect(args.slice(4)).toEqual(files);
  });

  it("passes -t <name> and other flags through unchanged", () => {
    const args = buildVitestArgs(bin, ["src/a.db.test.ts", "-t", "some name", "--bail=1"]);
    expect(args.slice(4)).toEqual(["src/a.db.test.ts", "-t", "some name", "--bail=1"]);
  });

  it("does not mutate the input array", () => {
    const extra = ["src/a.db.test.ts"];
    buildVitestArgs(bin, extra);
    expect(extra).toEqual(["src/a.db.test.ts"]);
  });
});

const run = (databaseUrl: string | undefined, extra: Record<string, string> = {}) => {
  const env: Record<string, string | undefined> = { PATH: process.env.PATH, ...extra };
  if (databaseUrl !== undefined) env.DATABASE_URL = databaseUrl;
  const r = spawnSync(process.execPath, ["scripts/test-db.mjs"], {
    env: env as unknown as NodeJS.ProcessEnv,
    timeout: 15000,
    encoding: "utf8",
  });
  return { status: r.status, out: `${r.stdout}${r.stderr}`, err: r.stderr };
};

describe("test-db target guard", () => {
  it("exits 2 before connecting for a non-local DATABASE_URL", () => {
    for (const u of [
      "postgres://u:secret-pw@10.0.0.5:5432/simap",
      "postgres://u:secret-pw@localhost:5432/simap?host=10.0.0.5",
    ]) {
      const r = run(u);
      expect(r.status).toBe(2);
      expect(r.err).toMatch(/not local/);
      expect(r.out).not.toContain("secret-pw");
      expect(r.out).not.toMatch(/RUN|vitest/i);
    }
  });

  it("exits 2 with NODE_ENV=production", () => {
    const r = run("postgres://u:secret-pw@localhost:5432/simap", { NODE_ENV: "production" });
    expect(r.status).toBe(2);
    expect(r.err).toMatch(/production/);
    expect(r.out).not.toContain("secret-pw");
  });

  it("exits 2 when DATABASE_URL is unset", () => {
    const r = run(undefined);
    expect(r.status).toBe(2);
    expect(r.err).toMatch(/not set/);
  });
});
