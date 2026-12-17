"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import type { Tier } from "@/lib/tier";
import { readMeResult } from "@/lib/identity/flow";
import { PHOTO_MIME } from "@/lib/validate/photo";
import { useApiFetch } from "../auth/api-fetch-context";
import { Button } from "../Button";
import { Card } from "../Card";
import { portalCopy } from "../copy/portal";
import { mapPatchResult, profilePatchInit, validateProfileName } from "../org/profile-form";
import { useSession, useShellActions } from "../session";
import {
  canReset,
  isDerived,
  isLoading,
  lookDirty,
  offered,
  pickerLook,
  pickerLookWith,
  pickerPet,
  pickerPetWith,
} from "./pixel-look-state";
import { PixelLookPicker } from "./PixelLookPicker";
import { WardrobeUnlockDialog } from "./WardrobeUnlockDialog";
import { unlockCheck } from "./wardrobe-shop-state";
import { profileOutcome } from "./portal-state";
import { footerStatus, nameDirty } from "./profile-draft";
import { PushCard } from "../push/PushCard";
import {
  commitPhoto,
  discardPhoto,
  NO_PHOTO_DRAFT,
  photoDirty,
  stagePhoto,
  stageRemove,
  type PhotoDraft,
} from "./photo-draft";
import { photoErrorMessage } from "./profile-photo";
import { ProfilePhoto } from "./ProfilePhoto";
import { useOwnPhoto } from "./useOwnPhoto";
import { ProfileTabView } from "./ProfileTabView";
import { usePixelLook } from "./usePixelLook";

type Load =
  | { status: "loading" }
  | { status: "error" }
  | { status: "ready"; name: string; memberId: string | null };

/** The Profile tab: reads the caller's own profile through `/api/me`, then shows the editable form. */
export function ProfileTab() {
  const apiFetch = useApiFetch();
  const session = useSession();
  const [load, setLoad] = useState<Load>({ status: "loading" });
  const mounted = useRef(true);

  useEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
    };
  }, []);

  const read = useCallback(async () => {
    setLoad({ status: "loading" });
    let name: string | undefined;
    let memberId: string | null = null;
    try {
      const read = await readMeResult(await apiFetch("/api/me"));
      name = read.network ? undefined : read.me?.member?.displayName;
      memberId = read.network ? null : (read.me?.member?.id ?? null);
    } catch {
      name = undefined;
    }
    if (mounted.current)
      setLoad(name === undefined ? { status: "error" } : { status: "ready", name, memberId });
  }, [apiFetch]);

  useEffect(() => {
    void read();
  }, [read]);

  if (session === null) return null;
  if (load.status === "loading") {
    return (
      <Card className="h-48 animate-pulse">
        <div aria-busy="true" />
      </Card>
    );
  }
  if (load.status === "error") {
    return (
      <Card className="flex flex-col items-start gap-3 p-4">
        <p role="alert" className="text-label font-semibold text-danger">
          {portalCopy.profile.loadFailed}
        </p>
        <Button variant="tonal" size="sm" onClick={() => void read()}>
          {portalCopy.profile.retry}
        </Button>
      </Card>
    );
  }
  return (
    <ProfileForm
      initialName={load.name}
      memberId={load.memberId}
      email={session.email}
      tier={session.tier}
      orgName={session.orgName}
    />
  );
}

