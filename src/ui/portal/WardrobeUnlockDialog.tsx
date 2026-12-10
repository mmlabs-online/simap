"use client";

import { useId } from "react";
import { EntityFormDialog } from "../EntityFormDialog";
import { portalCopy } from "../copy/portal";
import { CookieIcon } from "../CookieIcon";
import { checkReason, type UnlockCheck } from "./wardrobe-shop-state";

const shop = portalCopy.profile.character.shop;

export type WardrobeUnlockDialogProps = {
  item: { name: string; price: number } | null;
  spend: number | null;
  submitting: boolean;
  error: string | null;
  check: UnlockCheck;
  onClose: () => void;
  onConfirm: () => void;
};

/** The confirm step of an Unlock: price, balance after, and that purchases are final. Pure view. */
export function WardrobeUnlockDialog(p: WardrobeUnlockDialogProps) {
  const reasonId = useId();
  const reason = checkReason(p.check);
  const price = p.item?.price ?? 0;
  return (
    <EntityFormDialog
      open={p.item !== null}
      title={shop.confirmTitle(p.item?.name ?? "")}
      submitLabel={shop.confirmSubmit(price)}
      submitting={p.submitting}
      submittingLabel={shop.unlocking}
      dismissible={!p.submitting}
      submitDisabled={!p.check.ok}
      submitDescribedBy={reason ? reasonId : undefined}
      error={p.error}
      onClose={p.onClose}
      onSubmit={(e) => {
        e.preventDefault();
        e.stopPropagation();
        p.onConfirm();
      }}
    >
      <p className="flex items-center gap-1 text-label text-text-primary">
        <CookieIcon className="shrink-0" />
        {shop.confirmPrice(price)}
      </p>
      {p.spend !== null && p.check.ok && (
        <p className="flex items-center gap-1 text-label text-text-primary">
          <CookieIcon className="shrink-0" />
          {shop.confirmAfter(p.spend - price)}
        </p>
      )}
      <p className="text-label text-text-secondary">{shop.final}</p>
      {reason && (
        <p id={reasonId} className="text-caption text-text-secondary">
          {reason}
        </p>
      )}
    </EntityFormDialog>
  );
}
