import { afterEach, describe, expect, it, vi } from "vitest";

const loaded = vi.hoisted(() => ({ count: 0 }));

vi.mock("next/navigation", () => ({
  notFound: () => {
    throw new Error("NEXT_NOT_FOUND");
  },
}));
vi.mock("./PlaceDeviceDemo", () => {
  loaded.count += 1;
  return { PlaceDeviceDemo: () => null };
});

import DevPlaceDevicePage from "./page";

afterEach(() => vi.unstubAllEnvs());

describe("dev place-device page", () => {
  const q = { searchParams: Promise.resolve({}) };

  it("production calls notFound and never loads the demo", async () => {
    vi.stubEnv("NODE_ENV", "production");
    await expect(DevPlaceDevicePage(q)).rejects.toThrow("NEXT_NOT_FOUND");
    expect(loaded.count).toBe(0);
  });

  it("test mode is not development either", async () => {
    vi.stubEnv("NODE_ENV", "test");
    await expect(DevPlaceDevicePage(q)).rejects.toThrow("NEXT_NOT_FOUND");
    expect(loaded.count).toBe(0);
  });

  it("development renders the demo", async () => {
    vi.stubEnv("NODE_ENV", "development");
    expect(await DevPlaceDevicePage(q)).toBeTruthy();
    expect(loaded.count).toBe(1);
  });
});
