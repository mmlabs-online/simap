import { afterEach, describe, expect, it, vi } from "vitest";

const loaded = vi.hoisted(() => ({ count: 0 }));

vi.mock("next/navigation", () => ({
  notFound: () => {
    throw new Error("NEXT_NOT_FOUND");
  },
}));
vi.mock("./LobbyEntryDemo", () => {
  loaded.count += 1;
  return { LobbyEntryDemo: () => null };
});

import DevLobbyEntryPage from "./page";

afterEach(() => vi.unstubAllEnvs());

describe("dev lobby entry page", () => {
  it("production calls notFound and never loads the demo", async () => {
    vi.stubEnv("NODE_ENV", "production");
    await expect(DevLobbyEntryPage()).rejects.toThrow("NEXT_NOT_FOUND");
    expect(loaded.count).toBe(0);
  });

  it("test mode is not development either", async () => {
    vi.stubEnv("NODE_ENV", "test");
    await expect(DevLobbyEntryPage()).rejects.toThrow("NEXT_NOT_FOUND");
    expect(loaded.count).toBe(0);
  });

  it("development renders the demo", async () => {
    vi.stubEnv("NODE_ENV", "development");
    const element = await DevLobbyEntryPage();
    expect(element).toBeTruthy();
    expect(loaded.count).toBe(1);
  });
});
