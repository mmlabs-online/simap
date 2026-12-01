import { describe, expect, it } from "vitest";
import { addImages, removeImage, revokeAll } from "./image-list";

const png = (name: string, size = 3) =>
  new File([new Uint8Array(size)], name, { type: "image/png" });
const keys = () => {
  let n = 0;
  return () => `k${n++}`;
};

describe("image list", () => {
  it("adds accepted files with one URL each and lists refused ones with the reason", () => {
    const urls: string[] = [];
    const out = addImages(
      [],
      [png("a.png"), new File(["x"], "b.pdf", { type: "application/pdf" }), png("z.png", 0)],
      (f) => {
        urls.push(f.name);
        return `blob:${f.name}`;
      },
      keys(),
    );
    expect(out.list.map((r) => [r.key, r.file.name, r.url])).toEqual([
      ["k0", "a.png", "blob:a.png"],
    ]);
    expect(urls).toEqual(["a.png"]);
    expect(out.refused).toEqual([
      { name: "b.pdf", reason: "type" },
      { name: "z.png", reason: "empty" },
    ]);
  });
  it("count cap includes rows already in the list", () => {
    const nk = keys();
    const first = addImages(
      [],
      [1, 2, 3, 4].map((i) => png(`${i}.png`)),
      (f) => `blob:${f.name}`,
      nk,
    );
    const out = addImages(first.list, [png("5.png"), png("6.png")], (f) => `blob:${f.name}`, nk);
    expect(out.list).toHaveLength(5);
    expect(out.refused).toEqual([{ name: "6.png", reason: "too_many" }]);
  });
  it("revokes object URLs on remove and on close/unmount (revokeAll)", () => {
    const revoked: string[] = [];
    const revoke = (u: string) => revoked.push(u);
    const { list } = addImages([], [png("a.png"), png("b.png")], (f) => `blob:${f.name}`, keys());
    const rest = removeImage(list, "k0", revoke);
    expect(revoked).toEqual(["blob:a.png"]);
    expect(rest.map((r) => r.key)).toEqual(["k1"]);
    revokeAll(rest, revoke);
    expect(revoked).toEqual(["blob:a.png", "blob:b.png"]);
  });
});
