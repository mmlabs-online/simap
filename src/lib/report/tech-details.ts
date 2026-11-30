import type { Tier } from "@/lib/tier";
import { REPORT_LIMITS, type ContextKey } from "./contract";

export type TechLine = { key: ContextKey; value: string };

const ERROR_CODE_RE = /^[a-z0-9_]{1,64}$/;

/** Cuts to `max` code points. */
const cut = (s: string, max: number): string => Array.from(s).slice(0, max).join("");

/**
 * The technical details, in fixed order. The dialog preview renders this array and the request body serialises the
 * same array, so what the member sees is what is sent. Only the path (no query or fragment) is taken from the URL.
 */
export function buildTechDetails(input: {
  pathname: string;
  appVersion: string;
  userAgent: string;
  viewport: { width: number; height: number };
  openedAt: Date;
  tier: Tier;
  errorCode?: string;
}): TechLine[] {
  const max = REPORT_LIMITS.contextValueMax;
  const path = input.pathname.split(/[?#]/)[0] || "/";
  const lines: TechLine[] = [
    { key: "page_path", value: cut(path, max) },
    { key: "app_version", value: cut(input.appVersion, max) },
    { key: "browser", value: cut(input.userAgent, max) },
    {
      key: "viewport",
      value: `${Math.round(input.viewport.width)}x${Math.round(input.viewport.height)}`,
    },
    { key: "occurred_at", value: input.openedAt.toISOString() },
    { key: "tier", value: input.tier },
  ];
  if (input.errorCode !== undefined && ERROR_CODE_RE.test(input.errorCode)) {
    lines.push({ key: "error_code", value: input.errorCode });
  }
  return lines;
}
