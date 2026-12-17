import { renderToStaticMarkup } from "react-dom/server";
import type { ReactElement } from "react";
import { describe, expect, it, vi } from "vitest";
import { portalCopy } from "../copy/portal";
import { LookOptionCard, type LookOptionCardProps } from "./LookOptionCard";

const shop = portalCopy.profile.character.shop;
const props = (p: Partial<LookOptionCardProps> = {}): LookOptionCardProps => ({
  offer: { id: "u1", name: "Tee", slot: "top" },
  checked: false,
  radioName: "pixel-look-top",
  disabled: false,
  figure: <i data-fig="x" />,
  emptyLabel: "None",
  onSelect: () => {},
  onUnlock: () => {},
  ...p,
});
const render = (p: Partial<LookOptionCardProps> = {}) =>
  renderToStaticMarkup(<LookOptionCard {...props(p)} />);

describe("LookOptionCard", () => {
  it("free card: a radio named by its label", () => {
    const h = render();
    expect(h).toContain('aria-label="Tee"');
    expect(h).toContain('type="radio"');
    expect(h).not.toContain('aria-label="u1"');
    expect(render({ offer: null, checked: true })).toContain('aria-label="None"');
  });
  it("owned: 'X, owned'", () => {
    expect(render({ offer: { id: "u1", name: "Tee", owned: true } })).toContain(
      `aria-label="${shop.ownedName("Tee")}"`,
    );
  });
  it("locked: a type=button named with lock and price, dashed border, opacity on the art only, pill, no radio", () => {
    const h = render({ offer: { id: "u1", name: "Tee", price: 100, lock: true } });
    const btn = /<button[^>]*>/.exec(h)![0];
    expect(btn).toContain('type="button"');
    expect(btn).toContain(`aria-label="${shop.lockedName("Tee", 100)}"`);
    expect(btn).toContain("border-dashed");
    expect(btn).not.toContain("opacity");
    expect(h).toContain("opacity-50");
    expect(h).toContain(">lock<");
    expect(h).toContain("100 cookies");
    expect(h).not.toContain("<input");
    expect(h).not.toContain(shop.unlock);
  });
  it("locked onClick calls onUnlock(id); disabled while saving", () => {
    const onUnlock = vi.fn();
    const el = LookOptionCard(
      props({ offer: { id: "u1", name: "Tee", price: 100, lock: true }, onUnlock }),
    ) as ReactElement<{ onClick: () => void }>;
    el.props.onClick();
    expect(onUnlock).toHaveBeenCalledWith("u1");
    expect(
      render({ offer: { id: "u1", name: "Tee", price: 100, lock: true }, disabled: true }),
    ).toContain('disabled=""');
  });
  it("worn before pricing: radio selectable, price without lock, keep hint, in-card Unlock button", () => {
    const h = render({ offer: { id: "u1", name: "Tee", price: 100 } });
    expect(h).toContain('type="radio"');
    expect(h).not.toContain(">lock<");
    expect(h).toContain("100 cookies");
    expect(h).toContain(shop.keepHint);
    expect(h).toContain(`aria-label="${shop.unlockLabel("Tee", 100)}"`);
  });
});
