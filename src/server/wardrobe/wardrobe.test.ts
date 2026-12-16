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
      query: vi.fn(async () => ({ rows: [row("a", "top"), row("b", "hat"), row("c", "face")] })),
    };
    const { items } = await listWardrobeItems(db, { orgId: "o1" } as never);
    expect(items.top.map((i) => i.id)).toEqual(["a"]);
    expect(items.face.map((i) => i.id)).toEqual(["c"]);
    expect(Object.keys(items)).not.toContain("hat");
  });

  it("a pet row is listed under items.pet", async () => {
    const db = { query: vi.fn(async () => ({ rows: [row("a", "top"), row("p", "pet")] })) };
    const { items } = await listWardrobeItems(db, { orgId: "o1" } as never);
    expect(items.pet.map((i) => i.id)).toEqual(["p"]);
  });
});
