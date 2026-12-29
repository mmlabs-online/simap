import type { SeatBubble } from "@/lib/chat/bubbles";
import type { PresenceStatus } from "@/lib/presence/status";
import type { SeatPresence } from "@/lib/presence/seat-presence";
import type { SeatView } from "@/lib/sprites/layout";
import { PRESENCE_DOT, STATUS_DOT, tagPlacement } from "@/lib/sprites/overlay";
import type { SeatEmote } from "@/lib/realtime/emotes";
import { emoteRect } from "@/lib/sprites/emote-layout";
import type { DrawList, Rect } from "@/lib/sprites/placement";
import { canvasSize, screenEdge, screenRect } from "@/lib/sprites/zoom";
import {
  layoutTags,
  openTagRect,
  pillWidth,
  TAG_H,
  PILL_H,
  type PlacedTag,
} from "@/lib/sprites/tag-layout";
import { chatCopy } from "../copy/chat";
import { presenceCopy } from "../copy/presence";
import { roomlayoutCopy } from "../copy/roomlayout";
import { StatusPill } from "../presence/StatusPill";
import { Confetti } from "./Confetti";
import { EmoteBadge } from "./EmoteBadge";

const NO_OBSTACLES: readonly Rect[] = [];
const EMPTY: SeatView = { state: "empty", avatarSeed: null, name: null, look: null };

const SIDE = { above: "bottom-full mb-1", below: "top-full mt-1" } as const;
const ALIGN = {
  start: "left-0",
  center: "left-1/2 -translate-x-1/2",
  end: "right-0",
} as const;

const TAG_BASE =
  "pointer-events-none absolute items-center gap-1 rounded-full px-3 py-1 text-caption font-semibold whitespace-nowrap";
/**
 * The always-visible name tag (D80, D149): only a present member has one, with a filled dot, above the character's head.
 */
function NameTag({ placed, name }: { placed: PlacedTag; name: string }) {
  return (
    <span
      aria-hidden="true"
      data-presence="present"
      className={`${TAG_BASE} z-10 flex bg-text-primary text-surface`}
      style={{ left: placed.left, top: placed.top, width: placed.width, height: TAG_H }}
    >
      <span
        data-marker="dot"
        className="size-2 shrink-0 rounded-full ring-1 ring-surface"
        style={{ backgroundColor: PRESENCE_DOT.present }}
      />
      <span className={placed.truncated ? "truncate" : undefined}>{name}</span>
    </span>
  );
}

const BUBBLE_MAX_W = 200;
const BUBBLE_CHAR_W = 7;
/** Horizontal padding inside the cloud (px-6 on both sides): the scallops eat into the box. */
const BUBBLE_PAD = 48;
const BUBBLE_GAP = 2;
/** Width of the pixel picture icon and the gap after it in an image bubble. */
const BUBBLE_ICON_W = 20;
/** The cloud's width for a text (or, for an image bubble, the icon and "Image"), capped. */
export const bubbleWidth = (text: string, image = false) =>
  Math.min(
    BUBBLE_MAX_W,
    (image ? chatCopy.imageBubble.length : text.length) * BUBBLE_CHAR_W +
      BUBBLE_PAD +
      (image ? BUBBLE_ICON_W : 0),
  );

/** 8 x 8 pixel picture: frame, sun and hills, drawn in code with `currentColor`. */
const PIXEL_PICTURE: readonly [number, number, number, number][] = [
  [0, 0, 8, 1],
  [0, 7, 8, 1],
  [0, 1, 1, 6],
  [7, 1, 1, 6],
  [5, 2, 1, 1],
  [2, 5, 1, 1],
  [3, 4, 1, 1],
  [4, 5, 1, 1],
  [5, 4, 1, 1],
  [6, 5, 1, 1],
];