/** Owns the name draft, the character draft, and the single Save changes / Cancel. */
function ProfileForm({
  initialName,
  memberId,
  email,
  tier,
  orgName,
}: {
  initialName: string;
  memberId: string | null;
  email: string;
  tier: Tier;
  orgName?: string;
}) {
  const apiFetch = useApiFetch();
  const look = usePixelLook(memberId);
  const ownPhoto = useOwnPhoto();
  const { setDisplayName } = useShellActions();
  const [photoDraft, setPhotoDraft] = useState<PhotoDraft>(NO_PHOTO_DRAFT);
  const [photoError, setPhotoError] = useState<string | null>(null);
  const draftRef = useRef<PhotoDraft>(NO_PHOTO_DRAFT);
  const [savedName, setSavedName] = useState(initialName);
  const [draftName, setDraftName] = useState(initialName);
  const [nameError, setNameError] = useState<"required" | "invalid" | null>(null);
  const [nameNotice, setNameNotice] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const mounted = useRef(true);

  useEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
      discardPhoto(draftRef.current).revoke.forEach((u) => URL.revokeObjectURL(u));
    };
  }, []);

  const applyPhoto = (step: { draft: PhotoDraft; revoke: string[] }) => {
    step.revoke.forEach((u) => URL.revokeObjectURL(u));
    draftRef.current = step.draft;
    setPhotoDraft(step.draft);
  };

  const hasLook = memberId !== null;
  const dirty =
    nameDirty(draftName, savedName) || (hasLook && lookDirty(look.state)) || photoDirty(photoDraft);

  const saveName = async (value: string) => {
    let r: { res: Response } | { error: unknown };
    try {
      r = { res: await apiFetch("/api/me", profilePatchInit(value)) };
    } catch (error) {
      r = { error };
    }
    return profileOutcome(await mapPatchResult(r));
  };

  const saveAll = async () => {
    if (busy || !dirty) return;
    const nameIsDirty = nameDirty(draftName, savedName);
    const check = nameIsDirty ? validateProfileName(draftName) : null;
    if (check && !check.ok) {
      setNameError(check.error);
      return;
    }
    setBusy(true);
    setNameError(null);
    setNameNotice(null);
    setPhotoError(null);
    const [nameOut, , photoOut] = await Promise.all([
      check ? saveName(check.value) : Promise.resolve(null),
      look.persist(),
      ownPhoto
        ? commitPhoto(draftRef.current, { save: ownPhoto.save, remove: ownPhoto.remove })
        : Promise.resolve(null),
    ]);
    if (photoOut?.ok) {
      if (mounted.current) applyPhoto(photoOut);
      else photoOut.revoke.forEach((u) => URL.revokeObjectURL(u));
    }
    if (!mounted.current) return;
    if (photoOut && !photoOut.ok) setPhotoError(photoErrorMessage(photoOut.code));
    if (nameOut) {
      if (nameOut.fieldError) setNameError(nameOut.fieldError);
      else if (nameOut.notice?.tone === "error") setNameNotice(nameOut.notice.text);
      else if (check?.ok) {
        setSavedName(check.value);
        setDraftName(check.value);
        setDisplayName?.(check.value);
      }
    }
    setBusy(false);
  };

  const cancel = () => {
    setDraftName(savedName);
    setNameError(null);
    setNameNotice(null);
    look.discard();
    setPhotoError(null);
    applyPhoto(discardPhoto(draftRef.current));
  };

  const lookNotice = look.state.notice;
  const errors = [
    nameError ? portalCopy.profile.footer.fixName : null,
    nameNotice,
    photoError,
    hasLook &&
    lookNotice?.tone === "error" &&
    lookNotice.text !== portalCopy.profile.character.loadFailed
      ? lookNotice.text
      : null,
  ].filter((e): e is string => e !== null);

  const locked = busy || look.state.busy !== null || isLoading(look.state);

  return (
    <>
      <form
        noValidate
        onSubmit={(e) => {
          e.preventDefault();
          void saveAll();
        }}
      >
        <ProfileTabView
          name={draftName}
          email={email}
          tier={tier}
          orgName={orgName}
          nameError={nameError}
          onNameChange={(v) => {
            setDraftName(v);
            setNameError(null);
          }}
          busy={busy}
          photo={
            <ProfilePhoto
              name={savedName}
              draft={photoDraft}
              onStage={(check) =>
                applyPhoto(
                  stagePhoto(draftRef.current, check, (bytes, type) =>
                    URL.createObjectURL(new Blob([bytes], { type: PHOTO_MIME[type] })),
                  ),
                )
              }
              onStageRemove={() =>
                applyPhoto(stageRemove(draftRef.current, (ownPhoto?.url ?? null) !== null))
              }
              formBusy={busy}
            />
          }
          character={
            hasLook ? (
              <PixelLookPicker
                groups={
                  look.state.dtos
                    ? offered(look.state.dtos, look.state.saved, look.state.shop)
                    : null
                }
                draft={look.state.draft}
                character={pickerLook(look.state)}
                lookWith={(key, id) => pickerLookWith(look.state, key, id)}
                pet={pickerPet(look.state)}
                petWith={(id) => pickerPetWith(look.state, id)}
                isDerived={isDerived(look.state)}
                optionsStatus={look.state.optionsStatus}
                lookFailed={look.state.lookStatus === "failed"}
                locked={locked}
                canReset={canReset(look.state)}
                atlas={look.atlas}
                atlasFailed={look.atlasFailed}
                onChoose={look.choose}
                onReset={look.resetDraft}
                onRetry={look.retryOptions}
                shop={look.state.shop}
                onUnlock={look.shop.openUnlock}
                onShopRetry={look.shop.retry}
              />
            ) : null
          }
          push={hasLook ? <PushCard /> : null}
          footer={{
            status: footerStatus({ busy, dirty, errors }),
            canSave: dirty,
            canCancel: dirty,
          }}
          onCancel={cancel}
        />
      </form>
      {/* A sibling of the profile form: its own form must not nest in it or bubble a submit into saveAll. */}
      <WardrobeUnlockDialog
        item={look.confirmItem}
        spend={look.state.shop.spend}
        submitting={look.state.shop.unlocking}
        error={look.state.shop.dialogError}
        check={
          look.confirmItem
            ? unlockCheck(look.state.shop, look.confirmItem.price)
            : { ok: false, reason: "loading" }
        }
        onClose={look.shop.closeUnlock}
        onConfirm={() => void look.shop.confirmUnlock()}
      />
    </>
  );
}
