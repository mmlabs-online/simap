import type { CSSProperties } from "react";
import { confettiParticles } from "@/lib/lottery/winner-moment";

const PARTICLES = 20;

/**
 * The winner's one-shot confetti burst (GAM-04): a fixed screen-px box like `EmoteBadge`, so it keeps its size at
 * every zoom. Callers key it with the draw id, so a re-render never replays it. The animation ends at opacity 0
 * (fill forwards); without motion allowed the particles are not drawn (globals.css).
 */
export function Confetti({ seed, style }: { seed: string; style?: CSSProperties }) {
  return (
    <span
      aria-hidden="true"
      data-confetti={seed}
      className="pointer-events-none absolute z-[5]"
      style={{ width: 0, height: 0, ...style }}
    >
      {confettiParticles(seed, PARTICLES).map((p, i) => (
        <span
          key={i}
          className="confetti-p absolute top-0 left-0"
          style={{
            width: 3,
            height: 3,
            backgroundColor: p.colour,
            offsetPath: `path("M0 0 L${p.dx} ${p.dy}")`,
            animationDelay: `${p.delay}ms`,
          }}
        />
      ))}
    </span>
  );
}
