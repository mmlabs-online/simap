import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { MissionNotice } from "./MissionNotice";
import { MyClaimsView } from "./MyClaimsView";

describe("MissionNotice", () => {
  it("renders a focusable role=alert line, nothing when null", () => {
    const html = renderToStaticMarkup(
      <MissionNotice text="This mission is no longer available." />,
    );
    expect(html).toContain('role="alert"');
    expect(html).toContain('tabindex="-1"');
    expect(html).toContain("This mission is no longer available.");
    expect(renderToStaticMarkup(<MissionNotice text={null} />)).toBe("");
  });
  it("My claims shows the notice above the list even when the list is empty", () => {
    const html = renderToStaticMarkup(
      <MyClaimsView
        items={[]}
        status="ready"
        errorCode={null}
        hasMore={false}
        loadingMore={false}
        busyIds={new Set()}
        errors={{}}
        notice="Gone."
        onLoadMore={() => {}}
        onRetry={() => {}}
        onWithdraw={() => {}}
      />,
    );
    expect(html).toContain("Gone.");
  });
});
