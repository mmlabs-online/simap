import { readFileSync } from "node:fs";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { petsCopy } from "../copy/pets";
import { applyPetBoxes, newPetStore, PetHearts } from "./PetHearts";

const seats = [
  { id: "s1", name: "Lan" },
  { id: "s2", name: "Minh" },
];
const render = () =>
  renderToStaticMarkup(<PetHearts seats={seats} store={newPetStore()} reduced={false} />);

describe("PetHearts (GAME-042)", () => {
  it("renders one button per seat with a pet, hidden until positioned, named from the owner", () => {
    const html = render();
    const buttons = [...html.matchAll(/<button [^>]*>/g)].map((m) => m[0]);
    expect(buttons).toHaveLength(2);
    for (const b of buttons) {
      expect(b).toContain('type="button"');
      expect(b).toContain("invisible");
      expect(b).toContain("cursor-pointer");
    }
    expect(html).toContain('aria-label="Lan&#x27;s pet"');
    expect(html).toContain('role="status"');
    expect(html).not.toContain("data-pet-hearts");
  });

  it("copy: label and happy line use the owner's name", () => {
    expect(petsCopy.label("Lan")).toBe("Lan's pet");
    expect(petsCopy.happy("Lan")).toBe("Lan's pet is happy");
  });

  it("applyPetBoxes shows a button with a box and hides one without", () => {
    const store = newPetStore();
    const els = new Map<string, { cls: Set<string>; style: Record<string, string> }>();
    for (const id of ["s1", "s2"]) {
      const e = { cls: new Set(["invisible"]), style: {} as Record<string, string> };
      els.set(id, e);
      store.els.set(id, {
        classList: {
          toggle: (c: string, on: boolean) => (on ? e.cls.add(c) : e.cls.delete(c)),
        },
        style: e.style,
      } as never);
    }
    store.live = new Map([["s1", { left: 5, top: 6, width: 24, height: 24 }]]);
    applyPetBoxes(store);
    expect(els.get("s1")?.cls.has("invisible")).toBe(false);
    expect(els.get("s1")?.style).toMatchObject({ left: "5px", top: "6px", width: "24px" });
    expect(els.get("s2")?.cls.has("invisible")).toBe(true);
  });

  it("applyPetBoxes positions a button attached after the same boxes were applied", () => {
    const store = newPetStore();
    store.live = new Map([["s1", { left: 5, top: 6, width: 24, height: 24 }]]);
    applyPetBoxes(store);
    const cls = new Set(["invisible"]);
    const style = {} as Record<string, string>;
    store.els.set("s1", {
      classList: { toggle: (c: string, on: boolean) => (on ? cls.add(c) : cls.delete(c)) },
      style,
    } as never);
    applyPetBoxes(store);
    expect(cls.has("invisible")).toBe(false);
    expect(style).toMatchObject({ left: "5px", top: "6px", width: "24px", height: "24px" });
  });

  it("hearts animate only under no-preference; reduced motion shows one still heart (CSS and code)", () => {
    const css = readFileSync(new URL("../../app/globals.css", import.meta.url), "utf8");
    const at = css.indexOf("@keyframes pet-heart-rise");
    expect(css.lastIndexOf("@media (prefers-reduced-motion: no-preference)", at)).toBeGreaterThan(
      css.lastIndexOf("}\n\n", at),
    );
    const src = readFileSync(new URL("./PetHearts.tsx", import.meta.url), "utf8");
    expect(src).toContain("reduced ? 1 : 3");
    expect(src).toContain('reduced ? "" : "pet-heart"');
    expect(src).not.toMatch(/fetch|apiFetch|localStorage|sessionStorage/);
  });
});
