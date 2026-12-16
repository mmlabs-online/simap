import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import {
  AI_ERROR_KEYS,
  initialAiDialog,
  type AiDialogState,
  type AiErrorKey,
  type AiOption,
  type AiStep,
} from "@/lib/layout-editor/ai-dialog";
import { layoutAiCopy } from "../copy/layout-ai";
import { LayoutAiDialog } from "./LayoutAiDialog";
import type { LayoutAiActions } from "./useLayoutAiRun";

const copy = layoutAiCopy;
const noop = () => {};
const actions = {
  open: noop,
  resume: noop,
  close: noop,
  stop: noop,
  editPrompt: noop,
  toggleImage: noop,
  editSize: noop,
  useMin: noop,
  changePrompt: noop,
  submitPrompt: noop,
  confirm: noop,
  draw: noop,
  select: noop,
  reload: noop,
} as LayoutAiActions;

const XSS = "<img src=x onerror=alert(1)>";
const ESCAPED = "&lt;img src=x onerror=alert(1)&gt;";

const option = (
  over: Partial<AiOption> = {},
  notes: Partial<AiOption["notes"]> = {},
): AiOption => ({
  runId: "r",
  summary: "Phòng họp 12 chỗ",
  draft: null as never,
  notes: {
    reused: 2,
    newSeats: 0,
    removed: 0,
    unplaced: 0,
    dropped: 0,
    droppedRefs: [],
    tooFewDesks: false,
    wallsMissing: false,
    ...notes,
  },
  repairRounds: 0,
  degraded: null,
  ...over,
});

const state = (step: AiStep, over: Partial<AiDialogState> = {}): AiDialogState => ({
  ...initialAiDialog,
  open: true,
  step,
  prompt: "phòng họp 12 chỗ",
  runId: "run",
  suggestion: { reason: "Fits twelve", sizeReason: "Room for tables", adjusted: false },
  room: { w: 10, h: 8, minW: 4, minH: 4, layoutVersion: 3 },
  size: { w: "12", h: "9" },
  options: step === "result" ? [option()] : [],
  ...over,
});

const render = (s: AiDialogState, waitPhase: 0 | 1 | 2 = 0) =>
  renderToStaticMarkup(
    <LayoutAiDialog
      s={s}
      waitPhase={waitPhase}
      actions={actions}
      onReload={noop}
      onSettings={noop}
    />,
  );
