import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { createPostTokenSource } from "@/lib/chat/post-token";
import { apiErrorMessage } from "../copy/api";
import { chatCopy } from "../copy/chat";
import { checkinPopupCopy } from "../copy/checkin-popup";
import { ChatComposer, type ChatComposerProps } from "./ChatComposer";

const render = (over: Partial<ChatComposerProps> = {}) =>
  renderToStaticMarkup(
    <ChatComposer
      mode="compose"
      draft=""
      setDraft={() => {}}
      sending={false}
      errorCode={null}
      lockedUntil={null}
      send={() => {}}
      {...over}
    />,
  );
const sendDisabled = (html: string) => /<button[^>]*disabled=""[^>]*>(Send|Sending)</.test(html);

describe("ChatComposer compose", () => {
  it("field and Send share one row; textarea has rows=1", () => {
    const html = render({ draft: "hi" });
    expect(html).toMatch(
      /<div class="flex items-end[^"]*"><textarea[^>]*rows="1"[\s\S]*?<\/textarea><button type="button"[^>]*aria-label="Insert emoji"[\s\S]*?<\/button><button type="submit"[\s\S]*?<\/button><\/div>/,
    );
  });
  it("the second row is not rendered when empty (no counter, no lock, no Check in)", () => {
    const html = render({ draft: "" });
    expect(html).not.toContain('class="flex items-center gap-2"');
  });
  it("has a labelled 16 px textarea with a send key hint, no maxlength, and a Send button", () => {
    const html = render({ draft: "hi" });
    expect(html).toContain(`>${chatCopy.composerLabel}</label>`);
    expect(html).toContain('enterKeyHint="send"');
    expect(html).toContain("text-base");
    expect(html).not.toContain("maxLength");
    expect(html).not.toContain("maxlength");
    expect(html).toContain(">Send</button>");
    expect(sendDisabled(html)).toBe(false);
    expect(sendDisabled(render())).toBe(true);
  });
  it("shows the counter from 400, flags over-limit and disables Send", () => {
    expect(render({ draft: "a".repeat(399) })).not.toContain("399 / 500");
    expect(render({ draft: "a".repeat(450) })).toContain("450 / 500");
    const over = render({ draft: "a".repeat(501) });
    expect(over).toContain("501 / 500");
    expect(over).toContain("text-danger");
    expect(over).toContain(chatCopy.overLimitSr(500));
    expect(sendDisabled(over)).toBe(true);
  });
  it.each(["invalid_message", "not_checked_in_here", "too_many_messages"])(
    "error %s is an alert with the api copy",
    (code) => {
      const html = render({ draft: "hi", errorCode: code });
      expect(html).toMatch(/role="alert"[^>]*>/);
      expect(html).toContain(apiErrorMessage(code));
    },
  );
  it("locked shows the countdown and disables Send; the draft stays", () => {
    const html = render({ draft: "keep me", lockedUntil: Date.now() + 6500 });
    expect(html).toContain(chatCopy.retryIn(7));
    expect(sendDisabled(html)).toBe(true);
    expect(html).toContain("keep me</textarea>");
  });
  it("sending disables Send but not the textarea", () => {
    const html = render({ draft: "hi", sending: true });
    expect(sendDisabled(html)).toBe(true);
    expect(html).not.toMatch(/<textarea[^>]*disabled=""/);
  });
});

describe("ChatComposer emoji button", () => {
  it("emoji button has aria-label, aria-haspopup, aria-expanded=false", () => {
    const html = render({ draft: "hi" });
    expect(html).toContain(`aria-label="${chatCopy.emojiButton}"`);
    expect(html).toContain('aria-haspopup="dialog"');
    expect(html).toMatch(/<button type="button"[^>]*aria-expanded="false"/);
    expect(html).not.toContain('role="dialog"');
  });
  it("button is absent in needsCheckin, readOnly and hidden modes", () => {
    for (const mode of ["needsCheckin", "readOnly", "hidden"] as const)
      expect(render({ mode })).not.toContain(chatCopy.emojiButton);
  });
});

