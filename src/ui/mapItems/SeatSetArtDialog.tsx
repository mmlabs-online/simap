"use client";

import { useId, useRef, useState } from "react";
import type { SeatSetArtRole, SeatSetDto } from "@/lib/seat-sets/types";
import type { Direction } from "@/lib/sprites/types";
import { mapItemsCopy } from "../copy/mapItems";
import { Button } from "../Button";
import { EntityFormDialog } from "../EntityFormDialog";
import { Radios } from "./Radios";
import type { SeatSetsApi } from "./seat-sets-api";
import { useSeatSetImages } from "./useSeatSetImages";
import {
  checkSeatSetImage,
  initialSetArtDir,
  setArtDirOptions,
  setArtErrorMessage,
  setArtOf,
  setArtOutcome,
  setArtSections,
  setArtSize,
  type SetArtAct,
  type SetArtReload,
  type SetArtSection,
} from "./seat-set-art";

const copy = mapItemsCopy.seatSets.art;
const art = mapItemsCopy.art;
const ed = mapItemsCopy.editor;
const NOTE = "text-caption font-medium text-text-secondary";

export type SeatSetArtDialogViewProps = {
  set: SeatSetDto;
  dir: Direction;
  dirOptions: readonly Direction[];
  sections: readonly SetArtSection[];
  imageUrl: (role: SeatSetArtRole, dir: Direction) => string | null;
  busy: boolean;
  errors: Partial<Record<SeatSetArtRole, string>>;
  status: string | null;
  onDir: (dir: Direction) => void;
  onChoose: (role: SeatSetArtRole, file: File) => void;
  onRemove: (role: SeatSetArtRole) => void;
  onClose: () => void;
};

function RoleSection({ section, p }: { section: SetArtSection; p: SeatSetArtDialogViewProps }) {
  const { role } = section;
  const { dir, busy } = p;
  const headingId = useId();
  const fileRef = useRef<HTMLInputElement>(null);
  const name = copy.roles[role];
  const roleLower = name.toLowerCase();
  const dirLabel = art.dirs[dir];
  const error = p.errors[role];
  let body: React.ReactNode;
  if (!section.dirs.includes(dir)) {
    body = <p className={NOTE}>{copy.dirNotUsed}</p>;
  } else {
    const { hasImage } = setArtOf(p.set)[role][dir];
    const url = p.imageUrl(role, dir);
    const size = setArtSize(role, dir);
    const preview = (scale: 1 | 2) => {
      const label = scale === 1 ? art.scale1 : art.scale2;
      return (
        <figure key={scale} className="m-0 flex flex-col items-center gap-1">
          {url ? (
            // eslint-disable-next-line @next/next/no-img-element
            <img
              src={url}
              alt={`${name} ${dirLabel} ${label}`}
              style={{ imageRendering: "pixelated", width: size.w * scale }}
            />
          ) : (
            <p className={NOTE}>{art.previewNA}</p>
          )}
          <figcaption className="text-caption text-text-secondary">{label}</figcaption>
        </figure>
      );
    };
    body = (
      <>
        {hasImage ? (
          <div className="flex max-w-full items-end gap-6 overflow-x-auto">
            {preview(2)}
            {preview(1)}
          </div>
        ) : (
          <p className={NOTE}>{copy.noImage}</p>
        )}
        <p className={NOTE}>{art.size(size.w, size.hMin, size.hMax)}</p>
        <div className="flex flex-wrap gap-2">
          <Button
            variant="tonal"
            size="sm"
            disabled={busy}
            aria-label={copy.chooseLabel(roleLower, dirLabel)}
            onClick={() => fileRef.current?.click()}
          >
            {ed.choosePng}
          </Button>
          <input
            type="file"
            accept="image/png"
            hidden
            ref={fileRef}
            disabled={busy}
            onChange={(e) => {
              const file = e.target.files?.[0];
              e.target.value = "";
              if (file) p.onChoose(role, file);
            }}
          />
          <Button
            variant="outlined"
            size="sm"
            disabled={busy || !hasImage}
            aria-label={copy.removeLabel(roleLower, dirLabel)}
            onClick={() => p.onRemove(role)}
          >
            {copy.remove}
          </Button>
        </div>
      </>
    );
  }
  return (
    <section aria-labelledby={headingId} className="flex flex-col gap-2">
      <h3 id={headingId} className="text-label font-semibold text-text-primary">
        {name}
      </h3>
      {body}
      {error && (
        <p role="alert" className="text-label font-semibold text-danger">
          {error}
        </p>
      )}
    </section>
  );
}

