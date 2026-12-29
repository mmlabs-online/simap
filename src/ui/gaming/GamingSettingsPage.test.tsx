import { renderToStaticMarkup } from "react-dom/server";
import { afterEach, describe, expect, it, vi } from "vitest";
import type { ApiFetch } from "@/lib/api/fetch";
import type { Tier } from "@/lib/tier";
import { ApiFetchProvider } from "../auth/api-fetch-context";
import { gamingCopy } from "../copy/gaming";
import { petBattleCopy } from "../copy/pet-battle";
import { tugSettingsCopy } from "../copy/tug";
import { xidachSettingsCopy } from "../copy/xidach";
import { SessionProvider } from "../session";
import { GamingSettingsPage } from "./GamingSettingsPage";

const render = (tier: Tier, fetcher: ApiFetch) =>
  renderToStaticMarkup(
    <SessionProvider value={{ tier, email: "a@example.invalid" }}>
      <ApiFetchProvider value={fetcher}>
        <GamingSettingsPage />
      </ApiFetchProvider>
    </SessionProvider>,
  );

describe("GamingSettingsPage", () => {
  afterEach(() => vi.unstubAllEnvs());

  it("manager and user see the no-access message and never call the API", () => {
    const fetcher = vi.fn() as unknown as ApiFetch;
    for (const tier of ["manager", "user"] as const) {
      const html = render(tier, fetcher);
      expect(html).toContain(gamingCopy.noAccess);
      expect(html).not.toContain("<form");
    }
    expect(fetcher).not.toHaveBeenCalled();
  });
  it("admin starts in the loading state with no form", () => {
    const html = render("admin", vi.fn() as unknown as ApiFetch);
    expect(html).toContain('aria-busy="true"');
    expect(html).not.toContain(gamingCopy.noAccess);
  });

  it("admin sees the Pet battles section in development, production and test", () => {
    const fetcher = vi.fn() as unknown as ApiFetch;
    for (const mode of ["development", "production", "test"]) {
      vi.stubEnv("NODE_ENV", mode);
      expect(render("admin", fetcher)).toContain(petBattleCopy.loading);
    }
  });
  it("admin sees the Xì dách section in development, production and test", () => {
    const fetcher = vi.fn() as unknown as ApiFetch;
    for (const mode of ["development", "production", "test"]) {
      vi.stubEnv("NODE_ENV", mode);
      expect(render("admin", fetcher)).toContain(xidachSettingsCopy.loading);
    }
  });
  it("admin sees no Tug-of-war section until the game is complete", () => {
    const fetcher = vi.fn() as unknown as ApiFetch;
    for (const mode of ["development", "production", "test"]) {
      vi.stubEnv("NODE_ENV", mode);
      const html = render("admin", fetcher);
      expect(html).not.toContain(tugSettingsCopy.title);
      expect(html).not.toContain(tugSettingsCopy.loading);
    }
  });
  it("manager and user make no request in any mode", () => {
    const fetcher = vi.fn() as unknown as ApiFetch;
    for (const mode of ["development", "production", "test"]) {
      vi.stubEnv("NODE_ENV", mode);
      for (const tier of ["manager", "user"] as const) {
        const html = render(tier, fetcher);
        expect(html).not.toContain(petBattleCopy.loading);
        expect(html).not.toContain(xidachSettingsCopy.loading);
      }
    }
    expect(fetcher).not.toHaveBeenCalled();
  });
});
