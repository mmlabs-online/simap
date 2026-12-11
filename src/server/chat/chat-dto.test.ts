import { describe, expect, it, vi } from "vitest";

vi.mock("@/lib/character-look/resolve", () => ({ characterOfStored: () => ({}) }));

const { toDto } = await import("./chat");

const base = {
  id: "7",
  author_id: "5b0c9a4e-1f3d-4c6a-9d2e-7a8b1c2d3e4f",
  display_name: "A",
  pixel_look_v2: null,
  has_photo: false,
  photo_version: 0,
  body: "",
  created_at: "2026-12-01T05:00:00.000000Z",
  deleted: false,
  has_seat: true,
  mentions: [],
  has_image: false,
  image_width: null,
  image_height: null,
};
const opts = {} as never;

describe("toDto image", () => {
  it("image {width,height} when joined and live", () => {
    const d = toDto({ ...base, has_image: true, image_width: 30, image_height: 20 }, opts);
    expect(d.image).toEqual({ width: 30, height: 20 });
  });
  it("null for a text message", () => {
    expect(toDto({ ...base, body: "hi" }, opts).image).toBeNull();
  });
  it("null when deleted even if a join row exists", () => {
    const d = toDto(
      { ...base, has_image: true, image_width: 30, image_height: 20, deleted: true },
      opts,
    );
    expect(d.image).toBeNull();
  });
});