function PixelPicture() {
  return (
    <svg
      aria-hidden="true"
      data-bubble-icon=""
      viewBox="0 0 8 8"
      width={14}
      height={14}
      shapeRendering="crispEdges"
      fill="currentColor"
      className="mr-1 inline-block align-text-bottom"
    >
      {PIXEL_PICTURE.map(([x, y, w, h]) => (
        <rect key={`${x}:${y}`} x={x} y={y} width={w} height={h} />
      ))}
    </svg>
  );
}
/** Two lines of caption text in the cloud plus the two-circle tail; a seat nearer the top gets its bubble below. */
export const BUBBLE_H = 84;

type BoxPx = { left: number; top: number; w: number; h: number };

/** Where a seat's bubble goes: its left, width, whether it sits above the character, and the rect it covers. */
function bubbleRect(bubble: SeatBubble, box: BoxPx, area: { w: number; h: number }, top = box.top) {
  const width = bubbleWidth(bubble.text, bubble.image);
  const left = Math.max(0, Math.min(box.left + box.w / 2 - width / 2, area.w - width));
  const above = top >= BUBBLE_H + BUBBLE_GAP;
  const rect: Rect = {
    x: left,
    y: above ? top - BUBBLE_GAP - BUBBLE_H : box.top + box.h + BUBBLE_GAP,
    w: width,
    h: BUBBLE_H,
  };
  return { width, left, above, rect };
}

/** The rect a placed status pill covers. */
const pillOf = (p: PlacedTag): Rect => ({
  x: p.pill!.left,
  y: p.pill!.top,
  w: p.pill!.width,
  h: PILL_H,
});
/** Top of a seat's tag block (pill or tag) when it sits higher than the seat box: the bubble goes above it. */
const blockTop = (p: PlacedTag | undefined, box: BoxPx) =>
  p ? Math.min(box.top, p.pill?.top ?? p.top) : box.top;

/** Scalloped cloud outline on a 100 x 60 box, stretched to the text; the stroke keeps its width. */
const CLOUD_PATH =
  "M20 50C8 52 2 42 8 34C0 28 4 14 16 16C18 6 32 2 40 10C46 0 62 0 66 10C74 2 90 6 90 18C100 20 100 36 92 40C98 50 86 58 76 52C70 60 54 60 48 52C40 60 24 58 20 50Z";

/** The thought-cloud tail: a larger circle by the cloud, a smaller one by the character. */
export function CloudTail({ x, below }: { x: number; below: boolean }) {
  const dot = "absolute rounded-full border-2 border-text-primary bg-surface -translate-x-1/2";
  return (
    <span className="relative block h-4">
      <span className={`${dot} size-3 ${below ? "top-0" : "bottom-0"}`} style={{ left: x }} />
      <span className={`${dot} size-2 ${below ? "bottom-0" : "top-0"}`} style={{ left: x + 6 }} />
    </span>
  );
}

/** The scalloped cloud with its text (no position): shared by the seat bubble and the follow bubble. */
export function CloudBody({ text, image = false }: { text: string; image?: boolean }) {
  return (
    <span className="relative block px-6 py-4 text-center text-caption break-words text-text-primary">
      <svg
        className="absolute inset-0 size-full overflow-visible"
        viewBox="0 0 100 60"
        preserveAspectRatio="none"
      >
        <path
          d={CLOUD_PATH}
          fill="var(--color-surface)"
          stroke="var(--color-text-primary)"
          strokeWidth={2.5}
          strokeLinejoin="round"
          vectorEffect="non-scaling-stroke"
        />
      </svg>
      <span data-bubble-text="" className="relative">
        {image ? (
          <>
            <PixelPicture />
            {chatCopy.imageBubble}
          </>
        ) : (
          text
        )}
      </span>
    </span>
  );
}

/**
 * A thought-cloud bubble (PRE-08, D101) in screen px, so it keeps its size at every zoom. The tail points at the
 * character. Decorative: the chat list is the readable copy.
 */
