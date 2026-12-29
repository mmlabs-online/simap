import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";
import { ApiAccessError, type ApiFetch } from "@/lib/api/fetch";
import { apiErrorMessage } from "../copy/api";
import { pointsCopy } from "../copy/points";
import { createEventHoldApi } from "./event-hold-api";
import { EventHoldCardView, EventHoldDialog, type EventHoldState } from "./EventHoldCard";

const copy = pointsCopy.eventHold;
const noop = () => {};
const unescape = (s: string) => s.replace(/&#x27;/g, "'");
const card = (state: EventHoldState, nobody = false) =>
  unescape(
    renderToStaticMarkup(
      <EventHoldCardView
        state={state}
        nobody={nobody}
        onRetry={noop}
        onHold={noop}
        onReturn={noop}
      />,
    ),
  );
const buttons = (html: string) => [...html.matchAll(/<button[^>]*>(.*?)<\/button>/g)].length;

const HOLD = { id: "h1", heldAt: "2026-12-23T18:00:00.000Z", members: 42 };

describe("EventHoldCardView", () => {
  it("no hold: only the Hold button", () => {
    const html = card({ status: "ready", hold: null });
    expect(html).toContain(copy.notHeld);
    expect(html).toContain(copy.holdButton);
    expect(html).not.toContain(copy.returnButton);
    expect(buttons(html)).toBe(1);
  });

  it("held: the UTC+7 date, the member count and only the Return button", () => {
    const html = card({ status: "ready", hold: HOLD });
    expect(html).toContain("Held since 24 Dec 2026: 42 members.");
    expect(html).toContain(copy.returnButton);
    expect(html).not.toContain(copy.holdButton);
    expect(buttons(html)).toBe(1);
    expect(card({ status: "ready", hold: { ...HOLD, members: 1 } })).toContain(": 1 member.");
  });

  it("nobody had cookies; loading; error with Retry", () => {
    expect(card({ status: "ready", hold: null }, true)).toContain(copy.nobody);
    const loading = card({ status: "loading" });
    expect(loading).toContain('aria-busy="true"');
    expect(buttons(loading)).toBe(0);
    const error = card({ status: "error", errorCode: "unavailable" });
    expect(error).toContain(apiErrorMessage("unavailable"));
    expect(error).toContain(pointsCopy.retry);
    expect(buttons(error)).toBe(1);
  });
});

describe("EventHoldDialog", () => {
  const dialog = (kind: "hold" | "return", submitting = false) =>
    unescape(
      renderToStaticMarkup(
        <EventHoldDialog
          kind={kind}
          error={null}
          submitting={submitting}
          onClose={noop}
          onSubmit={noop}
        />,
      ),
    );

  it("shows why a hold is refused while a xì dách round is on", () => {
    const html = unescape(
      renderToStaticMarkup(
        <EventHoldDialog
          kind="hold"
          // As the card sets it after a refused hold.
          error={apiErrorMessage("xidach_running")}
          submitting={false}
          onClose={noop}
          onSubmit={noop}
        />,
      ),
    );
    expect(html).toContain(apiErrorMessage("xidach_running"));
    expect(apiErrorMessage("xidach_running")).not.toBe(apiErrorMessage("internal"));
  });

  it("texts and busy state", () => {
    expect(dialog("hold")).toContain(copy.holdDialog.body);
    expect(dialog("return")).toContain(copy.returnDialog.body);
    const busy = dialog("hold", true);
    expect(busy).toContain(copy.holdDialog.submitting);
    expect(busy.match(/disabled=""/g)).toHaveLength(2);
  });
});

describe("createEventHoldApi", () => {
  const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status });

  it("paths, methods and bodies", async () => {
    const fetcher = vi.fn<ApiFetch>(async () => json({ hold: HOLD }));
    const api = createEventHoldApi(fetcher);
    expect(await api.get()).toEqual({ ok: true, value: { hold: HOLD } });
    await api.hold("r1");
    await api.giveBack("h1");
    expect(fetcher.mock.calls.map(([path, init]) => [path, init?.method, init?.body])).toEqual([
      ["/api/admin/points/event-hold", "GET", undefined],
      ["/api/admin/points/event-hold", "POST", '{"requestId":"r1"}'],
      ["/api/admin/points/event-hold/return", "POST", '{"holdId":"h1"}'],
    ]);
  });

  it("error codes; never throws", async () => {
    const run = (fetcher: ApiFetch) => createEventHoldApi(fetcher).get();
    expect(await run(async () => json({ error: { code: "points_off" } }, 409))).toEqual({
      ok: false,
      code: "points_off",
    });
    expect(await run(async () => new Response("oops", { status: 500 }))).toEqual({
      ok: false,
      code: "internal",
    });
    expect(await run(async () => json({ hold: { id: 1 } }))).toEqual({
      ok: false,
      code: "internal",
    });
    expect(await run(async () => new Response("oops"))).toEqual({ ok: false, code: "internal" });
    expect(
      await run(async () => {
        throw new ApiAccessError("signed_out");
      }),
    ).toEqual({ ok: false, code: "unauthenticated" });
    expect(
      await run(async () => {
        throw new TypeError("network");
      }),
    ).toEqual({ ok: false, code: "unavailable" });
  });
});