describe("ChatComposer needsCheckin / readOnly / hidden", () => {
  it("needsCheckin: disabled textarea tied to the note; Check in only with checkIn", () => {
    const none = render({ mode: "needsCheckin" });
    expect(none).toMatch(/<textarea[^>]*disabled=""/);
    expect(none).toContain(chatCopy.notCheckedIn);
    const id = /<p id="([^"]+)"[^>]*>Check in to this room to chat/.exec(none)?.[1];
    expect(id).toBeDefined();
    expect(none).toContain(`aria-describedby="${id}"`);
    expect(none).not.toContain(`>${checkinPopupCopy.button.checkIn}</button>`);
    const withBtn = render({
      mode: "needsCheckin",
      checkIn: { onPress: () => {}, busy: false, errorCode: "seat_taken" },
    });
    expect(withBtn).toContain(`>${checkinPopupCopy.button.checkIn}</button>`);
    expect(withBtn).toContain(apiErrorMessage("seat_taken"));
  });
  it("readOnly: only the super-admin note", () => {
    const html = render({ mode: "readOnly" });
    expect(html).toContain(chatCopy.superAdminReadOnly);
    expect(html).not.toContain("<textarea");
    expect(html).not.toContain("<button");
  });
  it("hidden renders nothing", () => {
    expect(render({ mode: "hidden" })).toBe("");
  });
});

describe("ChatComposer mentions", () => {
  it("the textarea is a closed combobox", () => {
    const html = render({ draft: "@a" });
    expect(html).toContain('role="combobox"');
    expect(html).toContain('aria-autocomplete="list"');
    expect(html).toContain('aria-expanded="false"');
    expect(html).not.toContain("aria-activedescendant");
    expect(html).not.toContain("aria-controls");
    expect(html).toContain('enterKeyHint="send"');
    expect(html).not.toContain('role="listbox"');
  });
  it.each(["invalid_mention", "too_many_mentions"])(
    "%s shows the api copy and the draft stays in the field",
    (code) => {
      const html = render({ draft: "hi @An", errorCode: code });
      expect(html).toContain(apiErrorMessage(code));
      expect(html).toMatch(/<textarea[^>]*>hi @An<\/textarea>/);
    },
  );

  describe("images", () => {
    const attached = {
      attachment: { previewUrl: "blob:p" },
      preparing: false,
      error: null,
      notice: null,
      attach: () => {},
      remove: () => {},
    };
    it("a chip with a thumbnail and a Remove image button before the field", () => {
      const html = render({ image: attached });
      expect(html).toContain('<img src="blob:p" alt=""');
      expect(html).toContain('aria-label="Remove image"');
      expect(html).toContain("size-11");
      expect(html.indexOf("Remove image")).toBeLessThan(html.indexOf("<textarea"));
      expect(html).toContain(">Image attached<");
    });
    it("an image alone enables Send; preparing disables it and shows Preparing", () => {
      expect(sendDisabled(render({ image: attached }))).toBe(false);
      const prep = render({ image: { ...attached, attachment: null, preparing: true } });
      expect(prep).toMatch(/<button[^>]*disabled=""[^>]*>Preparing</);
      expect(prep).toContain(">Preparing</button>");
      expect(prep).toContain('aria-busy="true"');
      expect(prep).toContain(">Preparing image<");
    });
    it("a notice shows in a status line", () => {
      expect(render({ image: { ...attached, notice: "Only one image per message" } })).toMatch(
        /<p role="status"[^>]*>Only one image per message<\/p>/,
      );
    });
    it("an image error shows the chat copy in the alert", () => {
      const html = render({ image: { ...attached, attachment: null, error: "image_too_large" } });
      expect(html).toMatch(/<p role="alert"[^>]*>This image is too large to send<\/p>/);
    });
    it("has no file input, capture, upload or camera control", () => {
      const html = render({ image: attached });
      expect(html).not.toContain('type="file"');
      expect(html).not.toContain("capture");
      expect(html.toLowerCase()).not.toContain("upload");
      expect(html.toLowerCase()).not.toContain("camera");
    });
  });
});

