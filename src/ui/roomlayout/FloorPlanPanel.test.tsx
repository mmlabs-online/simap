import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { planImageCopy } from "../copy/plan-image";
import { FloorPlanPanel } from "./FloorPlanPanel";

const noop = () => {};
const meta = { width: 800, height: 600, opacity: 40, version: 1 };
const html = (over: Partial<Parameters<typeof FloorPlanPanel>[0]> = {}) =>
  renderToStaticMarkup(
    <FloorPlanPanel
      meta={null}
      image={{ status: "none", retry: noop }}
      shown
      opacity={40}
      busy={null}
      error={null}
      notice={null}
      confirmRemove={false}
      onPick={noop}
      onOpacity={noop}
      onAskRemove={noop}
      onCancelRemove={noop}
      onRemove={noop}
      {...over}
    />,
  );
const withImage = (over: Partial<Parameters<typeof FloorPlanPanel>[0]> = {}) =>
  html({ meta, image: { status: "ready", retry: noop }, ...over });

describe("FloorPlanPanel", () => {
  it('empty state shows "No floor plan yet.", Upload, helper with the PDF line, input accept="image/png,image/jpeg"', () => {
    const h = html();
    expect(h).toContain("No floor plan yet.");
    expect(h).toContain(planImageCopy.upload);
    expect(h).toContain("PDF plan to PNG or JPEG first");
    expect(h).toContain('accept="image/png,image/jpeg"');
    expect(h).not.toContain(planImageCopy.remove);
    expect(h).not.toContain('type="range"');
  });
  it('with image: size line, Replace, Remove, range min 0 max 100 step 10 with aria-valuetext "40 %"', () => {
    const h = withImage();
    expect(h).toContain("800 × 600 px");
    expect(h).toContain(planImageCopy.replace);
    expect(h).toContain(planImageCopy.remove);
    expect(h).toContain('min="0"');
    expect(h).toContain('max="100"');
    expect(h).toContain('step="10"');
    expect(h).toContain('aria-valuetext="40 %"');
  });
  it("busy state sets aria-busy and disables the controls; error code renders role=alert with plan copy", () => {
    const h = withImage({ busy: "upload", error: planImageCopy.errors.image_too_large });
    expect(h).toContain('aria-busy="true"');
    expect(h).toContain(planImageCopy.uploading);
    expect(h.match(/disabled=""/g)!.length).toBeGreaterThanOrEqual(4);
    expect(h).toContain(`role="alert"`);
    expect(h).toContain(planImageCopy.errors.image_too_large);
  });
  it('load error shows "Floor plan could not be loaded" (role=status) and Retry; range disabled while hidden', () => {
    const h = html({ meta, image: { status: "error", retry: noop } });
    expect(h).toContain("Floor plan could not be loaded");
    expect(h).toContain(planImageCopy.retry);
    const range = withImage({ shown: false }).match(/<input[^>]*type="range"[^>]*>/)![0];
    expect(range).toContain('disabled=""');
    expect(withImage().match(/<input[^>]*type="range"[^>]*>/)![0]).not.toContain('disabled=""');
  });
});
