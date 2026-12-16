"use client";

import { useEffect, useLayoutEffect, useRef, useState, useSyncExternalStore } from "react";
import { bubbleText } from "@/lib/chat/bubbles";
import { serverNowMs, type ServerClock } from "@/lib/lottery/clock";
import { boardPixels, facePixels, LED_COLOURS } from "@/lib/lottery/led";
import {
  kioskTicking,
  kioskView,
  kioskViewKey,
  type KioskMoment,
  type KioskView,
} from "@/lib/lottery/kiosk-view";
import { panelMode } from "@/lib/lottery/panel";
import type { LotteryStateDto } from "@/lib/lottery/types";
import { AMBIENT_TICK_MS } from "@/lib/sprites/ambient";
import { KIOSK_BOARD, KIOSK_FACE, KIOSK_HEADROOM } from "@/lib/sprites/kiosk";
import type { DrawList, Rect } from "@/lib/sprites/placement";
import type { Zoom } from "@/lib/sprites/layout";
import { canvasSize, screenRect } from "@/lib/sprites/zoom";
import { lotteryCopy } from "../copy/lottery";
import { BUBBLE_H, CloudBody, CloudTail, bubbleWidth } from "./SeatOverlay";

/** What the kiosk display needs from the lottery read: the state, its server clock and the draw moment being played. */
export type KioskDisplayData = {
  state: LotteryStateDto;
  clock: ServerClock;
  moment: KioskMoment | null;
};

type Props = { list: DrawList; zoom: Zoom; reduced: boolean; data: KioskDisplayData };

const GAP = 2;

const subscribeVisibility = (cb: () => void) => {
  document.addEventListener("visibilitychange", cb);
  return () => document.removeEventListener("visibilitychange", cb);
};

function paintFace(canvas: HTMLCanvasElement | null, v: KioskView) {
  const ctx = canvas?.getContext("2d");
  if (!canvas || !ctx) return;
  ctx.imageSmoothingEnabled = false;
  ctx.clearRect(0, 0, canvas.width, canvas.height);
  for (const p of facePixels(v)) {
    ctx.fillStyle = p.colour;
    ctx.fillRect(p.x, p.y, 1, 1);
  }
}

function paintBoard(canvas: HTMLCanvasElement | null, digits: readonly string[]) {
  const ctx = canvas?.getContext("2d");
  if (!canvas || !ctx) return;
  ctx.imageSmoothingEnabled = false;
  ctx.fillStyle = LED_COLOURS.background;
  ctx.fillRect(0, 0, canvas.width, canvas.height);
  ctx.fillStyle = LED_COLOURS.text;
  for (const p of boardPixels(digits)) ctx.fillRect(p.x, p.y, 1, 1);
}

const canvasStyle = (r: { left: number; top: number; width: number; height: number }) => ({
  left: r.left,
  top: r.top,
  width: r.width,
  height: r.height,
  imageRendering: "pixelated" as const,
});

/**
 * The living SiLoteri kiosk on the check-in map (GAM-04): a code-drawn LED and lamps over the art, the rolling digits
 * and the result bubble at draw time. A display-only layer. It ticks on the 125 ms ambient grid, paints only when the
 * view changes, and stops while the tab is hidden; reduced motion paints once per change with no timer (VIS-05).
 */
export function KioskDisplay(props: Props) {
  const kiosk = props.list.kiosk;
  return kiosk ? <Display {...props} kiosk={kiosk} /> : null;
}

function Display({ list, zoom, reduced, data, kiosk }: Props & { kiosk: Rect }) {
  const faceRef = useRef<HTMLCanvasElement>(null);
  const boardRef = useRef<HTMLCanvasElement>(null);
  const latest = useRef({ data, reduced });
  latest.current = { data, reduced };
  const lastKey = useRef("");
  const hidden = useSyncExternalStore(
    subscribeVisibility,
    () => document.hidden,
    () => false,
  );

  const viewNow = () => {
    const { data: d, reduced: r } = latest.current;
    return kioskView({
      state: d.state,
      serverMs: serverNowMs(d.clock, performance.now()),
      moment: d.moment,
      reduced: r,
    });
  };
  const view = viewNow();
  const [, setPhase] = useState(view.phase);

  const paint = (v: KioskView) => {
    paintFace(faceRef.current, v);
    if (v.digits) paintBoard(boardRef.current, v.digits);
  };

  // Once per change of data, zoom, reduced motion or phase (the board canvas mounts with the roll phase).
  useLayoutEffect(() => {
    const v = viewNow();
    lastKey.current = kioskViewKey(v);
    paint(v);
    setPhase(v.phase);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [data, zoom, reduced, view.phase]);

  const ticking = kioskTicking({
    hidden,
    reduced,
    closed: panelMode(data.state) === "closed" && !data.moment,
    moment: data.moment !== null,
  });
  useEffect(() => {
    if (!ticking) return;
    const id = setInterval(() => {
      const v = viewNow();
      const key = kioskViewKey(v);
      if (key !== lastKey.current) {
        lastKey.current = key;
        paint(v);
      }
      setPhase(v.phase);
    }, AMBIENT_TICK_MS);
    return () => clearInterval(id);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [ticking]);

  const artTop = kiosk.y - KIOSK_HEADROOM;
  const bounds = list.bounds;
  const face = screenRect(
    { x: kiosk.x + KIOSK_FACE.x, y: artTop + KIOSK_FACE.y, w: KIOSK_FACE.w, h: KIOSK_FACE.h },
    bounds,
    zoom,
  );
  const art = screenRect(
    { x: kiosk.x, y: artTop, w: kiosk.w, h: kiosk.h + KIOSK_HEADROOM },
    bounds,
    zoom,
  );
  const board = screenRect(
    {
      x: kiosk.x + (kiosk.w - KIOSK_BOARD.w) / 2,
      y: artTop - KIOSK_BOARD.gap - KIOSK_BOARD.h,
      w: KIOSK_BOARD.w,
      h: KIOSK_BOARD.h,
    },
    bounds,
    zoom,
  );

  const r = view.bubble;
  const text = r
    ? bubbleText(lotteryCopy.kiosk.result(r.drawNo, r.number, r.winners, r.winningTicketCount))
    : "";
  const width = bubbleWidth(text);
  const area = canvasSize(bounds, zoom);
  const bubbleLeft = Math.max(0, Math.min(art.left + art.width / 2 - width / 2, area.w - width));

  return (
    <div
      aria-hidden="true"
      data-kiosk-display=""
      className="pointer-events-none absolute top-0 left-0"
    >
      <canvas
        ref={faceRef}
        data-kiosk-face=""
        width={KIOSK_FACE.w}
        height={KIOSK_FACE.h}
        className="absolute"
        style={canvasStyle(face)}
      />
      {view.digits && (
        <canvas
          ref={boardRef}
          data-kiosk-board=""
          width={KIOSK_BOARD.w}
          height={KIOSK_BOARD.h}
          className="absolute"
          style={canvasStyle({ ...board, top: Math.max(0, board.top) })}
        />
      )}
      {r && (
        <span
          data-kiosk-bubble=""
          className="absolute flex flex-col"
          style={{ left: bubbleLeft, top: Math.max(0, art.top - GAP - BUBBLE_H), width }}
        >
          <CloudBody text={text} />
          <CloudTail x={Math.max(16, Math.min(width / 2 - 3, width - 22))} below />
        </span>
      )}
    </div>
  );
}
