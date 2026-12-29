import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { roomlayoutCopy } from "@/ui/copy/roomlayout";
import { DEMO_FIXTURE_MARKER } from "./fixture";
import { RoomMapDemo } from "./RoomMapDemo";

// BUG-040: nothing is mocked here, so a missing `ApiFetchProvider` around the real map shows up.
describe("dev room map demo", () => {
  it("server-renders without a signed-in provider", () => {
    const html = renderToStaticMarkup(<RoomMapDemo />);
    expect(html).toContain(`data-demo-fixture="${DEMO_FIXTURE_MARKER}"`);
    expect(html).toContain(roomlayoutCopy.loading);
  });
});
