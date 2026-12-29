import { afterEach, describe, expect, it, vi } from "vitest";

const loaded = vi.hoisted(() => ({ count: 0 }));

vi.mock("next/navigation", () => ({
  notFound: () => {
    throw new Error("NEXT_NOT_FOUND");
  },
}));
vi.mock("./SheetsDemo", () => {
  loaded.count += 1;
  return { SheetsDemo: () => null };
});

import DevXidachSheetsPage from "./page";

const props = { searchParams: Promise.resolve({}) };

afterEach(() => vi.unstubAllEnvs());

describe("dev xì dách sheets page", () => {
  it("production calls notFound and never loads the demo", async () => {
    vi.stubEnv("NODE_ENV", "production");
    await expect(DevXidachSheetsPage(props)).rejects.toThrow("NEXT_NOT_FOUND");
    expect(loaded.count).toBe(0);
  });

  it("test mode is not development either", async () => {
    vi.stubEnv("NODE_ENV", "test");
    await expect(DevXidachSheetsPage(props)).rejects.toThrow("NEXT_NOT_FOUND");
    expect(loaded.count).toBe(0);
  });

  it("development renders the demo", async () => {
    vi.stubEnv("NODE_ENV", "development");
    expect(await DevXidachSheetsPage(props)).toBeTruthy();
    expect(loaded.count).toBe(1);
  });
});