function Bubble({
  bubble,
  box,
  area,
  top = box.top,
}: {
  bubble: SeatBubble;
  box: BoxPx;
  area: { w: number; h: number };
  /** Where the bubble's bottom is anchored: the seat box top, or the top of the tag block when higher. */
  top?: number;
}) {
  const { width, left, above } = bubbleRect(bubble, box, area, top);
  // Tail over the character's centre, kept inside the cloud's rounded ends.
  const tailX = Math.max(16, Math.min(box.left + box.w / 2 - left - 3, width - 22));
  return (
    <span
      aria-hidden="true"
      data-bubble=""
      className={`pointer-events-none absolute z-30 flex flex-col motion-safe:transition-opacity${above ? " -translate-y-full" : ""}`}
      style={{
        left,
        top: above ? top - BUBBLE_GAP : box.top + box.h + BUBBLE_GAP,
        width,
      }}
    >
      {!above && <CloudTail x={tailX} below={false} />}
      <CloudBody text={bubble.text} image={bubble.image} />
      {above && <CloudTail x={tailX} below />}
    </span>
  );
}

/**
 * One real button per seat, in reading order, over the unscaled canvas. By default name tags show on hover or focus
 * only (D50). With `tags="always"` (the presence view, D80, D149) present seats also carry a visible, non-overlapping
 * tag above the head (an away seat's hover/focus tag shows a ring and "Away"), and `openTags` adds a "Move here" button on the member's other desks (D77).
 */
