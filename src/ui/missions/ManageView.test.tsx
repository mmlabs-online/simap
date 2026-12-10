import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { ManageView, type ManageViewProps } from "./ManageView";
import { item } from "./fixtures";

const noop = () => {};
const base: ManageViewProps = {
  items: [],
  status: "ready",
  errorCode: null,
  hasMore: false,
  loadingMore: false,
  superAdmin: false,
  notice: null,
  live: "",
  onNew: noop,
  onEdit: noop,
  onCloseMission: noop,
  onLoadMore: noop,
  onRetry: noop,
};
const render = (p: Partial<ManageViewProps> = {}) =>
  renderToStaticMarkup(<ManageView {...base} {...p} />);
const mine = (over = {}) => item({ isMine: true, canManage: true, pendingCount: 0, ...over });

describe("ManageView", () => {
  it("shows the New mission button; empty -> the empty line", () => {
    const html = render();
    expect(html).toContain("New mission");
    expect(html).toContain("You have not created a mission yet");
  });
  it("Admin view keeps the star and has no cookie icon", () => {
    const html = render({ items: [mine()] });
    expect(html).toContain(">star<");
    expect(html).not.toContain("cookie.png");
  });
  it("open mission: Edit and Close with the title in the accessible name and a chip Open", () => {
    const html = render({ items: [mine()] });
    expect(html).toContain('aria-label="Edit Khảo sát văn hóa"');
    expect(html).toContain('aria-label="Close Khảo sát văn hóa"');
    expect(html).toContain("Open");
    expect(html).toMatch(/<h3[^>]*>Khảo sát văn hóa<\/h3>/);
  });
  it("closed mission: chip Closed, neither Edit nor Close", () => {
    const html = render({ items: [mine({ status: "closed", acceptsClaims: false })] });
    expect(html).toContain("Closed");
    expect(html).not.toContain(">Edit<");
    expect(html).not.toContain(">Close<");
  });
  it("a mission the caller cannot manage has no actions", () => {
    const html = render({ items: [mine({ canManage: false })] });
    expect(html).not.toContain(">Edit<");
  });
  it("pendingCount 3 renders '3 waiting' as text; 0 renders nothing", () => {
    expect(render({ items: [mine({ pendingCount: 3 })] })).toContain("3 waiting");
    expect(render({ items: [mine({ pendingCount: 0 })] })).not.toContain("waiting");
  });
  it("another creator's mission (Admin view) says who created it", () => {
    const html = render({ items: [mine({ isMine: false })] });
    expect(html).toContain("Created by Trần Văn Bình");
    expect(render({ items: [mine()] })).not.toContain("Created by");
  });
  it("super-admin: no New mission button, a note instead", () => {
    const html = render({ superAdmin: true });
    expect(html).not.toContain(">New mission<");
    expect(html).toContain("Super-admin accounts cannot create missions.");
  });
  it("a reload notice renders as an alert even with an empty list", () => {
    const html = render({ notice: "This mission is no longer available." });
    expect(html).toContain('role="alert"');
    expect(html).toContain("This mission is no longer available.");
  });
  it("the announcement is the polite status line", () => {
    expect(render({ items: [mine()], live: "Mission saved." })).toContain("Mission saved.");
  });

  it("a mission with waiting claims shows the collapsed Review N claims expander", () => {
    const html = render({ items: [mine({ pendingCount: 3 })] });
    expect(html).toContain("Review 3 claims");
    expect(html).toContain('aria-expanded="false"');
  });

  it("no waiting claims -> no expander; a closed mission with waiting claims keeps it", () => {
    expect(render({ items: [mine({ pendingCount: 0 })] })).not.toContain("Review");
    const closed = render({ items: [mine({ status: "closed", pendingCount: 1 })] });
    expect(closed).toContain("Review 1 claim");
  });
});
