import { IMAGE_LIMITS } from "./contract";

export type ImageRefusal = "type" | "too_large" | "empty" | "too_many";

export type CheckedImages<F> = { accepted: F[]; refused: { name: string; reason: ImageRefusal }[] };

type FileLike = { name: string; size: number; type: string };

/**
 * Splits picked files into accepted and refused. `existing` is how many images are already added, so the count cap
 * covers the whole report. The type check uses `file.type` only; org-admin-api checks the content.
 */
export function checkImages<F extends FileLike>(
  existing: number,
  picked: readonly F[],
): CheckedImages<F> {
  const accepted: F[] = [];
  const refused: CheckedImages<F>["refused"] = [];
  for (const f of picked) {
    const reason: ImageRefusal | null = !(IMAGE_LIMITS.types as readonly string[]).includes(f.type)
      ? "type"
      : f.size === 0
        ? "empty"
        : f.size > IMAGE_LIMITS.maxBytes
          ? "too_large"
          : existing + accepted.length >= IMAGE_LIMITS.maxCount
            ? "too_many"
            : null;
    if (reason) refused.push({ name: f.name, reason });
    else accepted.push(f);
  }
  return { accepted, refused };
}

export function formatBytes(n: number): string {
  if (n < 1024) return `${n} B`;
  if (n < 1024 * 1024) return `${(n / 1024).toFixed(n < 10240 ? 1 : 0)} KB`;
  return `${(n / (1024 * 1024)).toFixed(1)} MB`;
}
