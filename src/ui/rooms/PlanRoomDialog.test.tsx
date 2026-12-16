import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { AI_IMAGE_PROMPT } from "@/lib/layout-editor/ai-dialog";
import {
  initialPlanDialog,
  type PlanDialogState,
  type PlanError,
  type PlanErrorKey,
} from "@/lib/rooms/plan-dialog";
import { layoutAiCopy } from "../copy/layout-ai";
import { planRoomCopy, planRoomErrorMessage } from "../copy/plan-room";
import { PlanRoomDialogView } from "./PlanRoomDialog";
import type { PlanRoomActions } from "./usePlanRoomDialog";

const noop = () => {};
const actions = {
  pick: noop,
  editPrompt: noop,
  editForm: noop,
  analyse: noop,
  stop: noop,
  back: noop,
  create: noop,
  close: () => true,
} as PlanRoomActions;

const XSS = "<img src=x onerror=alert(1)>";
const ESCAPED = "&lt;img src=x onerror=alert(1)&gt;";

const input = (over: Partial<PlanDialogState> = {}): PlanDialogState => ({
  ...initialPlanDialog,
  open: true,
  ...over,
});
const review = (over: Partial<PlanDialogState> = {}): PlanDialogState =>
  input({
    step: "review",
    image: { status: "ready", mime: "image/png" },
    suggestion: {
      runId: "r",
      roomId: "x",
      reason: XSS,
      sizeReason: "Fits twelve",
      adjusted: false,
    },
    form: { code: "C302", name: "Meeting", floor: "", description: "", w: "12", h: "8" },
    ...over,
  });
const render = (s: PlanDialogState, provider: "gemini" | "anthropic" | null = "anthropic") =>
  renderToStaticMarkup(
    <PlanRoomDialogView
      s={s}
      actions={actions}
      provider={provider}
      previewUrl={null}
      onClose={noop}
      onSettings={noop}
    />,
  );
const submitButton = (html: string) => /<button[^>]*type="submit"[^>]*>/.exec(html)?.[0] ?? "";

describe("PlanRoomDialog input step", () => {
  it("shows the helper naming PDF, the privacy line, the prompt prefill; Analyse disabled until an image", () => {
    const html = render(input());
    expect(html).toContain('accept="image/png,image/jpeg"');
    expect(html).toContain("PDF");
    expect(html).toContain(layoutAiCopy.image.privacy("Claude"));
    expect(html).toContain(AI_IMAGE_PROMPT);
    expect(html).toContain(planRoomCopy.analyse.submit);
    expect(submitButton(html)).toContain('disabled=""');
  });
  it("Analyse is enabled with a prepared image", () => {
    const html = render(input({ image: { status: "ready", mime: "image/png" } }));
    expect(submitButton(html)).not.toContain('disabled=""');
  });
  it("analysing: Stop waiting and the waiting text", () => {
    const html = render(
      input({ step: "analysing", image: { status: "ready", mime: "image/png" } }),
    );
    expect(html).toContain(planRoomCopy.dialog.stopWaiting);
    expect(html).toContain(planRoomCopy.analyse.waiting);
  });
});

describe("PlanRoomDialog review step", () => {
  it("shows the fields and the reasons as text", () => {
    const html = render(review());
    expect(html).toContain('value="C302"');
    expect(html).toContain('value="Meeting"');
    expect(html).toContain('value="12"');
    expect(html).toContain(ESCAPED);
    expect(html).not.toContain(XSS);
    expect(html).toContain("Fits twelve");
    expect(html).toContain(planRoomCopy.create.submit);
    expect(submitButton(html)).not.toContain('disabled=""');
  });
  it("shows Already used with aria-invalid and Create disabled", () => {
    const html = render(review({ taken: "C302" }));
    expect(html).toContain(planRoomCopy.review.codeTaken);
    expect(html).toContain('aria-invalid="true"');
    expect(html).toContain('id="plan-room-code-error"');
    expect(submitButton(html)).toContain('disabled=""');
    expect(submitButton(html)).toContain('aria-describedby="plan-room-code-error"');
  });
  it("an empty suggested code shows a hint and keeps Create disabled", () => {
    const html = render(review({ form: { ...review().form, code: "" } }));
    expect(html).toContain(planRoomCopy.review.codeEmpty);
    expect(submitButton(html)).toContain('disabled=""');
  });
  it("creating: not dismissible, Creating... label", () => {
    const html = render(review({ step: "creating" }));
    expect(html).toContain(planRoomCopy.create.submitting);
    expect(html).toMatch(/<button[^>]*disabled=""[^>]*>Cancel</);
  });
});

describe("PlanRoomDialog error alert", () => {
  const alertOf = (error: PlanError, s: PlanDialogState = input()) => render({ ...s, error });
  it("shows the copy for each error in a role=alert box", () => {
    const keys: PlanErrorKey[] = ["rate_limited", "analysis_expired", "code_taken", "network"];
    for (const key of keys) {
      const html = alertOf({ key });
      expect(html).toContain('role="alert"');
      expect(html).toContain(planRoomErrorMessage({ key }));
    }
  });
  it("prompt_invalid adds the AI's reason as text", () => {
    const html = alertOf({ key: "prompt_invalid", reason: XSS });
    expect(html).toContain(layoutAiCopy.invalidLead);
    expect(html).toContain(ESCAPED);
    expect(html).not.toContain(XSS);
  });
  it("not_configured offers the Settings button; rate_limited does not", () => {
    expect(alertOf({ key: "not_configured" })).toContain(planRoomCopy.settings);
    expect(alertOf({ key: "rate_limited" })).not.toContain(planRoomCopy.settings);
  });
});
