/**
 * Dev demos only: a stand-in profile photo (an SVG data URL with a gradient and a head and shoulders shape), so
 * screenshots show the photo path of the avatars without a database or uploaded files (D227).
 */
const COLORS = ["darkorange", "royalblue", "seagreen", "mediumvioletred", "slateblue"];

export function demoPhotoUrl(i: number): string {
  const c = COLORS[i % COLORS.length];
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 64 64"><defs><linearGradient id="g" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="${c}"/><stop offset="1" stop-color="midnightblue"/></linearGradient></defs><rect width="64" height="64" fill="url(#g)"/><circle cx="32" cy="26" r="11" fill="peachpuff"/><rect x="14" y="40" width="36" height="24" rx="12" fill="peachpuff"/></svg>`;
  return `data:image/svg+xml,${encodeURIComponent(svg)}`;
}
