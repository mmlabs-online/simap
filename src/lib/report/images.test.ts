import { describe, expect, it } from "vitest";
import { IMAGE_LIMITS } from "./contract";
import { checkImages, formatBytes } from "./images";

const f = (name: string, type: string, size = 100) => ({ name, type, size });

describe("checkImages", () => {
  it("accepts png jpeg webp gif", () => {
    const files = ["png", "jpeg", "webp", "gif"].map((t) => f(`a.${t}`, `image/${t}`));
    const out = checkImages(0, files);
    expect(out.accepted).toEqual(files);
    expect(out.refused).toEqual([]);
  });
  it("refuses other types (svg, pdf, empty type) with reason", () => {
    const out = checkImages(0, [
      f("a.svg", "image/svg+xml"),
      f("b.pdf", "application/pdf"),
      f("c", ""),
    ]);
    expect(out.accepted).toEqual([]);
    expect(out.refused).toEqual([
      { name: "a.svg", reason: "type" },
      { name: "b.pdf", reason: "type" },
      { name: "c", reason: "type" },
    ]);
  });
  it("5 MB accepted, 5 MB + 1 refused, 0 byte refused", () => {
    const out = checkImages(0, [
      f("ok.png", "image/png", IMAGE_LIMITS.maxBytes),
      f("big.png", "image/png", IMAGE_LIMITS.maxBytes + 1),
      f("zero.png", "image/png", 0),
    ]);
    expect(out.accepted.map((x) => x.name)).toEqual(["ok.png"]);
    expect(out.refused).toEqual([
      { name: "big.png", reason: "too_large" },
      { name: "zero.png", reason: "empty" },
    ]);
  });
  it("count cap counts already-added files; extra files refused as too_many", () => {
    const files = [1, 2, 3].map((i) => f(`${i}.png`, "image/png"));
    const out = checkImages(3, files);
    expect(out.accepted.map((x) => x.name)).toEqual(["1.png", "2.png"]);
    expect(out.refused).toEqual([{ name: "3.png", reason: "too_many" }]);
  });
  it("same file name twice is allowed; Vietnamese diacritics in names kept", () => {
    const files = [f("Ảnh màn hình.png", "image/png"), f("Ảnh màn hình.png", "image/png")];
    const out = checkImages(0, files);
    expect(out.accepted).toHaveLength(2);
    expect(checkImages(0, [f("Ảnh.svg", "image/svg+xml")]).refused[0].name).toBe("Ảnh.svg");
  });
});

describe("formatBytes", () => {
  it("formats bytes, KB and MB", () => {
    expect(formatBytes(500)).toBe("500 B");
    expect(formatBytes(2048)).toBe("2.0 KB");
    expect(formatBytes(204800)).toBe("200 KB");
    expect(formatBytes(5 * 1024 * 1024)).toBe("5.0 MB");
  });
});
