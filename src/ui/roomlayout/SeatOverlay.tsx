import type { SeatPresence } from "@/lib/presence/seat-presence";
import type { SeatView } from "@/lib/sprites/layout";
import { STATUS_DOT, tagPlacement } from "@/lib/sprites/overlay";
import type { DrawList } from "@/lib/sprites/placement";
import { canvasSize, screenRect } from "@/lib/sprites/zoom";
import { layoutTags, openTagRect, TAG_H, type PlacedTag } from "@/lib/sprites/tag-layout";
import { roomlayoutCopy } from "../copy/roomlayout";

const EMPTY: SeatView = { state: "empty", avatarSeed: null, name: null, look: null };

const SIDE = { above: "bottom-full mb-1", below: "top-full mt-1" } as const;
const ALIGN = {
  start: "left-0",
  center: "left-1/2 -translate-x-1/2",
  end: "right-0",
} as const;

const TAG_BASE =
  "pointer-events-none absolute items-center gap-1 rounded-full px-3 py-1 text-caption font-semibold whitespace-nowrap";
const TAG_LOOK: Record<SeatPresence, string> = {
  present: "bg-text-primary text-surface",
  away: "bg-tile text-text-secondary",
};
const TAG_NEUTRAL = "bg-tile text-text-primary";

/**
 * The always-visible name tag (D80): a filled dot when present, a hollow ring when away, so the state is a shape and a
 * word, not colour. A desk-only seat that is away (`awayCue`) adds the word "Away", or a crescent glyph in a dot.
 */
function NameTag({
  placed,
  name,
  presence,
  awayCue,
}: {
  placed: PlacedTag;
  name: string;
  presence: SeatPresence | undefined;
  awayCue: boolean;
}) {
  const look = presence ? TAG_LOOK[presence] : TAG_NEUTRAL;
  // Before the first presence answer there is no marker: unknown is not "present".
  const marker =
    presence === "present" ? (
      <span data-marker="dot" className="size-2 shrink-0 rounded-full bg-current" />
    ) : presence === "away" ? (
      <span data-marker="ring" className="size-2 shrink-0 rounded-full border-2 border-current" />
    ) : null;
  if (placed.kind === "dot") {
    const dotMarker = awayCue ? (
      <svg data-marker="away" viewBox="0 0 16 16" className="size-2 shrink-0" fill="currentColor">
        <path d="M10 1a7 7 0 1 0 5 12A6 6 0 0 1 10 1Z" />
      </svg>
    ) : (
      marker
    );
    return (
      <span
        aria-hidden="true"
        data-presence={presence}
        className={`${TAG_BASE} z-10 flex justify-center ${look}`}
        style={{
          left: placed.left,
          top: placed.top,
          width: placed.width,
          height: placed.width,
          padding: 0,
        }}
      >
        {dotMarker}
      </span>
    );
  }
  return (
    <span
      aria-hidden="true"
      data-presence={presence}
      className={`${TAG_BASE} z-10 flex ${look}`}
      style={{ left: placed.left, top: placed.top, width: placed.width, height: TAG_H }}
    >
      {marker}
      <span className={placed.truncated ? "truncate" : undefined}>{name}</span>
      {awayCue ? (
        <span data-away-cue="" className="shrink-0">
          {roomlayoutCopy.presence.away}
        </span>
      ) : null}
    </span>
  );
}

const BUBBLE_MAX_W = 200;
const BUBBLE_CHAR_W = 7;
/** Horizontal padding inside the cloud (px-6 on both sides): the scallops eat into the box. */
const BUBBLE_PAD = 48;
const BUBBLE_GAP = 2;
/** Two lines of caption text in the cloud plus the two-circle tail; a seat nearer the top gets its bubble below. */
const BUBBLE_H = 84;

/** Scalloped cloud outline on a 100 x 60 box, stretched to the text; the stroke keeps its width. */
const CLOUD_PATH =
  "M20 50C8 52 2 42 8 34C0 28 4 14 16 16C18 6 32 2 40 10C46 0 62 0 66 10C74 2 90 6 90 18C100 20 100 36 92 40C98 50 86 58 76 52C70 60 54 60 48 52C40 60 24 58 20 50Z";

