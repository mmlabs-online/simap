import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { pushCopy } from "../copy/push";
import { ChatPushHintView } from "./ChatPushHintView";

const html = renderToStaticMarkup(<ChatPushHintView onDismiss={() => {}} />);

describe("ChatPushHintView", () => {
  it("renders text, the Profile link and a type=button dismiss", () => {
    expect(html).toContain(pushCopy.hint.text);
    expect(html).toContain('href="/portal?tab=profile"');
    expect(html).toContain(pushCopy.hint.link);
    expect(html).toMatch(/<button[^>]*type="button"[^>]*>Not now<\/button>/);
  });
  it("is an aside with a label and no alert or status role", () => {
    expect(html).toMatch(/^<aside[^>]*aria-label="Push notifications tip"/);
    expect(html).not.toContain('role="alert"');
    expect(html).not.toContain('role="status"');
  });
});