const esc = (t: string) => t.replace(/'/g, "&#x27;");
const button = (html: string, label: string) =>
  new RegExp(`<button[^>]*>${label.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}</button>`).exec(
    html,
  )?.[0];
const STEPS: AiStep[] = ["prompt", "sizing", "size", "confirming", "ready", "drawing", "result"];

describe("LayoutAiDialog", () => {
  it("closed state renders nothing", () => {
    expect(render({ ...initialAiDialog })).toBe("");
  });

  it("prompt step: title, label, counter, disabled submit when empty, Close", () => {
    const html = render(state("prompt", { prompt: "" }));
    expect(html).toContain(copy.dialog.title);
    expect(html).toContain(copy.prompt.label);
    expect(html).toContain(copy.prompt.counter(0));
    expect(button(html, copy.prompt.check)).toContain('disabled=""');
    expect(button(html, copy.dialog.close)).not.toContain('disabled=""');
    expect(button(render(state("prompt")), copy.prompt.check)).not.toContain('disabled=""');
  });

  it("prompt at the limit shows Limit reached; over the limit disables submit", () => {
    const at = render(state("prompt", { prompt: "a".repeat(2000) }));
    expect(at).toContain(copy.prompt.limit);
    expect(button(at, copy.prompt.check)).not.toContain('disabled=""');
    const over = render(state("prompt", { prompt: "a".repeat(2001) }));
    expect(button(over, copy.prompt.check)).toContain('disabled=""');
  });

  it("prompt_invalid: alert holds the lead line and the quoted reason", () => {
    const html = render(
      state("prompt", { error: { key: "prompt_invalid", reason: "Not a room" } }),
    );
    const alert = /<div[^>]*role="alert"[^>]*>.*?<\/div>/s.exec(html)?.[0] ?? "";
    expect(alert).toContain(copy.errors.prompt_invalid);
    expect(alert).toContain(copy.invalidLead);
    expect(alert).toContain("Not a room");
  });

  it("sizing: Checking..., Stop waiting enabled", () => {
    const html = render(state("sizing", { token: 1 }));
    expect(html).toContain(copy.prompt.checking);
    expect(button(html, copy.dialog.stopWaiting)).not.toContain('disabled=""');
  });

  it("size step: tiles, reasons, Now, inputs, notes, change description", () => {
    const html = render(state("size"));
    expect(html).toContain(copy.size.preview(12, 9));
    expect(html).toContain("Fits twelve");
    expect(html).toContain("Room for tables");
    expect(html).toContain(copy.size.now(10, 8));
    expect(html).toContain('value="12"');
    expect(html).toContain('value="9"');
    expect(html).toContain(copy.size.saveNote);
    expect(html).toContain(copy.size.changePrompt);
    expect(html).not.toContain(copy.size.adjusted);
    const adj = render(
      state("size", { suggestion: { reason: "a", sizeReason: "b", adjusted: true } }),
    );
    expect(adj).toContain(copy.size.adjusted);
  });

  it("size field errors disable submit and show the text", () => {
    for (const [w, text] of [
      ["1.5", copy.size.fieldErrors.not_integer],
      ["2", copy.size.fieldErrors.below_min],
      ["65", copy.size.fieldErrors.above_max],
    ] as const) {
      const html = render(state("size", { size: { w, h: "8" } }));
      expect(html).toContain(text);
      expect(button(html, copy.size.confirm)).toContain('disabled=""');
      expect(button(html, copy.size.confirm)).toContain('aria-describedby="layout-ai-size-error"');
    }
    expect(button(render(state("size")), copy.size.confirm)).not.toContain('disabled=""');
  });

  it("out_of_bounds: minimum text and the Use W x H button", () => {
    const html = render(state("size", { error: { key: "out_of_bounds", min: { w: 9, h: 7 } } }));
    expect(html).toContain(copy.size.minimum(9, 7));
    expect(button(html, copy.useMin(9, 7))).toBeDefined();
  });

  it("confirming: Saving size..., Cancel disabled", () => {
    const html = render(state("confirming", { token: 1 }));
    expect(html).toContain(copy.size.confirming);
    expect(button(html, copy.dialog.close)).toContain('disabled=""');
  });

  it("ready: saved size and Draw layout", () => {
    const html = render(state("ready"));
    expect(html).toContain(copy.ready.saved(10, 8));
    expect(button(html, copy.ready.draw)).not.toContain('disabled=""');
  });

  it("drawing: waiting line per phase, patience, background hint from phase 1", () => {
    const [a, b, c] = ([0, 1, 2] as const).map((p) => render(state("drawing", { token: 1 }), p));
    expect(a).toContain(copy.ready.waiting[0]);
    expect(b).toContain(copy.ready.waiting[1]);
    expect(c).toContain(copy.ready.waiting[2]);
    for (const html of [a, b, c]) expect(html).toContain(copy.ready.patience);
    expect(a).not.toContain(copy.ready.background);
    expect(b).toContain(copy.ready.background);
    expect(c).toContain(copy.ready.background);
    expect(button(a, copy.dialog.stopWaiting)).not.toContain('disabled=""');
  });

  it("one role=status region in every step", () => {
    for (const step of STEPS) {
      const html = render(state(step, step === "sizing" || step === "drawing" ? { token: 1 } : {}));
      expect(html.match(/role="status"/g), step).toHaveLength(1);
    }
  });

  it("result step: summary, Another option, Done, hint, switcher, active option", () => {
    const s = state("result", { options: [option(), option(), option()], active: 1 });
    const html = render(s);
    expect(html).toContain("Phòng họp 12 chỗ");
    expect(button(html, copy.result.another) ?? html).toContain(copy.result.another);
    expect(button(html, copy.dialog.done)).toBeDefined();
    expect(html).toContain(copy.result.undoHint);
    expect(html).toContain("<ul");
    for (let i = 1; i <= 3; i++) expect(html).toContain(copy.result.option(i, 3));
    expect(html.match(/aria-pressed="true"/g)).toHaveLength(1);
    expect(html.match(/aria-pressed="false"/g)).toHaveLength(2);
    expect(html).toContain(copy.result.showing(2, 3));
  });

  it("result with notes: counts, dropped with more, too few desks, walls, degraded", () => {
    const notes = {
      unplaced: 2,
      removed: 1,
      newSeats: 3,
      dropped: 7,
      droppedRefs: ["a1", "a2", "a3", "a4", "a5"],
      tooFewDesks: true,
      wallsMissing: true,
    };
    for (const degraded of ["deadline", "repair_failed", "lease_lost"] as const) {
      const html = render(state("result", { options: [option({ degraded }, notes)] }));
      expect(html).toContain(copy.result.tray(2));
      expect(html).toContain(copy.result.removed(1));
      expect(html).toContain(copy.result.newSeats(3));
      expect(html).toContain(copy.result.dropped(7, notes.droppedRefs));
      expect(html).toContain("and 2 more");
      expect(html).toContain(copy.result.tooFewDesks);
      expect(html).toContain(copy.result.wallsMissing);
      expect(html).toContain(copy.result.degraded[degraded]);
    }
  });

  it("reloadable errors show Reload room and disable submit", () => {
    for (const key of [
      "layout_stale",
      "size_unknown",
      "size_saved_reload_failed",
      "seats_changed",
      "room_occupied",
    ] as const) {
      const html = render(state("ready", { error: { key } }));
      expect(button(html, copy.reload), key).toBeDefined();
      expect(button(html, copy.ready.draw), key).toContain('disabled=""');
    }
  });

  it("settings errors show the Settings link", () => {
    for (const key of ["key_invalid", "not_configured", "invalid_model"] as const) {
      expect(render(state("ready", { error: { key } }))).toContain(copy.button.settingsLink);
    }
    expect(render(state("ready", { error: { key: "quota" } }))).not.toContain(
      copy.button.settingsLink,
    );
  });

  it("every error key renders its copy in the alert block", () => {
    for (const key of AI_ERROR_KEYS as readonly AiErrorKey[]) {
      const html = render(state("ready", { error: { key } }));
      const alert = /<div[^>]*role="alert"[^>]*>.*$/s.exec(html)?.[0] ?? "";
      expect(alert, key).toContain(esc(copy.errors[key]));
    }
  });

  it("B-7 escapes model text and keeps it out of attributes", () => {
    const html = [
      render(state("prompt", { error: { key: "prompt_invalid", reason: XSS } })),
      render(state("size", { suggestion: { reason: XSS, sizeReason: XSS, adjusted: false } })),
      render(
        state("result", {
          options: [option({ summary: XSS }, { dropped: 1, droppedRefs: [XSS] })],
        }),
      ),
    ];
    for (const h of html) {
      expect(h).toContain(ESCAPED);
      expect(h).not.toContain("<img");
      expect(h).not.toMatch(/(aria-label|title)="[^"]*onerror/);
    }
  });

  it("Vietnamese text is kept", () => {
    const html = render(
      state("result", { options: [option({}, { dropped: 1, droppedRefs: ["Phòng-A-01"] })] }),
    );
    expect(html).toContain("Phòng họp 12 chỗ");
    expect(html).toContain("Phòng-A-01");
    expect(render(state("prompt"))).toContain("phòng họp 12 chỗ");
  });
});

