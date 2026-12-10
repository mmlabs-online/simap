import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";
import type { ApiFetch } from "@/lib/api/fetch";
import type { Tier } from "@/lib/tier";
import { ApiFetchProvider } from "../auth/api-fetch-context";
import { announcementsCopy } from "../copy/announcements";
import { SessionProvider } from "../session";
import { AnnouncementsPage } from "./AnnouncementsPage";

const render = (tier: Tier, fetcher: ApiFetch) =>
  renderToStaticMarkup(
    <SessionProvider value={{ tier, email: "a@example.invalid" }}>
      <ApiFetchProvider value={fetcher}>
        <AnnouncementsPage />
      </ApiFetchProvider>
    </SessionProvider>,
  );

describe("AnnouncementsPage", () => {
  it("manager and user see the no-access message and never call the API", () => {
    const fetcher = vi.fn() as unknown as ApiFetch;
    for (const tier of ["manager", "user"] as const) {
      const html = render(tier, fetcher);
      expect(html).toContain(announcementsCopy.admin.noAccess);
      expect(html).not.toContain("<form");
    }
    expect(fetcher).not.toHaveBeenCalled();
  });
  it("admin starts in the loading state", () => {
    const html = render("admin", vi.fn() as unknown as ApiFetch);
    expect(html).toContain('aria-busy="true"');
    expect(html).not.toContain(announcementsCopy.admin.noAccess);
  });
});
