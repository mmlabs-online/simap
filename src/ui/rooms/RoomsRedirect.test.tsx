import { renderToStaticMarkup } from "react-dom/server";
import { beforeEach, describe, expect, it, vi } from "vitest";
import type { Tier } from "@/lib/tier";
import { SessionProvider } from "../session";

const replace = vi.fn();
let path = "/rooms/C302";
let query = "seat=C302-01";
vi.mock("next/navigation", () => ({
  useRouter: () => ({ replace }),
  usePathname: () => path,
  useSearchParams: () => new URLSearchParams(query),
}));
// renderToStaticMarkup does not run effects; run them inline.
vi.mock("react", async (orig) => ({
  ...(await orig<typeof import("react")>()),
  useEffect: (fn: () => void) => fn(),
}));

import { RoomsRedirect } from "./RoomsRedirect";

const render = (tier: Tier | null) =>
  renderToStaticMarkup(
    <SessionProvider value={tier ? { tier, email: "a@example.invalid" } : null}>
      <RoomsRedirect>
        <p>rooms-marker</p>
      </RoomsRedirect>
    </SessionProvider>,
  );

describe("RoomsRedirect", () => {
  beforeEach(() => {
    replace.mockClear();
    path = "/rooms/C302";
    query = "seat=C302-01";
  });
  it("user: no children, replaced with the check-in target", () => {
    expect(render("user")).toBe("");
    expect(replace).toHaveBeenCalledWith("/checkin?room=C302&seat=C302-01");
  });
  it("user on /rooms goes to /checkin", () => {
    path = "/rooms";
    query = "";
    render("user");
    expect(replace).toHaveBeenCalledWith("/checkin");
  });
  it("manager and admin: children rendered, no navigation", () => {
    for (const tier of ["manager", "admin"] as const) {
      expect(render(tier)).toContain("rooms-marker");
    }
    expect(replace).not.toHaveBeenCalled();
  });
  it("no session: nothing rendered, no navigation", () => {
    expect(render(null)).toBe("");
    expect(replace).not.toHaveBeenCalled();
  });
});