/** The Art dialog of a seat set. Props only, so the markup can be tested without effects. */
export function SeatSetArtDialogView(p: SeatSetArtDialogViewProps) {
  return (
    <EntityFormDialog
      open
      title={copy.title(p.set.name)}
      submitLabel={copy.done}
      showCancel={false}
      dismissible={!p.busy}
      scrollable
      onClose={p.onClose}
      onSubmit={(e) => {
        e.preventDefault();
        p.onClose();
      }}
    >
      <p className={NOTE}>{copy.intro}</p>
      {p.sections.length === 0 && <p className={NOTE}>{copy.noRoles}</p>}
      {p.dirOptions.length > 1 && (
        <Radios
          label={ed.dirsLabel}
          value={p.dir}
          disabled={p.busy}
          onSelect={p.onDir}
          className="flex gap-2"
          options={p.dirOptions.map((d) => ({ id: d, label: art.dirs[d] }))}
        />
      )}
      {p.sections.map((s) => (
        <RoleSection key={s.role} section={s} p={p} />
      ))}
      {p.status && (
        <p role="status" className={NOTE}>
          {p.status}
        </p>
      )}
    </EntityFormDialog>
  );
}

/** The Art dialog with its uploads. `set` is the live object from the list, so a reload refreshes the previews. */
export function SeatSetArtDialog({
  api,
  set,
  onReload,
  onClose,
  onGone,
}: {
  api: SeatSetsApi;
  set: SeatSetDto;
  onReload: SetArtReload;
  onClose: () => void;
  onGone: () => void;
}) {
  const sections = setArtSections(set);
  const dirOptions = setArtDirOptions(sections);
  const [dir, setDir] = useState<Direction>(() => initialSetArtDir(dirOptions));
  const [busy, setBusy] = useState(false);
  const [errors, setErrors] = useState<Partial<Record<SeatSetArtRole, string>>>({});
  const [status, setStatus] = useState<string | null>(null);
  const inFlight = useRef(false);
  const imageUrl = useSeatSetImages(api, set);

  async function run(role: SeatSetArtRole, removed: boolean, act: SetArtAct) {
    if (inFlight.current) return;
    inFlight.current = true;
    setBusy(true);
    setErrors((e) => ({ ...e, [role]: undefined }));
    setStatus(null);
    try {
      const result = await act();
      if (!result) return;
      const outcome = setArtOutcome(result, role, dir);
      if (outcome.kind === "gone") return onGone();
      if (outcome.kind === "error") {
        setErrors((e) => ({ ...e, [role]: outcome.message }));
        return;
      }
      await onReload();
      if (outcome.kind === "reload") setErrors((e) => ({ ...e, [role]: outcome.message }));
      else
        setStatus(
          removed
            ? copy.removedStatus(copy.roles[role], art.dirs[dir])
            : copy.savedStatus(copy.roles[role], art.dirs[dir]),
        );
    } finally {
      inFlight.current = false;
      setBusy(false);
    }
  }

  return (
    <SeatSetArtDialogView
      set={set}
      dir={dir}
      dirOptions={dirOptions}
      sections={sections}
      imageUrl={imageUrl}
      busy={busy}
      errors={errors}
      status={status}
      onDir={setDir}
      onClose={onClose}
      onChoose={(role, file) =>
        void run(role, false, async () => {
          const checked = await checkSeatSetImage(file, role, dir);
          if (!checked.ok) {
            setErrors((e) => ({
              ...e,
              [role]: setArtErrorMessage(checked.code, role, dir, checked.px),
            }));
            return null;
          }
          return api.putImage(set.id, role, dir, checked.bytes);
        })
      }
      onRemove={(role) => void run(role, true, () => api.deleteImage(set.id, role, dir))}
    />
  );
}
