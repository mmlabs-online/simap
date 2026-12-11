import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";
import type { MemberAnnouncement } from "@/lib/announcements/types";
import { ApiFetchProvider } from "../auth/api-fetch-context";
import { SessionProvider } from "../session";
import {
  AnnouncementsProvider,
  useAnnouncements,
  whatsNewCloseAction,
} from "./AnnouncementsProvider";

vi.mock("../auth/runtime", () => ({
  getAuthRuntime: () => ({ store: { accountId: () => "acc" } }),
}));

const A: MemberAnnouncement = {
  id: "0190a000-0000-7000-8000-000000000001",
  title: "Big news",
  versionLabel: "v2",
  body: "intro\n- one\nlast line",
  publishedAt: "2026-12-10T00:00:00.000000Z",
  closed: false,
};

function OpenFlag() {
  return <i data-open={String(useAnnouncements().whatsNewOpen)} />;
}

const render = (announcement: MemberAnnouncement | null | undefined) =>
  renderToStaticMarkup(
    <SessionProvider
      value={{ tier: "user", email: "a@example.invalid", orgId: "o1", announcement }}
    >
      <ApiFetchProvider value={(async () => new Response("{}")) as typeof fetch}>
        <AnnouncementsProvider>
          <p>child</p>
          <OpenFlag />
        </AnnouncementsProvider>
      </ApiFetchProvider>
    </SessionProvider>,
  );

describe("AnnouncementsProvider", () => {
  it("page load with an unclosed announcement renders it in a modal What's new dialog, not a strip", () => {
    const html = render(A);
    expect(html).toContain("<dialog");
    const id = /aria-labelledby="([^"]+)"/.exec(html)![1];
    expect(html).toMatch(
      new RegExp(`<h2 id="${id}"[^>]*>Big <span class="aw-serif">news</span></h2>`),
    );
    expect(html).toContain("What&#x27;s new");
    expect(html).toContain(">v2<");
    expect(html).toContain(">last line<");
    expect(html).not.toContain('data-slot="announcement-banner"');
    expect(html).not.toContain("<section");
  });

  it("a closed announcement, none or no field renders no dialog", () => {
    expect(render({ ...A, closed: true })).not.toContain("<dialog");
    expect(render(null)).not.toContain("<dialog");
    expect(render(undefined)).not.toContain("<dialog");
  });
});

describe("whatsNewOpen", () => {
  it("is true while the auto popup is open and false when nothing is open", () => {
    expect(render(A)).toContain('data-open="true"');
    expect(render(null)).toContain('data-open="false"');
    expect(render({ ...A, closed: true })).toContain('data-open="false"');
  });
});

describe("whatsNewCloseAction", () => {
  it("the auto popup stores the close; the help dialog does not and returns focus to the help button", () => {
    expect(whatsNewCloseAction({ popupOpen: true })).toEqual({
      storeClose: true,
      focus: "restore",
    });
    expect(whatsNewCloseAction({ popupOpen: false })).toEqual({ storeClose: false, focus: "help" });
  });
});