/** The thought-cloud tail: a larger circle by the cloud, a smaller one by the character. */
function CloudTail({ x, below }: { x: number; below: boolean }) {
  const dot = "absolute rounded-full border-2 border-text-primary bg-surface -translate-x-1/2";
  return (
    <span className="relative block h-4">
      <span className={`${dot} size-3 ${below ? "top-0" : "bottom-0"}`} style={{ left: x }} />
      <span className={`${dot} size-2 ${below ? "bottom-0" : "top-0"}`} style={{ left: x + 6 }} />
    </span>
  );
}

/**
 * A thought-cloud bubble (PRE-08, D101) in screen px, so it keeps its size at every zoom. The tail points at the
 * character. Decorative: the chat list is the readable copy.
 */
function Bubble({
  text,
  box,
  area,
}: {
  text: string;
  box: { left: number; top: number; w: number; h: number };
  area: { w: number; h: number };
}) {
  const width = Math.min(BUBBLE_MAX_W, text.length * BUBBLE_CHAR_W + BUBBLE_PAD);
  const left = Math.max(0, Math.min(box.left + box.w / 2 - width / 2, area.w - width));
  const above = box.top >= BUBBLE_H + BUBBLE_GAP;
  // Tail over the character's centre, kept inside the cloud's rounded ends.
  const tailX = Math.max(16, Math.min(box.left + box.w / 2 - left - 3, width - 22));
  return (
    <span
      aria-hidden="true"
      data-bubble=""
      className={`pointer-events-none absolute z-30 flex flex-col motion-safe:transition-opacity${above ? " -translate-y-full" : ""}`}
      style={{
        left,
        top: above ? box.top - BUBBLE_GAP : box.top + box.h + BUBBLE_GAP,
        width,
      }}
    >
      {!above && <CloudTail x={tailX} below={false} />}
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
          {text}
        </span>
      </span>
      {above && <CloudTail x={tailX} below />}
    </span>
  );
}

/**
 * One real button per seat, in reading order, over the unscaled canvas. By default name tags show on hover or focus
 * only (D50). With `tags="always"` (the presence view, D80) occupied seats also carry a visible, non-overlapping tag,
 * and `openTags` adds a "Move here" button on the member's other desks (D77).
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
  /** Seat id to speech-bubble text. */
  bubbles?: Readonly<Record<string, string>>;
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
  const awayCueOf = (s: DrawList["seats"][number]) =>
    s.standing === true && presence?.[s.id] === "away";
  if (always) {
    const named = list.seats.filter((s) => (views[s.id] ?? EMPTY).avatarSeed !== null);
    const result = layoutTags({
      seats: named.map((s) => ({
        id: s.id,
        ...rect(s),
        text: `${(views[s.id] ?? EMPTY).name ?? roomlayoutCopy.presence.unnamed}${awayCueOf(s) ? ` ${roomlayoutCopy.presence.away}` : ""}`,
      })),
      area,
      obstacles: open.map((o) => o.rect),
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
          ? roomlayoutCopy.presence.seatLabel(seat.code, state, view.name, seatPresence)
          : roomlayoutCopy.seatLabel(seat.code, state, view.name);
        const label = seat.devicesHere
          ? `${baseLabel}, ${roomlayoutCopy.devicesHereLabel}`
          : baseLabel;
        // The hover/focus tag of a placed seat sits where the visible tag is and shows the full name.
        const hoverPos =
          at && at.kind === "tag" ? { left: at.left - box.left, top: at.top - box.top } : null;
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
                className="size-2 shrink-0 rounded-full"
                style={{ backgroundColor: STATUS_DOT[view.state] }}
              />
              <span>{seat.code}</span>
              {view.name ? (
                <span className={always ? undefined : "truncate"}>{view.name}</span>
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
              presence={presence?.[seat.id]}
              awayCue={awayCueOf(seat)}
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
        bubbles &&
        list.seats.map((seat) =>
          bubbles[seat.id] ? (
            <Bubble
              key={`bubble:${seat.id}`}
              text={bubbles[seat.id]}
              box={rect(seat)}
              area={area}
            />
          ) : null,
        )}
    </>
  );
}
