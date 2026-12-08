import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { PRESENCE_STATUSES } from "@/lib/presence/status";
import { PILL_H } from "@/lib/sprites/tag-layout";
import { StatusPill } from "./StatusPill";

const html = (props: Partial<Parameters<typeof StatusPill>[0]> = {}) =>
  renderToStaticMarkup(<StatusPill status="need_help" left={4} top={6} width={90} {...props} />);

describe("StatusPill", () => {
  it("renders icon + lower-case label in the status tone with white text", () => {
    const tones = {
      busy: "bg-status-busy",
      in_call: "bg-status-call",
      chill: "bg-status-chill",
      need_help: "bg-status-help",
    };
    const labels = { busy: "busy", in_call: "in call", chill: "chill", need_help: "need help" };
    for (const k of PRESENCE_STATUSES) {
      const h = html({ status: k });
      expect(h).toContain(tones[k]);
      expect(h).toContain("text-on-action");
      expect(h).toContain(`data-status-icon="${k}"`);
      expect(h).toContain(`>${labels[k]}</span>`);
    }
  });
  it("compact renders the icon only", () => {
    const h = html({ compact: true, width: 28 });
    expect(h).toContain("data-status-icon");
    expect(h).not.toContain("need help");
    expect(h).toContain("data-compact");
  });
  it("aria-hidden, pointer-events-none, height PILL_H, placed at left/top/width", () => {
    const h = html();
    expect(h).toContain('aria-hidden="true"');
    expect(h).toContain("pointer-events-none");
    expect(h).toContain(`left:4px;top:6px;width:90px;height:${PILL_H}px`);
  });
});
