import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { LotteryDialog } from "./LotteryDialog";

/** Captured before SIM-310 added `chrome`: the other games' dialogs must not change. */
const DEFAULT =
  '<dialog aria-labelledby="_R_0_" class="m-auto max-h-[calc(100dvh_-_2*var(--space-5))] w-[calc(100%_-_2*var(--space-5))] max-w-md overflow-hidden rounded-2xl bg-surface p-0 text-text-primary shadow-dialog" style="animation:popin var(--duration-ui) ease-out"><div class="flex max-h-[inherit] flex-col "><div class="flex flex-none items-center justify-between gap-2 px-6 pt-4 pb-2"><h2 id="_R_0_" class="text-subtitle text-text-primary">Title</h2><button type="button" aria-label="Close" title="Close" class="state-layer inline-flex size-control flex-none items-center justify-center rounded-lg cursor-pointer transition-[color,background-color,border-color,box-shadow,transform] duration-(--duration-ui) ease-out enabled:active:scale-95 disabled:cursor-not-allowed disabled:text-disabled-fg disabled:shadow-none text-text-secondary enabled:hover:bg-canvas enabled:hover:text-text-primary "><span class="i " style="font-size:22px" aria-hidden="true">close</span></button></div><div class="flex min-h-0 flex-1 flex-col gap-4 overflow-y-auto px-6 pb-6 "><p>body</p></div><div class="flex flex-none flex-col gap-2 border-t border-border px-6 py-4"><p>foot</p></div></div></dialog>';

const render = (chrome?: Parameters<typeof LotteryDialog>[0]["chrome"]) =>
  renderToStaticMarkup(
    <LotteryDialog open title="Title" onClose={() => {}} footer={<p>foot</p>} chrome={chrome}>
      <p>body</p>
    </LotteryDialog>,
  ).replace(/_R_\w*?_/g, "_R_0_");

describe("LotteryDialog markup", () => {
  it("without `chrome` is the markup of before", () => {
    expect(render()).toBe(DEFAULT);
  });

  it("with `chrome` keeps the name of the dialog, unseen behind a visible line", () => {
    const html = render({ className: "felt", closeClassName: "ink", lead: <p>lead</p> });
    expect(html).toContain('aria-labelledby="_R_0_"');
    expect(html).toContain('<h2 id="_R_0_" class="sr-only">Title</h2>');
    expect(html).toContain("<p>lead</p>");
    expect(html).toContain('class="felt"');
  });
});
