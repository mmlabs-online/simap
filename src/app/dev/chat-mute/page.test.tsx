import { afterEach, describe, expect, it, vi } from "vitest";

const loaded = vi.hoisted(() => ({ count: 0 }));

vi.mock("next/navigation", () => ({
  notFound: () => {
    throw new Error("NEXT_NOT_FOUND");
  },
}));
vi.mock("./ChatMuteDemo", () => {
  loaded.count += 1;
  return { ChatMuteDemo: () => null };
});

import DevChatMutePage from "./page";

afterEach(() => vi.unstubAllEnvs());

describe("dev chat mute page", () => {
  it.each(["production", "test"])(
    "%s mode calls notFound and never loads the demo",
    async (env) => {
      vi.stubEnv("NODE_ENV", env);
      await expect(DevChatMutePage()).rejects.toThrow("NEXT_NOT_FOUND");
      expect(loaded.count).toBe(0);
    },
  );
});
