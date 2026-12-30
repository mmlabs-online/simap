import { afterEach, describe, expect, it, vi } from "vitest";

const loaded = vi.hoisted(() => ({ count: 0 }));

vi.mock("next/navigation", () => ({
  notFound: () => {
    throw new Error("NEXT_NOT_FOUND");
  },
}));
vi.mock("./XidachMapDemo", () => {
  loaded.count += 1;
  return { XidachMapDemo: () => null };
});

vi.mock("./XidachPanelDemo", () => {
  loaded.count += 1;
  return { XidachPanelDemo: () => null };
});

import DevXidachMapPage from "./page";

afterEach(() => vi.unstubAllEnvs());

describe("dev xì dách map page", () => {
  it("production calls notFound and never loads the demo", async () => {
    vi.stubEnv("NODE_ENV", "production");
    await expect(DevXidachMapPage()).rejects.toThrow("NEXT_NOT_FOUND");
    expect(loaded.count).toBe(0);
  });

  it("test mode is not development either", async () => {
    vi.stubEnv("NODE_ENV", "test");
    await expect(DevXidachMapPage()).rejects.toThrow("NEXT_NOT_FOUND");
    expect(loaded.count).toBe(0);
  });

  it("development renders the demo", async () => {
    vi.stubEnv("NODE_ENV", "development");
    expect(await DevXidachMapPage()).toBeTruthy();
    expect(loaded.count).toBe(1);
  });

  it("production never loads the panel demo either", async () => {
    vi.stubEnv("NODE_ENV", "production");
    const before = loaded.count;
    await expect(
      DevXidachMapPage({ searchParams: Promise.resolve({ panel: "1" }) }),
    ).rejects.toThrow("NEXT_NOT_FOUND");
    expect(loaded.count).toBe(before);
  });
});
