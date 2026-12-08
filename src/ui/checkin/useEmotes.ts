import { useCallback, useEffect, useRef, useState } from "react";
import {
  fromSnapshot,
  liveEmotes,
  mergeEmote,
  nextEmoteExpiry,
  type Emote,
  type LiveEmotes,
} from "@/lib/realtime/emotes";
import type { EmotesApi } from "./emotes-api";

const NONE: LiveEmotes = {};

/**
 * Live emotes of the shown room (PRE-11) by member id. `refresh` re-reads the room (after a signal); `send` posts the
 * own emote and shows it at once from the answer. An answer for another room or older than a newer read or send is
 * ignored. Cleared when the room changes; each emote is dropped at its own expiry.
 */
export function useEmotes(api: EmotesApi, roomId: string | null) {
  const [live, setLive] = useState<LiveEmotes>(NONE);
  const [busy, setBusy] = useState(false);
  const [errorCode, setErrorCode] = useState<string | null>(null);
  const room = useRef(roomId);
  const latest = useRef(0);
  const sending = useRef(false);

  useEffect(() => {
    room.current = roomId;
    latest.current += 1;
    sending.current = false;
    setLive(NONE);
    setBusy(false);
    setErrorCode(null);
  }, [roomId]);

  const refresh = useCallback(() => {
    const id = room.current;
    if (id === null) return;
    const mine = ++latest.current;
    void api.read(id).then((r) => {
      if (!r.ok || room.current !== id || latest.current !== mine) return;
      setLive(fromSnapshot(r.value.emotes, Date.now()));
    });
  }, [api]);

  const send = useCallback(
    async (emote: Emote) => {
      const id = room.current;
      if (id === null || sending.current) return;
      sending.current = true;
      setBusy(true);
      setErrorCode(null);
      const r = await api.send(id, emote);
      if (room.current !== id) return;
      sending.current = false;
      setBusy(false);
      if (!r.ok) {
        setErrorCode(r.code);
        return;
      }
      latest.current += 1;
      const now = Date.now();
      setLive((cur) => mergeEmote(liveEmotes(cur, now), r.value, now));
    },
    [api],
  );

  useEffect(() => {
    const at = nextEmoteExpiry(live);
    if (at === null) return;
    const t = window.setTimeout(
      () => setLive((cur) => liveEmotes(cur, Date.now())),
      Math.max(0, at - Date.now()),
    );
    return () => window.clearTimeout(t);
  }, [live]);

  return { emotes: live, refresh, send, busy, errorCode };
}