describe("floor plan image option", () => {
  const withImage = (over: Partial<AiDialogState> = {}) =>
    state("prompt", { image: { version: 2 }, useImage: true, ...over });
  const renderWith = (s: AiDialogState, provider: "anthropic" | "gemini" | null) =>
    renderToStaticMarkup(
      <LayoutAiDialog
        s={s}
        waitPhase={0}
        actions={actions}
        onReload={noop}
        onSettings={noop}
        provider={provider}
        imagePreviewUrl="blob:plan"
      />,
    );

  it("shows the preview, a checked box and the provider line", () => {
    const claude = renderWith(withImage(), "anthropic");
    expect(claude).toContain('src="blob:plan"');
    expect(claude).toContain(copy.image.alt);
    expect(claude).toContain(copy.image.use);
    expect(claude).toMatch(/type="checkbox"[^>]*checked/);
    expect(claude).toContain(copy.image.privacy("Claude"));
    expect(renderWith(withImage(), "gemini")).toContain(copy.image.privacy("Gemini"));
  });

  it("is hidden without an image, and after the prompt step", () => {
    expect(renderWith(state("prompt"), "anthropic")).not.toContain(copy.image.use);
    expect(renderWith(withImage({ step: "size" }), "anthropic")).not.toContain(copy.image.use);
  });

  it("without an image shows the add control only when upload is available", () => {
    const html = (extra: Partial<React.ComponentProps<typeof LayoutAiDialog>>) =>
      renderToStaticMarkup(
        <LayoutAiDialog
          s={state("prompt")}
          waitPhase={0}
          actions={actions}
          onReload={noop}
          onSettings={noop}
          {...extra}
        />,
      );
    const on = html({ onUploadPlan: noop });
    expect(on).toContain(copy.image.add);
    expect(on).toContain('accept="image/png,image/jpeg"');
    expect(on).not.toMatch(/type="file"[^>]*disabled/);
    expect(html({})).not.toContain(copy.image.add);
    const busy = html({ onUploadPlan: noop, uploadBusy: true, uploadError: "Too big" });
    expect(busy).toMatch(/type="file"[^>]*disabled/);
    expect(busy).toContain(copy.image.adding);
    expect(busy).toContain("Too big");
    expect(renderWith(withImage(), "anthropic")).not.toContain(copy.image.add);
  });

  it("disables the box while sizing and renders the prefilled prompt", () => {
    const html = renderWith(withImage({ step: "sizing", prompt: "Lay out it" }), "gemini");
    expect(html).toMatch(/type="checkbox"[^>]*disabled/);
    expect(html).toContain("Lay out it");
  });

  it("plan_image_changed shows the message and Reload room; image_unsupported shows the Settings button", () => {
    const changed = render(withImage({ error: { key: "plan_image_changed" } }));
    expect(changed).toContain(copy.errors.plan_image_changed);
    expect(changed).toContain(copy.reload);
    const unsupported = render(withImage({ error: { key: "image_unsupported" } }));
    expect(unsupported).toContain("could not use the floor plan image");
    expect(unsupported).toContain(copy.button.settingsLink);
    expect(unsupported).not.toContain(copy.reload);
  });
});
