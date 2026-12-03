import type { ApiFetch } from "@/lib/api/fetch";
import { createSseParser } from "@/lib/sse/parse";
import { StreamUnavailableError, type EventsSink } from "./client";

type Options<K extends string> = {
  apiFetch: ApiFetch;
  url: string;
  /** The kind carried by a `signal` event's data, or null to drop the event. */
  parseKind: (data: string) => K | null;
  /** A 404 throws `StreamUnavailableError` (the client stops for good) instead of a plain error. */
  stopOn404?: boolean;
};

/** Builds the `open` function for `createRoomEventsClient`: one SSE request read through `apiFetch` with a bearer. */
export function openEventStream<K extends string>({
  apiFetch,
  url,
  parseKind,
  stopOn404 = false,
}: Options<K>) {
  return async (signal: AbortSignal, sink: EventsSink<K>): Promise<void> => {
    const res = await apiFetch(url, { signal, headers: { Accept: "text/event-stream" } });
    if (res.status !== 200 || !res.body) {
      void res.body?.cancel().catch(() => {});
      if (stopOn404 && res.status === 404) throw new StreamUnavailableError();
      throw new Error(`events_${res.status}`);
    }
    const parser = createSseParser((e) => {
      if (e.event === "ready") sink.onReady();
      else if (e.event === "signal") {
        const kind = parseKind(e.data);
        if (kind) sink.onSignal(kind);
      }
    }, sink.onBytes);
    const reader = res.body.pipeThrough(new TextDecoderStream()).getReader();
    try {
      for (;;) {
        const { done, value } = await reader.read();
        if (done) return;
        parser.push(value);
      }
    } finally {
      void reader.cancel().catch(() => {});
    }
  };
}
