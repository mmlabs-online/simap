"use client";

import { useEffect, useMemo, useRef } from "react";
import type { CharacterLook } from "@/lib/sprites/character";
import {
  TUG_POSE_SIZE,
  TUG_POSES,
  TUG_ROPE_COLOURS,
  TUG_ROPE_FLOOR_ROWS,
  TUG_ROPE_ROWS,
  TUG_SHEET_URL,
  tugPoseRect,
} from "@/lib/sprites/tug";
import { TUG_LINE, type TugOpponentId } from "@/lib/tug/rules";
import type { Atlas } from "../roomlayout/loadAtlas";
import { tintedFrame } from "../roomlayout/paint";
import { MEMBER_GROUND, memberFigure, type MemberPose } from "./member-figure";

/** What the page knows about the art. Without the atlas or the look the member is a grey box. */
export type TugArt = { atlas: Atlas | null; look: CharacterLook | null; sheetUrl?: string };

/** Art pixels on screen. */
const ZOOM = 2;
/** The drawing has one size, so that the rope meets both sides; it is centred in the sheet. */
const WIDTH = 272;
const HEIGHT = 156;
const GROUND = 146;
const POSE = TUG_POSE_SIZE * ZOOM;
const OPPONENT_X = WIDTH - POSE;
const OPPONENT_Y = GROUND - POSE;
/** The middle and the thickness of the rope where it enters the opponent's frame. */
const ROPE_Y = OPPONENT_Y + ((TUG_ROPE_ROWS[0] + TUG_ROPE_ROWS[1] + 1) / 2) * ZOOM;
const ROPE_W = (TUG_ROPE_ROWS[1] - TUG_ROPE_ROWS[0] + 1) * ZOOM;
/** The middle of the slack rope in the win and lose frames. */
const LAID_Y = OPPONENT_Y + ((TUG_ROPE_FLOOR_ROWS[0] + TUG_ROPE_FLOOR_ROWS[1] + 1) / 2) * ZOOM;
/** Left edge of the member's 32 px cell and where its hands are, in the cell's art pixels. */
const MEMBER_X = 12;
const MEMBER_Y = GROUND - MEMBER_GROUND * ZOOM;
const HANDS: Record<"walk" | "brace", [number, number]> = { walk: [18, 23], brace: [19, 26] };
/** How far both sides move when the rope is at a line, px. */
const SLIDE = 18;

const point = ([x, y]: [number, number]) => `${MEMBER_X + x * ZOOM},${MEMBER_Y + y * ZOOM}`;

/** The sheet's own rope: dark edge, tan cord and its twist. */
function Rope({ d }: { d: string }) {
  return (
    <g fill="none" strokeLinejoin="round">
      <path d={d} stroke={TUG_ROPE_COLOURS.edge} strokeWidth={ROPE_W} />
      <path d={d} stroke={TUG_ROPE_COLOURS.cord} strokeWidth={ROPE_W - 2 * ZOOM} />
      <path d={d} stroke={TUG_ROPE_COLOURS.twist} strokeWidth={ZOOM} strokeDasharray="4 4" />
    </g>
  );
}

function Layer({ children }: { children: React.ReactNode }) {
  return (
    <svg
      aria-hidden="true"
      className="absolute inset-0 overflow-visible"
      width={WIDTH}
      height={HEIGHT}
    >
      {children}
    </svg>
  );
}

/** Two fists round the rope, one ahead of the other, so that the member holds it. */
function Hands({ at: [x, y], skin }: { at: [number, number]; skin: string }) {
  const left = MEMBER_X + x * ZOOM;
  const top = MEMBER_Y + y * ZOOM;
  return (
    <g data-tug-hands="" fill={skin} stroke={TUG_ROPE_COLOURS.edge} strokeWidth={ZOOM}>
      <rect x={left - 6} y={top - 3} width={6} height={8} rx={ZOOM} />
      <rect x={left} y={top - 6} width={6} height={8} rx={ZOOM} />
    </g>
  );
}

