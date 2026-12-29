import { afterEach, describe, expect, it, vi } from "vitest";

const loaded = vi.hoisted(() => ({ count: 0 }));

vi.mock("next/navigation", () => ({
  notFound: () => {
    throw new Error("NEXT_NOT_FOUND");
  },
}));
vi.mock("./TugMapDemo", () => {
  loaded.count += 1;
  return { TugMapDemo: () => null };
});

import DevTugMapPage from "./page";

const props = { searchParams: Promise.resolve({}) };

afterEach(() => vi.unstubAllEnvs());

describe("dev tug map page", () => {
  it("production calls notFound and never loads the demo", async () => {
    vi.stubEnv("NODE_ENV", "production");
    await expect(DevTugMapPage(props)).rejects.toThrow("NEXT_NOT_FOUND");
    expect(loaded.count).toBe(0);
  });

  it("test mode is not development either", async () => {
    vi.stubEnv("NODE_ENV", "test");
    await expect(DevTugMapPage(props)).rejects.toThrow("NEXT_NOT_FOUND");
    expect(loaded.count).toBe(0);
  });

  it.each(["production", "test"])("%s does not load the playable demo either", async (env) => {
    vi.stubEnv("NODE_ENV", env);
    const searchParams = Promise.resolve({ play: "1", conn: "lost-start", take: "4000" });
    await expect(DevTugMapPage({ searchParams })).rejects.toThrow("NEXT_NOT_FOUND");
    expect(loaded.count).toBe(0);
  });

  it("development renders the demo", async () => {
    vi.stubEnv("NODE_ENV", "development");
    expect(await DevTugMapPage(props)).toBeTruthy();
    expect(loaded.count).toBe(1);
  });
});
