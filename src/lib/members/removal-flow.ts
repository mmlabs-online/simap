import type { AuthError } from "@/lib/identity/types";
import type { MemberRemovalResponse } from "./types";

type Step<T> = { ok: true; value: T } | { ok: false; code: string };

export type RemovalOutcome =
  | { kind: "done" }
  | { kind: "releaseFailed"; code: string }
  | { kind: "identityFailed"; error: AuthError }
  | { kind: "recordFailed"; code: string };

export type RemovalDeps = {
  /** simap: release and deactivate, mark pending, return the Identity user id. */
  requestRemoval(): Promise<Step<MemberRemovalResponse>>;
  /** Identity: remove the user from the org. Rejects with an `AuthError`. */
  removeInIdentity(sub: string): Promise<void>;
  /** simap: record that Identity confirmed the removal. */
  recordRemoved(): Promise<Step<unknown>>;
};

/** Refusals a retry cannot fix; the Admin reactivates the member instead. */
const PERMANENT = ["last_org_owner", "member_outranks_caller", "self_removal_forbidden"];
export const isPermanentRemovalRefusal = (code: string): boolean => PERMANENT.includes(code);

const isAuthError = (e: unknown): e is AuthError =>
  typeof e === "object" && e !== null && typeof (e as { code?: unknown }).code === "string";

/**
 * Steps: simap release, Identity removal, simap record. A step runs only when the one before it succeeded. A retry is
 * a fresh run: step 1 is a no-op on the server, so no `sub` is cached. Never throws.
 */
export async function runRemoval(deps: RemovalDeps): Promise<RemovalOutcome> {
  let first: Step<MemberRemovalResponse>;
  try {
    first = await deps.requestRemoval();
  } catch {
    return { kind: "releaseFailed", code: "internal" };
  }
  if (!first.ok) return { kind: "releaseFailed", code: first.code };
  try {
    await deps.removeInIdentity(first.value.sub);
  } catch (e) {
    // Already removed (for example a retry after a failed record): counts as done, here only.
    if (!(isAuthError(e) && e.code === "member_not_found")) {
      return { kind: "identityFailed", error: isAuthError(e) ? e : { code: "unknown" } };
    }
  }
  try {
    const rec = await deps.recordRemoved();
    return rec.ok ? { kind: "done" } : { kind: "recordFailed", code: rec.code };
  } catch {
    return { kind: "recordFailed", code: "internal" };
  }
}
