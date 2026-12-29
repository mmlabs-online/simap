import { afterEach, describe, expect, it, vi } from "vitest";

const loaded = vi.hoisted(() => ({ count: 0 }));

vi.mock("next/navigation", () => ({
  notFound: () => {
    throw new Error("NEXT_NOT_FOUND");
  },
}));
vi.mock("./TugCookiesDemo", () => {
  loaded.count += 1;
  return { TugCookiesDemo: () => null };
});

import DevTugCookiesPage from "./page";

afterEach(() => vi.unstubAllEnvs());

const open = () => DevTugCookiesPage({ searchParams: Promise.resolve({}) });

describe("dev tug-of-war cookies page", () => {
  it("is not served outside development and never loads the demo there", async () => {
    for (const mode of ["production", "test"]) {
      vi.stubEnv("NODE_ENV", mode);
      await expect(open()).rejects.toThrow("NEXT_NOT_FOUND");
    }
    expect(loaded.count).toBe(0);
  });

  it("development renders the demo", async () => {
    vi.stubEnv("NODE_ENV", "development");
    expect(await open()).toBeTruthy();
    expect(loaded.count).toBe(1);
  });
});
