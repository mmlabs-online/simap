import type { PostTokenDriver, PostTokenSource } from "@/lib/chat/post-token";
import { loadTurnstile, type TurnstileApi } from "../auth/turnstile";

type Events = Pick<PostTokenSource, "token" | "failed" | "expired" | "challenge">;

/**
 * Drives one Turnstile widget in `element`: loads the script on the first run, renders once, then reset + execute per
 * run. The DOM is only touched through the injected API.
 */
export function createChatCheck({
  siteKey,
  element,
  events,
  theme,
  load = loadTurnstile,
}: {
  siteKey: string;
  element: HTMLElement;
  events: Events;
  theme: "light" | "dark";
  load?: () => Promise<TurnstileApi>;
}): PostTokenDriver & { dispose: () => void } {
  let widget: { api: TurnstileApi; id: string } | null = null;
  let loading = false;
  let disposed = false;

  const render = (api: TurnstileApi) => {
    const id = api.render(element, {
      sitekey: siteKey,
      action: "chat-post",
      execution: "execute",
      appearance: "interaction-only",
      size: "flexible",
      retry: "never",
      "refresh-expired": "manual",
      theme,
      callback: (token) => events.token(token),
      "expired-callback": () => events.expired(),
      "error-callback": () => events.failed(),
      "timeout-callback": () => events.failed(),
      "before-interactive-callback": () => events.challenge(true),
      "after-interactive-callback": () => events.challenge(false),
    });
    widget = { api, id };
    api.execute(id);
  };

  return {
    start() {
      if (disposed || loading) return;
      if (widget) {
        try {
          widget.api.reset(widget.id);
          widget.api.execute(widget.id);
        } catch {
          events.failed();
        }
        return;
      }
      loading = true;
      load()
        .then((api) => {
          loading = false;
          if (!disposed) render(api);
        })
        .catch(() => {
          loading = false;
          if (!disposed) events.failed();
        });
    },
    dispose() {
      disposed = true;
      widget?.api.remove(widget.id);
      widget = null;
    },
  };
}
