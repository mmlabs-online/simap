import { readdirSync, readFileSync, statSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";

const ALLOWED = new Set([
  "src/server/members/members.ts",
  "src/server/identity/sync.ts",
  "src/server/notifications/recipients.ts",
  // is_admin: display hint to hide Deactivate/Reactivate (D122, SIM-097); never authorization
  "src/server/members/manage.ts",
  // leaves Admins out of the cookie ranking and its own-rank row (D187); never authorization
  "src/server/points/ranking.ts",
]);

function walk(dir: string, out: string[] = []): string[] {
  for (const name of readdirSync(dir)) {
    const p = join(dir, name);
    if (statSync(p).isDirectory()) walk(p, out);
    else if (/\.tsx?$/.test(name) && !/\.test\.tsx?$/.test(name)) out.push(p);
  }
  return out;
}

describe("members.tier is never used for authorization (D127)", () => {
  it("members.tier is named in SQL only by members.ts, sync.ts, recipients.ts, manage.ts and ranking.ts", () => {
    const hits: string[] = [];
    for (const f of walk("src")) {
      const text = readFileSync(f, "utf8");
      const literals = text.match(/`[^`]*`|"[^"\n]*"|'[^'\n]*'/g) ?? [];
      if (
        literals.some((raw) => {
          const l = raw.replace(/\$\{[^}]*\}/g, ""); // token tier in an interpolation is not a column
          return (/\bmembers\b/.test(l) && /\btier\b/.test(l)) || /\bm\.tier\b/.test(l);
        })
      )
        hits.push(f);
    }
    expect(hits.filter((f) => !ALLOWED.has(f.replaceAll("\\", "/"))).sort()).toEqual([]);
  });
});
