/**
 * Pixel cookie icon (SIM-189, PTS-11). Decorative: it always sits next to the word "cookie(s)" or an
 * amount plus the word, never alone. Not for clean-kit Admin tables or the nav rail. Integer scale only.
 */
export function CookieIcon({ size = 1, className }: { size?: 1 | 2; className?: string }) {
  const px = 16 * size;
  return (
    // eslint-disable-next-line @next/next/no-img-element -- static pixel art, no optimisation wanted
    <img
      src="/sprites/cookie.png"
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
