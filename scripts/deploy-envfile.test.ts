// @vitest-environment node
import { spawnSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { afterEach, describe, expect, it } from "vitest";

const WORKFLOW = path.resolve(
  __dirname,
  "../deploy/deployment-repo/.github/workflows/deploy-simap.yml",
);
const yml = fs.readFileSync(WORKFLOW, "utf8");
const lines = yml.split("\n");

const hasBash = process.platform !== "win32" && spawnSync("bash", ["-c", "true"]).status === 0;
const d = hasBash ? describe : describe.skip;

/** Lines of the step whose `- name:` is `name` (up to the next step). */
function stepLines(name: string): string[] {
  const start = lines.findIndex((l) => l === `      - name: ${name}`);
  expect(start).toBeGreaterThan(-1);
  let end = start + 1;
  while (
    end < lines.length &&
    !lines[end].startsWith("      - ") &&
    !lines[end].startsWith("      #")
  )
    end++;
  return lines.slice(start, end);
}

/** The `run: |` block of a step, de-indented. */
function runBlock(name: string): string {
  const s = stepLines(name);
  const i = s.findIndex((l) => l === "        run: |");
  expect(i).toBeGreaterThan(-1);
  return s
    .slice(i + 1)
    .map((l) => l.slice(10))
    .join("\n");
}

const FAKE_PW = "fakepassword0123456789";
const DB_LINE = `DATABASE_URL=postgres://simap:${FAKE_PW}@postgres:5432/simap\n`;

const DRIVE = {
  GOOGLE_CLIENT_ID: "fake-client-0001.apps.googleusercontent.com",
  GOOGLE_CLIENT_SECRET: "fakeSecret_0001",
  GOOGLE_REFRESH_TOKEN: "1//fake-refresh_token-0001",
  DRIVE_FOLDER_ID: "fakeFolderId_0001",
};
const DRIVE_NAMES = Object.keys(DRIVE) as (keyof typeof DRIVE)[];
const DRIVE_LINES = DRIVE_NAMES.map((n) => `${n}=${DRIVE[n]}\n`).join("");

const MEMBERS = `mmak_0123456789abcdef_${"F".repeat(43)}`;
const MEMBERS_LINE = `MMLABS_ORG_MEMBERS_CREDENTIAL=${MEMBERS}\n`;

const dirs: string[] = [];
afterEach(() => {
  for (const x of dirs.splice(0)) fs.rmSync(x, { recursive: true, force: true });
});

function setup(pwfile: string | null = FAKE_PW + "\n") {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), "envfile-"));
  dirs.push(root);
  const cwd = path.join(root, "checkout");
  fs.mkdirSync(path.join(cwd, "postgres/secrets/apps"), { recursive: true });
  if (pwfile !== null)
    fs.writeFileSync(path.join(cwd, "postgres/secrets/apps/simap.password"), pwfile);
  const home = path.join(root, "home");
  fs.mkdirSync(home);
  const script = path.join(root, "step.sh");
  fs.writeFileSync(script, runBlock("envfile"));
  const envFile = path.join(home, ".config/simap/simap.env");
  const output = path.join(root, "output");
  fs.writeFileSync(output, "");
  function exec(envFileOverride?: string, extra: Record<string, string> = {}) {
    const r = spawnSync("bash", ["-e", script], {
      cwd,
      encoding: "utf8",
      env: {
        NODE_ENV: "test",
        PATH: process.env.PATH ?? "",
        HOME: home,
        ENV_FILE: envFileOverride ?? envFile,
        DB_APP: "simap",
        GITHUB_OUTPUT: output,
        ...extra,
      },
    });
    return { ...r, output: fs.readFileSync(output, "utf8") };
  }
  const seed = (text: string) => {
    fs.mkdirSync(path.dirname(envFile), { recursive: true });
    fs.writeFileSync(envFile, text);
  };
  const dirFiles = () =>
    fs.existsSync(path.dirname(envFile)) ? fs.readdirSync(path.dirname(envFile)) : [];
  return { exec, seed, envFile, dirFiles, root };
}

