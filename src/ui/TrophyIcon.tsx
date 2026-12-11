/**
 * Pixel trophy icon (SIM-200). Decorative: it always sits next to the card title, never alone. Integer scale only.
 */
export function TrophyIcon({ size = 1, className }: { size?: 1 | 2; className?: string }) {
  const px = 16 * size;
  return (
    // eslint-disable-next-line @next/next/no-img-element -- static pixel art, no optimisation wanted
    <img
      src="/sprites/trophy.png"
      alt="" // copy-ok: decorative, empty alt
      aria-hidden="true"
      width={px}
      height={px}
      draggable={false}
      style={{ imageRendering: "pixelated" }}
      className={className}
    />
  );
}
