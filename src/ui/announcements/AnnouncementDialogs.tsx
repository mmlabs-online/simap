import { announcementsCopy } from "../copy/announcements";
import { EntityFormDialog } from "../EntityFormDialog";

const copy = announcementsCopy.admin;

type Common = {
  error: string | null;
  submitting: boolean;
  onClose: () => void;
  onSubmit: () => void;
};

/** Confirm before publishing: every member sees the banner again (NTF-02). */
export function PublishConfirmDialog(p: Common & { open: boolean; orgName: string | undefined }) {
  if (!p.open) return null;
  const c = copy.confirmPublish;
  return (
    <EntityFormDialog
      open
      title={c.title}
      submitLabel={c.submit}
      submitting={p.submitting}
      submittingLabel={c.submitting}
      dismissible={!p.submitting}
      error={p.error}
      onClose={p.onClose}
      onSubmit={(e) => {
        e.preventDefault();
        p.onSubmit();
      }}
    >
      <p className="text-label text-text-primary">{c.body(p.orgName ?? c.fallbackOrg)}</p>
    </EntityFormDialog>
  );
}

/** Confirm before withdrawing: a withdrawn announcement never comes back. */
export function WithdrawConfirmDialog(p: Common & { title: string | null }) {
  if (p.title === null) return null;
  const c = copy.confirmWithdraw;
  return (
    <EntityFormDialog
      open
      title={c.title}
      submitLabel={c.submit}
      submitting={p.submitting}
      submittingLabel={c.submitting}
      dismissible={!p.submitting}
      error={p.error}
      onClose={p.onClose}
      onSubmit={(e) => {
        e.preventDefault();
        p.onSubmit();
      }}
    >
      <p className="text-label text-text-primary">{c.body(p.title)}</p>
    </EntityFormDialog>
  );
}