function Member({ art, pose }: { art: TugArt; pose: MemberPose }) {
  const { atlas, look } = art;
  const figure = useMemo(
    () => (atlas && look ? memberFigure(atlas.manifest, look) : null),
    [atlas, look],
  );
  const ref = useRef<HTMLCanvasElement>(null);
  useEffect(() => {
    const ctx = ref.current?.getContext("2d");
    if (!ctx || !atlas || !figure) return;
    ctx.clearRect(0, 0, figure.box.w, figure.box.h);
    ctx.imageSmoothingEnabled = false;
    for (const op of figure.poses[pose]) {
      const src = tintedFrame(atlas, op.key, op.tint);
      if (src) ctx.drawImage(src, op.dx, op.dy);
    }
  }, [atlas, figure, pose]);
  if (!figure)
    return (
      <span
        data-tug-member="box"
        className="absolute rounded-md bg-border-strong"
        style={{ left: MEMBER_X + 18, top: GROUND - 40, width: 28, height: 40 }}
      />
    );
  return (
    <canvas
      ref={ref}
      data-tug-member={pose}
      width={figure.box.w}
      height={figure.box.h}
      className="absolute"
      style={{
        left: MEMBER_X + figure.box.x * ZOOM,
        top: MEMBER_Y + figure.box.y * ZOOM,
        width: figure.box.w * ZOOM,
        height: figure.box.h * ZOOM,
        imageRendering: "pixelated",
      }}
    />
  );
}

function Opponent({ id, pose, sheetUrl }: { id: TugOpponentId; pose: string; sheetUrl: string }) {
  const rect = tugPoseRect(id, pose) ?? tugPoseRect(id, "pull.0")!;
  const rows = Object.values(TUG_POSES);
  const columns = Math.max(...rows.map((r) => r.length));
  return (
    <span
      data-tug-opponent={`${id} ${pose}`}
      className="absolute"
      style={{
        left: OPPONENT_X,
        top: OPPONENT_Y,
        width: POSE,
        height: POSE,
        backgroundImage: `url(${sheetUrl})`,
        backgroundPosition: `${-rect.x * ZOOM}px ${-rect.y * ZOOM}px`,
        backgroundSize: `${columns * POSE}px ${rows.length * POSE}px`,
        imageRendering: "pixelated",
      }}
    />
  );
}

/** The opponent on the right, the member on the left and the rope between them (GAM-19). Decorative. */
export function TugStage(p: {
  art: TugArt;
  opponent: TugOpponentId;
  pose: string;
  member: MemberPose;
  /** The rope, positive towards the member. */
  pos: number;
  /** The match is over: the rope is slack. It lies on the floor if the pose is "win" or "lose". */
  slack?: boolean;
  /** Both sides stay where they are. */
  still?: boolean;
  /** Classes of the frame, for a warning. */
  frame?: string;
  children?: React.ReactNode;
}) {
  const hands = p.member === "brace" ? HANDS.brace : HANDS.walk;
  const clamped = Math.max(-TUG_LINE, Math.min(TUG_LINE, p.pos));
  const slide = p.still || p.slack ? 0 : (-clamped / TUG_LINE) * SLIDE;
  const floor = GROUND - ROPE_W / 2;
  const laid = p.slack && (p.pose === "win" || p.pose === "lose");
  return (
    <div
      className={`relative flex-none overflow-hidden rounded-xl border-4 tight:[zoom:0.5] ${p.frame ?? "border-transparent"}`}
    >
      <div className="relative bg-tile" style={{ height: HEIGHT }}>
        <div
          aria-hidden="true"
          className="absolute inset-x-0 bottom-0 border-t-2 border-border-strong bg-room-floor"
          style={{ height: HEIGHT - GROUND + 8 }}
        />
        {/* The line on the floor both sides are measured against. */}
        <span
          aria-hidden="true"
          className="absolute bottom-0 left-1/2 w-1 -translate-x-1/2 bg-surface"
          style={{ height: HEIGHT - GROUND + 6 }}
        />
        <div
          aria-hidden="true"
          className="absolute top-0 left-1/2 transition-transform duration-100 ease-linear narrow:origin-bottom narrow:scale-85"
          style={{
            width: WIDTH,
            height: HEIGHT,
            marginLeft: -WIDTH / 2,
            translate: `${slide}px 0`,
          }}
        >
          <Layer>
            {laid ? (
              <Rope d={`M${MEMBER_X - 8},${LAID_Y} H${OPPONENT_X + 4}`} />
            ) : p.slack ? (
              <Rope
                d={`M${MEMBER_X - 8},${floor} H48 C100,${floor} 96,${ROPE_Y} ${OPPONENT_X},${ROPE_Y} h4`}
              />
            ) : (
              <Rope d={`M${MEMBER_X - 8},${floor} h14 L${point(hands)}`} />
            )}
          </Layer>
          <Member art={p.art} pose={p.member} />
          {!p.slack && (
            <Layer>
              <Rope d={`M${point(hands)} L${OPPONENT_X - 12},${ROPE_Y} H${OPPONENT_X + 6}`} />
              {p.art.look && <Hands at={hands} skin={p.art.look.skin} />}
            </Layer>
          )}
          <Opponent id={p.opponent} pose={p.pose} sheetUrl={p.art.sheetUrl ?? TUG_SHEET_URL} />
        </div>
        {p.children}
      </div>
    </div>
  );
}
