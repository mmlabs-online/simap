import { isPermanentRemovalRefusal, type RemovalOutcome } from "@/lib/members/removal-flow";
import type { DeactivationImpact } from "@/lib/members/types";
import { apiErrorMessage } from "../copy/api";
import { authErrorMessage } from "../copy/auth";
import { membersCopy } from "../copy/members";
import { deactivateStep } from "./deactivate-flow";

/** `retry` for a member already marked pending; otherwise `release` when seats or devices need releasing. */
export function removeStep(
  impact: DeactivationImpact,
  pending: boolean,
): "retry" | "release" | "plain" {
  return pending ? "retry" : deactivateStep(impact);
}

/** English text for a finished run. Only the display name is interpolated; no server text. */
export function removalOutcomeMessage(outcome: RemovalOutcome, name: string): string {
  const d = membersCopy.removeDialog;
  switch (outcome.kind) {
    case "done":
      return d.done(name);
    case "releaseFailed":
      return outcome.code === "cannot_deactivate_self"
        ? d.selfRefused
        : apiErrorMessage(outcome.code);
    case "identityFailed":
      return `${authErrorMessage(outcome.error)} ${
        isPermanentRemovalRefusal(outcome.error.code) ? d.reactivateHint : d.pendingNote
      }`;
    case "recordFailed":
      return `${apiErrorMessage(outcome.code)} ${d.pendingNote}`;
  }
}
