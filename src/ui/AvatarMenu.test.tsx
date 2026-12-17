import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { AvatarMenu } from "./AvatarMenu";
import { shellCopy } from "./copy/shell";

const render = (props: Partial<Parameters<typeof AvatarMenu>[0]> = {}) =>
  renderToStaticMarkup(
    <AvatarMenu
      name="Minh Châu"
      email="mc@example.invalid"
      tier="user"
      actions={{ refreshPermissions: () => {}, signOut: () => {} }}
      pathname="/"
      {...props}
    />,
  );

describe("AvatarMenu", () => {
  it("closed: aria-expanded=false, no panel", () => {
    const h = render();
    expect(h).toContain('aria-expanded="false"');
    expect(h).toContain(`aria-label="${shellCopy.accountMenu.open}"`);
    expect(h).not.toContain("avatar-menu-panel");
    expect(h).not.toContain(shellCopy.actions.signOut);
  });
  it("open: profile link, Refresh permissions and Sign out, each 44 px", () => {
    const h = render({ initialOpen: true });
    expect(h).toContain('aria-expanded="true"');
    const link = /<a [^>]*data-header-profile[^>]*>/.exec(h)![0];
    expect(link).toContain('href="/portal"');
    expect(h).toContain(shellCopy.actions.refreshPermissions);
    expect(h).toContain(shellCopy.actions.signOut);
    const panel = /data-slot="avatar-menu-panel"[\s\S]*$/.exec(h)![0];
    expect(panel.match(/min-h-control/g)!.length).toBe(3);
  });
  it("devToken: no Sign out", () => {
    const h = render({ initialOpen: true, devToken: true });
    expect(h).not.toContain(shellCopy.actions.signOut);
    expect(h).toContain(shellCopy.actions.refreshPermissions);
  });
  it("missing actions: the buttons are disabled", () => {
    const h = render({ initialOpen: true, actions: {} });
    const buttons = [
      ...h.matchAll(/<button[^>]*data-slot[^>]*>|<button[^>]*class="state-layer[^>]*>/g),
    ];
    expect(buttons.length).toBe(2);
    for (const b of buttons) expect(b[0]).toContain('disabled=""');
  });
});