describe("ChatComposer security check", () => {
  const check = { siteKey: "site", source: createPostTokenSource(), open: false };
  const slot = `aria-label="${chatCopy.checkLabel}"`;
  it("no slot without a site key or outside compose mode", () => {
    expect(render()).not.toContain(slot);
    expect(render({ check: { ...check, siteKey: null } })).not.toContain(slot);
    expect(render({ check, mode: "needsCheckin" })).not.toContain(slot);
    const html = render({ check });
    expect(html).toContain(slot);
    expect(html).not.toContain(chatCopy.checkPrompt);
  });
  it("an open challenge shows the status text", () => {
    expect(render({ check: { ...check, open: true } })).toMatch(
      new RegExp(`role="status"[^>]*>${chatCopy.checkPrompt}`),
    );
  });
  it.each(["chat_check_required", "chat_check_failed", "chat_check_unavailable"])(
    "%s is an alert with its copy",
    (code) => {
      const html = render({ draft: "hi", errorCode: code });
      expect(html).toMatch(/role="alert"[^>]*>/);
      expect(html).toContain(apiErrorMessage(code));
      expect(apiErrorMessage(code)).toContain("security check");
    },
  );
});

describe("ChatComposer muted (PRE-08)", () => {
  const mutedUntil = () => ({
    endsAt: "2026-12-30T07:32:10.000Z",
    until: Date.now() + 700_000,
  });
  const muted = (over: Partial<ChatComposerProps> = {}) =>
    render({ mode: "muted", mutedUntil: mutedUntil(), draft: "keep me", ...over });
  const attached = {
    attachment: { previewUrl: "blob:p" },
    preparing: false,
    error: null,
    notice: null,
    attach: () => {},
    remove: () => {},
  };

  it("the field is read-only, not disabled, tied to the note, and keeps draft and image", () => {
    const html = muted({ image: attached });
    const field = /<textarea[^>]*>/.exec(html)![0];
    expect(field).toContain('readOnly=""');
    expect(field).not.toContain("disabled=");
    const note = /<p id="([^"]+)"[^>]*>You are muted in chat until 14:33\./.exec(html)![1];
    expect(field).toContain(`aria-describedby="${note}"`);
    expect(html).toMatch(/aria-hidden="true"[^>]*>12 min left</);
    expect(html).toContain("keep me</textarea>");
    expect(html).toContain('aria-label="Remove image"');
    expect(sendDisabled(html)).toBe(true);
  });

  it("counts seconds in the last minute", () => {
    const html = muted({ mutedUntil: { ...mutedUntil(), until: Date.now() + 41_500 } });
    expect(html).toContain("42 s left");
  });

  it("has no emoji button, no security check and no check prompt", () => {
    const html = muted({
      check: { siteKey: "site", source: createPostTokenSource(), open: true },
    });
    expect(html).not.toContain(chatCopy.emojiButton);
    expect(html).not.toContain(`aria-label="${chatCopy.checkLabel}"`);
    expect(html).not.toContain(chatCopy.checkPrompt);
  });

  it("shows one message only: no refusal, no 429 line, no Check in button", () => {
    const html = muted({
      errorCode: "chat_muted",
      lockedUntil: Date.now() + 6500,
      checkIn: { onPress: () => {}, busy: false, errorCode: "not_checked_in_here" },
    });
    expect(html).not.toContain('role="alert"');
    expect(html).not.toContain("Try again in");
    expect(html).not.toContain(checkinPopupCopy.button.checkIn);
  });
});
