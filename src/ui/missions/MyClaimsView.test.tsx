import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import type { MyClaim } from "@/lib/points/missions";
import { MyClaimsView, type MyClaimsViewProps } from "./MyClaimsView";
import { myClaim } from "./fixtures";

const render = (items: MyClaim[], over: Partial<MyClaimsViewProps> = {}) =>
  renderToStaticMarkup(
    <MyClaimsView
      items={items}
      status="ready"
      errorCode={null}
      hasMore={false}
      loadingMore={false}
      busyIds={new Set()}
      errors={{}}
      onLoadMore={() => {}}
      onRetry={() => {}}
      onWithdraw={() => {}}
      {...over}
    />,
  );

describe("MyClaimsView", () => {
  it("rows in the given order; status chip text; Withdraw only on pending", () => {
    const html = render([
      myClaim({ id: "a", status: "pending", mission: { ...myClaim().mission, title: "Một" } }),
      myClaim({ id: "b", status: "approved", mission: { ...myClaim().mission, title: "Hai" } }),
    ]);
    expect(html.indexOf("Một")).toBeLessThan(html.indexOf("Hai"));
    expect(html).toContain("Pending");
    expect(html).toContain("Approved");
    expect(html.match(/Withdraw</g)).toHaveLength(1);
  });

  it("the reward shows the cookie icon beside the amount", () => {
    const html = render([myClaim()]);
    expect(html).toMatch(/<img[^>]*src="\/sprites\/cookie\.png"[^>]*width="16"/);
    expect(html).toMatch(/\+\d+ cookies?</);
  });

  it("withdrawn claim shows Withdrawn, no Withdraw button", () => {
    const html = render([myClaim({ status: "withdrawn" })]);
    expect(html).toContain("Withdrawn");
    expect(html).not.toContain("Withdraw<");
  });

  it("note shown for approved and rejected only; decision date shown when decided", () => {
    const decided = { note: "Cảm ơn bạn", decidedAt: "2026-12-10T03:00:00Z" };
    expect(render([myClaim({ status: "approved", ...decided })])).toContain("Note: Cảm ơn bạn");
    expect(render([myClaim({ status: "rejected", ...decided })])).toContain("Decided 10 Dec 2026");
    expect(render([myClaim({ status: "pending", note: "x" })])).not.toContain("Note:");
  });

  it("empty text; Load more when hasMore; error state", () => {
    expect(render([])).toContain("You have not claimed any mission yet");
    expect(render([myClaim()], { hasMore: true })).toContain("Load more");
    expect(render([myClaim()])).not.toContain("Load more");
    const err = render([], { status: "error", errorCode: "internal" });
    expect(err).toContain('role="alert"');
  });

  it("a row error and a busy row", () => {
    const html = render([myClaim()], {
      errors: { [myClaim().id]: "Gone" },
      busyIds: new Set([myClaim().id]),
    });
    expect(html).toContain("Gone");
    expect(html).toContain("Withdrawing…");
  });
});
