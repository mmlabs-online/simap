import { MEMBER_SIGNAL_KINDS, type MemberSignalKind } from "@/lib/realtime/signal";
import { isCanonicalUuid } from "./uuid";

export type MemberSignal = { org: string; member: string; kind: MemberSignalKind };

const MAX_LEN = 512;

/** Parses a NOTIFY payload; null for anything that is not exactly `{org, member, kind}`. */
export function parseMemberSignal(text: unknown): MemberSignal | null {
  if (typeof text !== "string" || text.length > MAX_LEN) return null;
  let v: unknown;
  try {
    v = JSON.parse(text);
  } catch {
    return null;
  }
  if (typeof v !== "object" || v === null || Array.isArray(v)) return null;
  const o = v as Record<string, unknown>;
  const keys = Object.keys(o);
  if (
    keys.length !== 3 ||
    !keys.includes("org") ||
    !keys.includes("member") ||
    !keys.includes("kind")
  ) {
    return null;
  }
  if (!isCanonicalUuid(o.org) || !isCanonicalUuid(o.member)) return null;
  if (!(MEMBER_SIGNAL_KINDS as readonly unknown[]).includes(o.kind)) return null;
  return { org: o.org, member: o.member, kind: o.kind as MemberSignalKind };
}