d("envfile step (real run block)", () => {
  it("writes only DATABASE_URL, mode 600; changed=true first, false on re-run", () => {
    const t = setup();
    const a = t.exec();
    expect(a.status).toBe(0);
    expect(fs.readFileSync(t.envFile, "utf8")).toBe(DB_LINE);
    expect(fs.statSync(t.envFile).mode & 0o777).toBe(0o600);
    expect(a.output).toContain("changed=true");
    expect(a.stdout + a.stderr).not.toContain(FAKE_PW);
    const b = t.exec();
    expect(b.status).toBe(0);
    expect(b.output).toContain("changed=false");
    expect(t.dirFiles()).toEqual(["simap.env"]);
  });

  it("all four Drive secrets empty strings: writes only DATABASE_URL", () => {
    const t = setup();
    const r = t.exec(undefined, {
      GOOGLE_CLIENT_ID: "",
      GOOGLE_CLIENT_SECRET: "",
      GOOGLE_REFRESH_TOKEN: "",
      DRIVE_FOLDER_ID: "",
    });
    expect(r.status).toBe(0);
    expect(fs.readFileSync(t.envFile, "utf8")).toBe(DB_LINE);
  });

  it("all four Drive secrets set: five lines in order, mode 600, values never printed", () => {
    const t = setup();
    const r = t.exec(undefined, DRIVE);
    expect(r.status).toBe(0);
    expect(fs.readFileSync(t.envFile, "utf8")).toBe(DB_LINE + DRIVE_LINES);
    expect(fs.statSync(t.envFile).mode & 0o777).toBe(0o600);
    expect(r.output).toContain("changed=true");
    const out = r.stdout + r.stderr;
    for (const v of [...Object.values(DRIVE), FAKE_PW]) expect(out).not.toContain(v);
    expect(t.dirFiles()).toEqual(["simap.env"]);
  });

  it("one, two or three Drive secrets set: exit 1, names the missing SIMAP_* secrets, old file unchanged", () => {
    for (let mask = 1; mask < 15; mask++) {
      const picked = DRIVE_NAMES.filter((_, i) => mask & (1 << i));
      if (picked.length === 4) continue;
      const t = setup();
      t.seed("OLD=1\n");
      const r = t.exec(undefined, Object.fromEntries(picked.map((n) => [n, DRIVE[n]])));
      const out = r.stdout + r.stderr;
      expect(r.status).toBe(1);
      expect(out).toContain("all-or-none");
      for (const n of DRIVE_NAMES.filter((x) => !picked.includes(x)))
        expect(out).toContain(`SIMAP_${n}`);
      for (const v of Object.values(DRIVE)) expect(out).not.toContain(v);
      expect(fs.readFileSync(t.envFile, "utf8")).toBe("OLD=1\n");
      expect(t.dirFiles()).toEqual(["simap.env"]);
    }
  });

  it("a malformed Drive secret: exit 1, names only that SIMAP_* secret, old file unchanged", () => {
    const bad: [keyof typeof DRIVE, string][] = [
      ["GOOGLE_CLIENT_ID", "fake-client-0001.example.com"],
      ["GOOGLE_CLIENT_SECRET", "fake secret"],
      ["GOOGLE_REFRESH_TOKEN", "1//fake!token"],
      ["DRIVE_FOLDER_ID", "fake12345"],
      ["DRIVE_FOLDER_ID", "a".repeat(201)],
    ];
    for (const [name, value] of bad) {
      const t = setup();
      t.seed("OLD=1\n");
      const r = t.exec(undefined, { ...DRIVE, [name]: value });
      const out = r.stdout + r.stderr;
      expect(r.status).toBe(1);
      expect(out).toContain(`SIMAP_${name}`);
      for (const n of DRIVE_NAMES.filter((x) => x !== name))
        expect(out).not.toContain(`SIMAP_${n}`);
      expect(out).not.toContain(value);
      expect(fs.readFileSync(t.envFile, "utf8")).toBe("OLD=1\n");
      expect(t.dirFiles()).toEqual(["simap.env"]);
    }
  });

  it("org members secret unset or empty: no MMLABS_ORG_MEMBERS_CREDENTIAL line", () => {
    const t = setup();
    expect(t.exec(undefined, { MMLABS_ORG_MEMBERS_CREDENTIAL: "" }).status).toBe(0);
    expect(fs.readFileSync(t.envFile, "utf8")).toBe(DB_LINE);
  });

  it("org members secret set and valid: line written after the Drive lines, mode 600, value never printed", () => {
    const t = setup();
    const r = t.exec(undefined, { ...DRIVE, MMLABS_ORG_MEMBERS_CREDENTIAL: MEMBERS });
    expect(r.status).toBe(0);
    expect(fs.readFileSync(t.envFile, "utf8")).toBe(DB_LINE + DRIVE_LINES + MEMBERS_LINE);
    expect(fs.statSync(t.envFile).mode & 0o777).toBe(0o600);
    expect(r.stdout + r.stderr).not.toContain(MEMBERS);
    const alone = setup();
    expect(alone.exec(undefined, { MMLABS_ORG_MEMBERS_CREDENTIAL: MEMBERS }).status).toBe(0);
    expect(fs.readFileSync(alone.envFile, "utf8")).toBe(DB_LINE + MEMBERS_LINE);
  });

  it("org members secret malformed: exit 1, names only SIMAP_MMLABS_ORG_MEMBERS_CREDENTIAL, old file unchanged", () => {
    for (const value of [
      MEMBERS.slice(0, -1),
      `${MEMBERS}A`,
      MEMBERS.replace("mmak_", "mmax_"),
      `${MEMBERS.slice(0, -1)}+`,
      "0123456789abcdef",
    ]) {
      const t = setup();
      t.seed("OLD=1\n");
      const r = t.exec(undefined, { ...DRIVE, MMLABS_ORG_MEMBERS_CREDENTIAL: value });
      const out = r.stdout + r.stderr;
      expect(r.status).toBe(1);
      expect(out).toContain("SIMAP_MMLABS_ORG_MEMBERS_CREDENTIAL");
      expect(out).not.toContain(value);
      for (const n of DRIVE_NAMES) expect(out).not.toContain(`SIMAP_${n}`);
      expect(fs.readFileSync(t.envFile, "utf8")).toBe("OLD=1\n");
      expect(t.dirFiles()).toEqual(["simap.env"]);
    }
  });

  it("changing one Drive value after a run gives changed=true", () => {
    const t = setup();
    expect(t.exec(undefined, DRIVE).output).toContain("changed=true");
    expect(t.exec(undefined, DRIVE).output).toContain("changed=false");
    const r = t.exec(undefined, { ...DRIVE, DRIVE_FOLDER_ID: "otherFolderId_0002" });
    expect(r.status).toBe(0);
    expect(r.output.trim().split("\n").pop()).toBe("changed=true");
  });

  it("malformed or missing password file: exit 1, old file unchanged, no temp left, password not printed", () => {
    for (const pw of ["short\n", "bad pw with spaces 0123456789\n", null]) {
      const t = setup(pw);
      t.seed("OLD=1\n");
      const r = t.exec();
      expect(r.status).toBe(1);
      expect(r.stdout + r.stderr).not.toContain("bad pw");
      expect(fs.readFileSync(t.envFile, "utf8")).toBe("OLD=1\n");
      expect(t.dirFiles()).toEqual(["simap.env"]);
    }
  });

  it("ENV_FILE outside $HOME: exit 1, nothing written", () => {
    const t = setup();
    const outside = path.join(t.root, "elsewhere/simap.env");
    const r = t.exec(outside);
    expect(r.status).toBe(1);
    expect(fs.existsSync(outside)).toBe(false);
    expect(fs.existsSync(path.dirname(outside))).toBe(false);
  });
});

