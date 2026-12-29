import { Suspense, type ReactElement } from "react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { flush, hooks, render, unmount } from "@/test/hook-harness";
import { TugSheet, type TugSheetHandle } from "../tug/TugSheet";
import { CheckinPage } from "./CheckinPage";

const session = vi.hoisted(() => ({ value: { orgId: "org-1", email: "a@b.c" } }));
vi.mock("react", async (importOriginal) => ({
  ...(await importOriginal<typeof import("react")>()),
  ...(await import("@/test/hook-harness")).hookReact,
}));
vi.mock("../session", () => ({ useSession: () => session.value }));

type SheetProps = {
  owner: string;
  handle: { current: TugSheetHandle | null };
  onOpenChange: (open: boolean) => void;
  onMatch: () => void;
};
type Link = {
  handle: SheetProps["handle"];
  refresh: { current: () => void };
  open: boolean;
};

/** The page's two children: the sheet and, under `Suspense`, the page itself. */
function page() {
  const out = hooks.result as ReactElement<{ children: ReactElement[] }>;
  const [sheet, rest] = out.props.children as [
    ReactElement<SheetProps>,
    ReactElement<{ children: ReactElement<{ tug: Link }> }>,
  ];
  return { sheet, rest, link: rest.props.children.props.tug };
}

afterEach(() => {
  unmount();
  session.value = { orgId: "org-1", email: "a@b.c" };
});

describe("CheckinPage tug-of-war sheet (SIM-295.1)", () => {
  it("stands beside the page, outside Suspense, so none of the page's views can unmount it", () => {
    render(() => CheckinPage());
    const { sheet, rest, link } = page();
    expect(sheet.type).toBe(TugSheet);
    expect(rest.type).toBe(Suspense);
    expect(sheet.key).toBe("org-1/a@b.c");
    expect(sheet.props.owner).toBe("org-1/a@b.c");
    expect(link.handle).toBe(sheet.props.handle);
    expect(link.open).toBe(false);
    expect(hooks.renders).toBe(1);
  });

  it("gives another organization or member a new sheet", () => {
    for (const next of [
      { orgId: "org-2", email: "a@b.c" },
      { orgId: "org-1", email: "d@e.f" },
    ]) {
      session.value = next;
      render(() => CheckinPage());
      expect(page().sheet.key).toBe(`${next.orgId}/${next.email}`);
      unmount();
    }
  });

  it("tells the page whether the sheet is open, and reads the machines again after a match", () => {
    render(() => CheckinPage());
    page().sheet.props.onOpenChange(true);
    flush();
    expect(page().link.open).toBe(true);
    const refresh = vi.fn();
    page().link.refresh.current = refresh;
    page().sheet.props.onMatch();
    expect(refresh).toHaveBeenCalledOnce();
    page().sheet.props.onOpenChange(false);
    flush();
    expect(page().link.open).toBe(false);
  });
});
