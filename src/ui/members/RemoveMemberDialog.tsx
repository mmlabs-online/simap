"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { isPermanentRemovalRefusal, runRemoval } from "@/lib/members/removal-flow";
import type { DeactivationImpact, MemberDto } from "@/lib/members/types";
import { getAuthRuntime } from "../auth/runtime";
import { apiErrorMessage } from "../copy/api";
import { membersCopy } from "../copy/members";
import { EntityFormDialog } from "../EntityFormDialog";
import { impactLines } from "./deactivate-flow";
import type { MembersApi } from "./members-api";
import { removalOutcomeMessage, removeStep } from "./remove-flow";

/** Admin removal: release seats and devices, remove the person from the org in Identity, record it. Closing reloads. */
export function RemoveMemberDialog({
  member,
  api,
  onClose,
  onDone,
}: {
  member: MemberDto | null;
  api: MembersApi;
  onClose: () => void;
  onDone: () => void;
}) {
  if (!member) return null;
  return (
    <RemoveInner key={member.id} member={member} api={api} onClose={onClose} onDone={onDone} />
  );
}

type Phase = "confirm" | "done" | "stuck";

function RemoveInner({
  member,
  api,
  onClose,
  onDone,
}: {
  member: MemberDto;
  api: MembersApi;
  onClose: () => void;
  onDone: () => void;
}) {
  const [impact, setImpact] = useState<DeactivationImpact | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [phase, setPhase] = useState<Phase>("confirm");
  const [retried, setRetried] = useState(false);
  const busy = useRef(false);
  const d = membersCopy.removeDialog;

  const loadImpact = useCallback(async () => {
    const r = await api.impact(member.id);
    if (r.ok) return setImpact(r.value);
    if (r.code === "not_found") return onDone();
    setError(apiErrorMessage(r.code));
  }, [api, member.id, onDone]);

  useEffect(() => {
    void loadImpact();
  }, [loadImpact]);

  const step = impact ? removeStep(impact, member.removalPending || retried) : null;

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    if (phase !== "confirm") return onDone();
    if (busy.current || !step) return;
    const rt = getAuthRuntime();
    const accountId = rt.store.accountId();
    const orgId = rt.store.orgId();
    if (!accountId || !orgId) return setError(d.noSession);
    busy.current = true;
    setError(null);
    setSubmitting(true);
    try {
      const out = await runRemoval({
        requestRemoval: () => api.requestRemoval(member.id),
        removeInIdentity: (userId) => rt.client.removeMember({ accountId, orgId, userId }),
        recordRemoved: () => api.recordRemoved(member.id),
      });
      if (out.kind === "done") {
        setPhase("done");
        return setError(null);
      }
      if (out.kind === "releaseFailed" && out.code === "not_found") return onDone();
      if (out.kind !== "releaseFailed") setRetried(true);
      if (out.kind === "identityFailed" && isPermanentRemovalRefusal(out.error.code)) {
        setPhase("stuck");
      }
      setError(removalOutcomeMessage(out, member.displayName));
    } finally {
      busy.current = false;
      setSubmitting(false);
    }
  }

  const finished = phase !== "confirm";
  return (
    <EntityFormDialog
      open
      title={d.title}
      submitLabel={
        finished
          ? d.close
          : step === "retry"
            ? d.retry
            : step === "release"
              ? d.submitRelease
              : d.submit
      }
      submitting={submitting || (!impact && !finished)}
      submittingLabel={d.working}
      dismissible={!submitting}
      showCancel={!finished}
      error={phase === "done" ? null : error}
      onClose={finished ? onDone : onClose}
      onSubmit={submit}
    >
      <div className="text-label text-text-primary">
        {phase === "done" ? (
          <p>{d.done(member.displayName)}</p>
        ) : (
          impact && (
            <>
              {step === "release" ? (
                <>
                  <p>{d.releaseIntro(member.displayName)}</p>
                  <ul className="list-disc pl-5 mt-1">
                    {impactLines(impact).map((line) => (
                      <li key={line}>{line}</li>
                    ))}
                  </ul>
                  <p className="mt-2">{d.releaseBody}</p>
                </>
              ) : (
                <p>{d.plainBody(member.displayName)}</p>
              )}
              <p className="mt-2">{d.note}</p>
            </>
          )
        )}
      </div>
    </EntityFormDialog>
  );
}
