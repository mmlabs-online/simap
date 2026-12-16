import { describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));
vi.mock("@/server/character-options/character-options", () => ({
  seedIfMissing: vi.fn(async () => {}),
}));

import { listWardrobeItems } from "./wardrobe";

const row = (id: string, slot: string) => ({
  id,
  slot,
  builtin_key: null,
  name: id,
  hair_mode: null,
  recolourable: false,
  hidden: false,
  image_version: 1,
  price: null,
});

describe("listWardrobeItems", () => {
  it("skips rows with an unknown slot", async () => {
    const db = {
      query: vi.fn(async () => ({ rows: [row("a", "top"), row("b", "pet"), row("c", "face")] })),
    };
    const { items } = await listWardrobeItems(db, { orgId: "o1" } as never);
    expect(items.top.map((i) => i.id)).toEqual(["a"]);
    expect(items.face.map((i) => i.id)).toEqual(["c"]);
    expect(Object.keys(items)).not.toContain("pet");
  });
});