export function SeatOverlay({
  list,
  views,
  zoom,
  onSelect,
  tags = "hover",
  presence,
  openTags = [],
  onOpenTag,
  openTagsBusy = false,
  bubbles,
  statuses,
  vacant,
  emotes,
  confetti,
  obstacles = NO_OBSTACLES,
  tableObstacles = NO_OBSTACLES,
}: {
  list: DrawList;
  views: Readonly<Record<string, SeatView>>;
  zoom: number;
  onSelect?: (seatCode: string) => void;
  tags?: "hover" | "always";
  presence?: Readonly<Record<string, SeatPresence>>;
  /** Seat ids that show an open tag. */
  openTags?: readonly string[];
  onOpenTag?: (seatId: string) => void;
  openTagsBusy?: boolean;
  /** Seat id to speech bubble (text, or the "Image" label for an image message). */
  bubbles?: Readonly<Record<string, SeatBubble>>;
  /** Seat id to PRE-10 status: an icon in the name tag and the status in the seat label. */
  statuses?: Readonly<Record<string, PresenceStatus>>;
  /** Present members whose character is off-seat: no tag or bubble at the seat, they follow the character (PRE-06). */
  vacant?: ReadonlySet<string>;
  /** Seat id to the live emote (PRE-11); drawn over present members at their seat, below tags and bubbles. */
  emotes?: Readonly<Record<string, SeatEmote>>;
  /** Seat id to the winner's one-shot confetti (GAM-04); drawn over present members at their seat. */
  confetti?: Readonly<Record<string, { drawId: string }>>;
  /** Screen rects the name tags and emotes keep clear of (the pet battle board, GAM-11). */
  obstacles?: readonly Rect[];
  /** The boxes of a xì dách round (GAM-16): obstacles as well, see `layoutTags`. */
  tableObstacles?: readonly Rect[];
}) {
  const { bounds } = list;
  const size = canvasSize(bounds, zoom);
  const always = tags === "always";
  const rect = (seat: DrawList["seats"][number]) => {
    const r = screenRect(seat, bounds, zoom);
    return { left: r.left, top: r.top, w: r.width, h: r.height };
  };

  const area = size;
  const open = always
    ? list.seats
        .filter((s) => openTags.includes(s.id))
        .map((s) => ({
          seat: s,
          rect: openTagRect(rect(s), area, roomlayoutCopy.presence.moveHere),
        }))
    : [];
  const placed = new Map<string, PlacedTag>();
  if (always) {
    // Only a present member (a character is drawn) gets an always-visible tag (D149).
    const named = list.seats.filter(
      (s) =>
        presence?.[s.id] === "present" &&
        !vacant?.has(s.id) &&
        (views[s.id] ?? EMPTY).avatarSeed !== null,
    );
    const result = layoutTags({
      seats: named.map((s) => ({
        id: s.id,
        ax: screenEdge(s.spotX, bounds.x, zoom),
        ay: screenEdge(s.headY, bounds.y, zoom),
        text: (views[s.id] ?? EMPTY).name ?? roomlayoutCopy.presence.unnamed,
        pillW: statuses?.[s.id] ? pillWidth(presenceCopy.status.pill[statuses[s.id]!]) : undefined,
      })),
      area,
      obstacles: [...open.map((o) => o.rect), ...obstacles],
      table: tableObstacles,
    });
    for (const p of result) placed.set(p.id, p);
  }

  return (
    <>
      {list.seats.map((seat) => {
        const view = views[seat.id] ?? EMPTY;
        const box = rect(seat);
        const tag = tagPlacement(seat.tileY, box.left + box.w / 2, size.w);
        const state = roomlayoutCopy.seatStates[view.state];
        const seatPresence = always ? presence?.[seat.id] : undefined;
        const at = placed.get(seat.id);
        const baseLabel = seatPresence
          ? roomlayoutCopy.presence.seatLabel(
              seat.code,
              state,
              view.name,
              seatPresence,
              vacant?.has(seat.id) === true,
              statuses?.[seat.id] ? presenceCopy.status.label[statuses[seat.id]!] : null,
            )
          : roomlayoutCopy.seatLabel(seat.code, state, view.name);
        const label = seat.devicesHere
          ? `${baseLabel}, ${roomlayoutCopy.devicesHereLabel}`
          : baseLabel;
        // The hover/focus tag of a placed seat sits where the visible tag is and shows the full name.
        const hoverPos = at ? { left: at.left - box.left, top: at.top - box.top } : null;
        return (
          <button
            key={seat.id}
            type="button"
            data-map-seat={seat.code}
            aria-haspopup="dialog"
            onClick={() => onSelect?.(seat.code)}
            aria-label={label}
            className="group absolute cursor-pointer rounded-sm hover:outline-2 hover:outline-surface"
            style={{ left: box.left, top: box.top, width: box.w, height: box.h }}
          >
            <span
              aria-hidden="true"
              className={
                hoverPos
                  ? "pointer-events-none absolute z-20 hidden items-center gap-1 rounded-full bg-text-primary px-3 py-1 text-caption font-semibold whitespace-nowrap text-surface group-hover:flex group-focus-visible:flex"
                  : `pointer-events-none absolute z-10 hidden ${always ? "" : "max-w-40 "}items-center gap-1 rounded-full bg-text-primary px-3 py-1 text-caption font-semibold whitespace-nowrap text-surface group-hover:flex group-focus-visible:flex ${SIDE[tag.side]} ${ALIGN[tag.align]}`
              }
              style={hoverPos ?? undefined}
            >
              <span
                className={`size-2 shrink-0 rounded-full${seatPresence ? " ring-1 ring-surface" : ""}`}
                style={{
                  backgroundColor: seatPresence
                    ? PRESENCE_DOT[seatPresence]
                    : STATUS_DOT[view.state],
                }}
              />
              {seatPresence === "away" ? (
                <span
                  data-marker="ring"
                  className="size-2 shrink-0 rounded-full border-2 border-current"
                />
              ) : null}
              <span>{seat.code}</span>
              {view.name ? (
                <span className={always ? undefined : "truncate"}>{view.name}</span>
              ) : null}
              {seatPresence === "away" ? (
                <span data-away-cue="" className="shrink-0">
                  {roomlayoutCopy.presence.away}
                </span>
              ) : null}
            </span>
            {seat.devicesHere ? (
              <span
                aria-hidden="true"
                data-devices-here=""
                className="pointer-events-none absolute -top-1 -right-1 z-10 flex items-center gap-1 rounded-full bg-text-primary px-1 text-caption font-semibold whitespace-nowrap text-surface"
              >
                <svg
                  viewBox="0 0 16 16"
                  className="size-3 shrink-0"
                  fill="none"
                  stroke="currentColor"
                  strokeWidth={1.5}
                >
                  <rect x="2" y="3" width="12" height="8" rx="1" />
                  <path d="M6 14h4M8 11v3" />
                </svg>
                <span>{roomlayoutCopy.devicesHere}</span>
              </span>
            ) : null}
          </button>
        );
      })}
      {always &&
        list.seats.map((seat) => {
          const at = placed.get(seat.id);
          if (!at) return null;
          const view = views[seat.id] ?? EMPTY;
          return (
            <NameTag
              key={`tag:${seat.id}`}
              placed={at}
              name={view.name ?? roomlayoutCopy.presence.unnamed}
            />
          );
        })}
      {always &&
        list.seats.map((seat) => {
          const at = placed.get(seat.id);
          const status = statuses?.[seat.id];
          if (!at?.pill || !status) return null;
          return (
            <StatusPill
              key={`pill:${seat.id}`}
              status={status}
              left={at.pill.left}
              top={at.pill.top}
              width={at.pill.width}
              compact={at.pill.compact}
            />
          );
        })}
      {open.map(({ seat, rect: r }) => (
        <button
          key={`open:${seat.id}`}
          type="button"
          data-open-tag={seat.code}
          aria-label={roomlayoutCopy.presence.moveHereLabel(seat.code)}
          disabled={openTagsBusy}
          onClick={() => onOpenTag?.(seat.id)}
          className="absolute z-30 min-h-6 cursor-pointer rounded-full bg-pixel-primary px-3 text-caption font-semibold whitespace-nowrap text-on-action shadow-card before:absolute before:inset-x-0 before:top-1/2 before:h-control before:-translate-y-1/2 disabled:cursor-wait disabled:opacity-50"
          style={{ left: r.x, top: r.y, width: r.w, height: r.h }}
        >
          {roomlayoutCopy.presence.moveHere}
        </button>
      ))}
      {always &&
        emotes &&
        list.seats.map((seat) => {
          const e = emotes[seat.id];
          const at = placed.get(seat.id);
          // Only a member drawn at the seat with a tag (present, not walking about) carries a badge here.
          if (!e || !at) return null;
          const box = rect(seat);
          const bubble = bubbles?.[seat.id];
          const r = emoteRect({
            anchor: {
              x: screenEdge(seat.spotX, bounds.x, zoom),
              y: screenEdge(seat.headY, bounds.y, zoom),
            },
            tag: { x: at.left, y: at.top, w: at.width, h: TAG_H },
            pill: at.pill ? pillOf(at) : null,
            bubble: bubble ? bubbleRect(bubble, box, area, blockTop(at, box)).rect : null,
            obstacles: [
              ...open.map((o) => o.rect),
              ...obstacles,
              ...tableObstacles,
              ...[...placed]
                .filter(([id]) => id !== seat.id)
                .flatMap(([, p]) => [
                  { x: p.left, y: p.top, w: p.width, h: TAG_H },
                  ...(p.pill ? [pillOf(p)] : []),
                ]),
            ],
            area,
          });
          return (
            <EmoteBadge
              key={`emote:${seat.id}:${e.seq}`}
              emote={e.emote}
              name={(views[seat.id] ?? EMPTY).name ?? roomlayoutCopy.presence.unnamed}
              style={{ left: r.x, top: r.y }}
            />
          );
        })}
      {always &&
        confetti &&
        list.seats.map((seat) => {
          const c = confetti[seat.id];
          if (!c || !placed.has(seat.id)) return null;
          return (
            <Confetti
              key={`confetti:${seat.id}:${c.drawId}`}
              seed={`${c.drawId}:${seat.id}`}
              style={{
                left: screenEdge(seat.spotX, bounds.x, zoom),
                top: screenEdge(seat.headY, bounds.y, zoom),
              }}
            />
          );
        })}
      {always &&
        bubbles &&
        list.seats.map((seat) =>
          bubbles[seat.id] && !vacant?.has(seat.id) ? (
            <Bubble
              key={`bubble:${seat.id}`}
              bubble={bubbles[seat.id]!}
              box={rect(seat)}
              area={area}
              top={blockTop(placed.get(seat.id), rect(seat))}
            />
          ) : null,
        )}
    </>
  );
}
