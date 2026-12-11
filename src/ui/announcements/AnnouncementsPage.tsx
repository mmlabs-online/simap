"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import type { AdminAnnouncement } from "@/lib/announcements/types";
import { useApiFetch } from "../auth/api-fetch-context";
import { announcementsCopy } from "../copy/announcements";
import { usePointsHistory } from "../points/usePointsHistory";
import { useSession } from "../session";
import {
  EMPTY_DRAFT,
  editIds,
  fieldErrors,
  fieldForCode,
  settleIds,
  startIds,
  toPublishInput,
  type AnnouncementDraft,
  type AnnouncementField,
  type FieldErrors,
  type PublishIds,
} from "./announcement-form";
import { createAnnouncementsApi } from "./announcements-api";
import {
  canManageAnnouncements,
  currentOf,
  publishErrorText,
  withdrawErrorText,
} from "./announcements-state";
import { PublishConfirmDialog, WithdrawConfirmDialog } from "./AnnouncementDialogs";
import { useAnnouncements } from "./AnnouncementsProvider";
import { AnnouncementsView, type HistoryViewState } from "./AnnouncementsView";

const copy = announcementsCopy.admin;
const noop = () => {};
const gen = () => crypto.randomUUID();
const NO_HISTORY: HistoryViewState = {
  status: "loading",
  items: [],
  errorCode: null,
  hasMore: false,
  loadingMore: false,
  moreErrorCode: null,
};

/** Announcements page. Below Admin it shows the no-access message and mounts no data hook. */
export function AnnouncementsPage() {
  const session = useSession();
  if (!canManageAnnouncements(session?.tier)) {
    return (
      <AnnouncementsView
        access="forbidden"
        history={NO_HISTORY}
        current={null}
        draft={EMPTY_DRAFT}
        errors={{}}
        notice={null}
        withdrawing={false}
        onRetry={noop}
        onLoadMore={noop}
        onField={noop}
        onPublish={noop}
        onWithdraw={noop}
      />
    );
  }
  return <AnnouncementsLoaded />;
}

type Confirm = "publish" | { withdraw: AdminAnnouncement } | null;

function AnnouncementsLoaded() {
  const session = useSession();
  const apiFetch = useApiFetch();
  const { announceChanged } = useAnnouncements();
  const api = useMemo(() => createAnnouncementsApi(apiFetch), [apiFetch]);
  const history = usePointsHistory<AdminAnnouncement>(api.history);

  const [draft, setDraft] = useState<AnnouncementDraft>(EMPTY_DRAFT);
  const [showErrors, setShowErrors] = useState(false);
  const [serverErrors, setServerErrors] = useState<FieldErrors>({});
  const [ids, setIds] = useState<PublishIds>(() => startIds(gen));
  const idsRef = useRef(ids);
  const [confirm, setConfirm] = useState<Confirm>(null);
  const [submitting, setSubmitting] = useState(false);
  const [dialogError, setDialogError] = useState<string | null>(null);
  const [notice, setNotice] = useState<{ tone: "success" | "error"; text: string } | null>(null);
  const busy = useRef(false);
  const mounted = useRef(true);
  useEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
    };
  }, []);

  const setBothIds = useCallback((next: PublishIds) => {
    idsRef.current = next;
    setIds(next);
  }, []);

  const onField = (field: AnnouncementField, value: string) => {
    setDraft((d) => ({ ...d, [field]: value }));
    setServerErrors((e) => {
      if (e[field] === undefined) return e;
      const { [field]: _gone, ...rest } = e;
      return rest;
    });
    setBothIds(editIds(idsRef.current, gen));
  };

  const closeDialog = () => {
    setConfirm(null);
    setDialogError(null);
  };

  const onPublish = () => {
    if (Object.keys(fieldErrors(draft)).length > 0) {
      setShowErrors(true);
      return;
    }
    setDialogError(null);
    setConfirm("publish");
  };

  const confirmPublish = async () => {
    if (busy.current) return;
    const input = toPublishInput(draft, idsRef.current.id);
    if (!input) return;
    busy.current = true;
    setSubmitting(true);
    try {
      const r = await api.publish(input);
      setBothIds(settleIds(idsRef.current, r, gen));
      if (!mounted.current) return;
      if (r.ok) {
        setDraft(EMPTY_DRAFT);
        setShowErrors(false);
        setServerErrors({});
        closeDialog();
        setNotice({ tone: "success", text: copy.notices.published });
        void history.reload();
        announceChanged();
      } else {
        const field = fieldForCode(r.code);
        if (field) {
          setServerErrors((e) => ({ ...e, [field]: r.code as FieldErrors[AnnouncementField] }));
          closeDialog();
        } else {
          setDialogError(publishErrorText(r.code));
        }
      }
    } finally {
      busy.current = false;
      if (mounted.current) setSubmitting(false);
    }
  };

  const confirmWithdraw = async (target: AdminAnnouncement) => {
    if (busy.current) return;
    busy.current = true;
    setSubmitting(true);
    try {
      const r = await api.withdraw(target.id);
      if (!mounted.current) return;
      if (r.ok) {
        closeDialog();
        setNotice({ tone: "success", text: copy.notices.withdrawn });
        void history.reload();
        announceChanged();
      } else if (r.code === "not_current" || r.code === "not_found") {
        closeDialog();
        setNotice({ tone: "error", text: withdrawErrorText(r.code) });
        void history.reload();
      } else {
        setDialogError(withdrawErrorText(r.code));
      }
    } finally {
      busy.current = false;
      if (mounted.current) setSubmitting(false);
    }
  };

  const errors: FieldErrors = { ...(showErrors ? fieldErrors(draft) : {}), ...serverErrors };
  const ready = history.status === "ready";
  const withdrawTarget = typeof confirm === "object" && confirm !== null ? confirm.withdraw : null;

  return (
    <>
      <AnnouncementsView
        access="ok"
        history={history}
        current={ready ? currentOf(history.items) : null}
        draft={draft}
        errors={errors}
        notice={notice}
        withdrawing={submitting && withdrawTarget !== null}
        onRetry={() => void history.reload()}
        onLoadMore={() => void history.loadMore()}
        onField={onField}
        onPublish={onPublish}
        onWithdraw={() => {
          const c = currentOf(history.items);
          if (!c) return;
          setDialogError(null);
          setConfirm({ withdraw: c });
        }}
      />
      <PublishConfirmDialog
        open={confirm === "publish"}
        orgName={session?.orgName}
        error={dialogError}
        submitting={submitting}
        onClose={closeDialog}
        onSubmit={() => void confirmPublish()}
      />
      <WithdrawConfirmDialog
        title={withdrawTarget?.title ?? null}
        error={dialogError}
        submitting={submitting}
        onClose={closeDialog}
        onSubmit={() => withdrawTarget && void confirmWithdraw(withdrawTarget)}
      />
    </>
  );
}