describe("deploy-simap.yml static checks", () => {
  it("job deploy runs only on main, has no environment key; the only secrets are the five SIMAP_* in the envfile env block", () => {
    expect(yml).toMatch(/^ {2}deploy:\n {4}if: github\.ref == 'refs\/heads\/main'\n {4}runs-on:/m);
    expect(yml).not.toMatch(/^\s*environment:/m);
    const used = [...yml.matchAll(/\$\{\{\s*secrets\.([A-Za-z0-9_]+)\s*\}\}/g)].map((m) => m[1]);
    expect([...used].sort()).toEqual([
      "SIMAP_DRIVE_FOLDER_ID",
      "SIMAP_GOOGLE_CLIENT_ID",
      "SIMAP_GOOGLE_CLIENT_SECRET",
      "SIMAP_GOOGLE_REFRESH_TOKEN",
      "SIMAP_MMLABS_ORG_MEMBERS_CREDENTIAL",
    ]);
    const s = stepLines("envfile");
    const runAt = s.findIndex((l) => l === "        run: |");
    const envPart = s.slice(0, runAt).join("\n");
    for (const n of DRIVE_NAMES)
      expect(envPart).toContain(`          ${n}: \${{ secrets.SIMAP_${n} }}`);
    expect(envPart).toContain(
      "          MMLABS_ORG_MEMBERS_CREDENTIAL: ${{ secrets.SIMAP_MMLABS_ORG_MEMBERS_CREDENTIAL }}",
    );
  });
  it("no run block contains ${{", () => {
    for (const name of [
      "release",
      "envfile",
      "pull",
      "backup",
      "migrate",
      "deploy",
      "rollback",
      "notify",
    ]) {
      expect(runBlock(name), name).not.toContain("${{");
    }
  });
  it("image pattern is ^mingming21400/simap:vX.Y.Z@sha256:<64 hex>$; deploy and rollback target service simap", () => {
    expect(runBlock("release")).toContain(
      String.raw`pattern='^mingming21400/simap:v[0-9]+\.[0-9]+\.[0-9]+(-[0-9A-Za-z.-]+)?@sha256:[0-9a-f]{64}$'`,
    );
    expect(runBlock("release")).toContain("SIMAP_IMAGE=");
    expect(runBlock("deploy")).toMatch(/\bup -d --wait .* simap$/m);
    expect(runBlock("rollback")).toContain('pull simap || ! "${compose[@]}" up -d --wait');
  });
  it("migrate runs before deploy, after backup and pull", () => {
    const at = (n: string) => lines.findIndex((l) => l === `      - name: ${n}`);
    expect(at("pull")).toBeLessThan(at("backup"));
    expect(at("backup")).toBeLessThan(at("migrate"));
    expect(at("migrate")).toBeLessThan(at("deploy"));
    expect(stepLines("deploy").join("\n")).toContain("steps.migrate.outcome == 'success'");
    expect(runBlock("migrate")).toContain("run --rm migrate");
  });
  it("deploy adds --force-recreate only when the env file changed or on workflow_dispatch", () => {
    const s = stepLines("deploy").join("\n");
    expect(s.match(/--force-recreate/g)).toHaveLength(1);
    expect(s).toContain(
      'if [ "$CHANGED" = "true" ] || [ "$EVENT" = "workflow_dispatch" ]; then recreate=(--force-recreate); fi',
    );
  });
});
