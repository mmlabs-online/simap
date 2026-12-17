"use client";

import { useEffect, useRef, useState } from "react";
import { portalCopy } from "../copy/portal";
import type { PhotoCheck } from "./profile-photo";
import { photoErrorMessage, preparePhoto } from "./profile-photo";
import type { PhotoDraft } from "./photo-draft";
import { shownPhotoUrl } from "./photo-draft";
import { ProfilePhotoSection } from "./ProfilePhotoSection";
import { useOwnPhoto } from "./useOwnPhoto";

/**
 * Connects the photo section to the draft held by the Profile form. Picking a file prepares it and stages it; the
 * upload (or removal) happens only when the form saves (SIM-225).
 */
export function ProfilePhoto({
  name,
  draft,
  onStage,
  onStageRemove,
  formBusy,
}: {
  name: string;
  draft: PhotoDraft;
  onStage: (check: PhotoCheck) => void;
  onStageRemove: () => void;
  formBusy: boolean;
}) {
  const photo = useOwnPhoto();
  const [processing, setProcessing] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const mounted = useRef(true);

  useEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
    };
  }, []);

  if (!photo) return null;

  const pick = async (file: File) => {
    if (processing) return;
    setProcessing(true);
    setError(null);
    const check = await preparePhoto(file);
    if (!mounted.current) return;
    if (check.ok) onStage(check);
    else setError(photoErrorMessage(check.code));
    setProcessing(false);
  };

  return (
    <ProfilePhotoSection
      name={name}
      url={shownPhotoUrl(draft, photo.url)}
      status={photo.status}
      busy={processing ? "processing" : null}
      disabled={formBusy}
      error={error}
      notice={
        draft.kind === "replace"
          ? portalCopy.profile.photo.pendingNew
          : draft.kind === "remove"
            ? portalCopy.profile.photo.pendingRemove
            : null
      }
      onPick={(file) => void pick(file)}
      onRemove={() => {
        setError(null);
        onStageRemove();
      }}
    />
  );
}
