import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";
import type { ApiFetch } from "@/lib/api/fetch";
import type { Tier } from "@/lib/tier";
import { ApiFetchProvider } from "../auth/api-fetch-context";
import { maintenanceCopy } from "../copy/maintenance";
import { SessionProvider } from "../session";
import { MaintenanceSettingsPage } from "./MaintenanceSettingsPage";

describe("MaintenanceSettingsPage access", () => {
  it("Manager, User and signed out get the no-access text and no fetch", () => {
    for (const tier of ["manager", "user", null] as (Tier | null)[]) {
      const fetcher = vi.fn();
      const html = renderToStaticMarkup(
        <SessionProvider value={tier ? { tier, email: "a@example.invalid" } : null}>
          <ApiFetchProvider value={fetcher as unknown as ApiFetch}>
            <MaintenanceSettingsPage />
          </ApiFetchProvider>
        </SessionProvider>,
      );
      expect(html).toContain(maintenanceCopy.noAccess);
      expect(html).not.toContain("<button");
      expect(fetcher).not.toHaveBeenCalled();
    }
  });
});
