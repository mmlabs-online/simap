import { describe, expect, it } from "vitest";
import { TIERS } from "@/lib/tier";
import { navItemsFor } from "@/lib/nav";
import { shellCopy } from "./shell";

const modules = import.meta.glob<Record<string, unknown>>(["./*.ts", "!./*.test.ts"], {
  eager: true,
});
const copies = Object.values(modules).flatMap((mod) => Object.values(mod));

function strings(value: unknown): string[] {
  if (typeof value === "string") return [value];
  if (value && typeof value === "object") return Object.values(value).flatMap(strings);
  return [];
}

const SAMPLE_ARGS: unknown[][] = [
  [1, 1, 1, 1],
  ["Lan", "Lan", "Lan", "Lan"],
  [{ amount: 5, sender: "Lan", mission: "Survey" }],
];

/** Every string in a copy value, plus the output of every function called with sample args (calls that throw are skipped). */
function allStrings(value: unknown, depth = 0): string[] {
  if (typeof value === "string") return [value];
  if (depth > 4) return [];
  if (typeof value === "function") {
    return SAMPLE_ARGS.flatMap((args) => {
      try {
        return allStrings((value as (...a: unknown[]) => unknown)(...args), depth + 1);
      } catch {
        return [];
      }
    });
  }
  if (value && typeof value === "object") {
    return Object.values(value).flatMap((v) => allStrings(v, depth));
  }
  return [];
}

describe("copy", () => {
  it('every copy string is NFC, non-empty, no U+FFFD or "??"', () => {
    const all = copies.flatMap(strings);
    expect(all.length).toBeGreaterThan(20);
    for (const s of all) {
      expect(s.trim()).not.toBe("");
      expect(s).toBe(s.normalize("NFC"));
      expect(s).not.toContain("�");
      expect(s).not.toContain("??");
    }
  });
  it("labels cover every NavId and Tier", () => {
    for (const item of navItemsFor("admin", { pointsOn: true })) {
      expect(shellCopy.nav[item.id]).toBeTruthy();
      for (const child of item.children ?? []) expect(shellCopy.nav[child.id]).toBeTruthy();
    }
    for (const t of TIERS) expect(shellCopy.tiers[t]).toBeTruthy();
  });
  it("no person-facing points, thanks or kudos words in copy", () => {
    const ALLOWED = new Set(["Thanks — report sent."]);
    // A xì dách hand's total is in card points, not the currency (GAM-16), as called with the sample args.
    const HAND_TOTAL = /^(1|Lan|\[object Object\]) points$/;
    const all = copies.flatMap((c) => allStrings(c));
    expect(all.length).toBeGreaterThan(500);
    expect(all).toContain("1 cookie");
    for (const text of all) {
      if (ALLOWED.has(text) || HAND_TOTAL.test(text)) continue;
      expect(text, text).not.toMatch(/\bpoints?\b/i);
      expect(text, text).not.toMatch(/\bthank(s|ed)?\b/i);
      expect(text, text).not.toMatch(/\bkudos\b/i);
    }
  });
});
