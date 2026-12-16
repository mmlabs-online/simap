"use client";

import { useId, useMemo, useState, type ReactNode } from "react";
import type { PixelLookV2 } from "@/lib/character-look/types";
import type { CharacterLook } from "@/lib/sprites/character";
import { Button } from "../Button";
import { Pill } from "../Chip";
import { portalCopy } from "../copy/portal";
import { Icon } from "../Icon";
import { CookieIcon } from "../CookieIcon";
import { SectionCard } from "../SectionCard";
import type { Atlas } from "../roomlayout/loadAtlas";
import { LookStage } from "./LookStage";
import { PreviewCanvas } from "./PreviewCanvas";
import { petOps, posePreview, type PoseCell } from "./pixel-look-preview";
import type { Offer, Offered, PickerPet, PixelLookKey } from "./pixel-look-state";
import { checkReason, unlockCheck, type ShopState } from "./wardrobe-shop-state";

const copy = portalCopy.profile.character;

const swatchClass =
  "relative inline-flex min-h-control min-w-control cursor-pointer items-center justify-center rounded-md has-[:checked]:ring-2 has-[:checked]:ring-pixel-primary has-[:focus-visible]:outline-2 has-[:focus-visible]:outline-offset-2 has-[:focus-visible]:outline-focus has-[:disabled]:cursor-not-allowed";

const cardClass =
  "relative flex min-h-control min-w-control cursor-pointer flex-col items-center justify-center gap-1 rounded-md border border-divider bg-surface p-2 has-[:checked]:border-pixel-primary has-[:checked]:ring-2 has-[:checked]:ring-pixel-primary has-[:focus-visible]:outline-2 has-[:focus-visible]:outline-offset-2 has-[:focus-visible]:outline-focus has-[:disabled]:cursor-not-allowed";

const COLOUR_GROUPS = ["skin", "hair", "shirt", "pants"] as const;
const CARD_GROUPS = ["style", "top", "headwear", "face", "pet"] as const;

export type PixelLookPickerProps = {
  /** The visible choices per group; null until the org's lists are loaded. */
  groups: Offered | null;
  draft: PixelLookV2 | null;
  /** The draft as a character; null until ready. */
  character: CharacterLook | null;
  /** The character with one key set to a choice (null clears an optional key), for the choice cards. */
  lookWith: (key: PixelLookKey, id: string | null) => CharacterLook | null;
  /** The pet the draft equips (drawn beside the character); null for none. */
  pet: PickerPet | null;
  /** The pet the draft would have with one pet chosen, for the pet cards. */
  petWith: (id: string) => PickerPet | null;
  isDerived: boolean;
  optionsStatus: "loading" | "ready" | "failed";
  lookFailed: boolean;
  /** True while any save runs or the draft is loading: the radios and Reset are disabled. */
  locked: boolean;
  canReset: boolean;
  atlas: Atlas | null;
  atlasFailed: boolean;
  onChoose: (key: PixelLookKey, id: string | null) => void;
  onReset: () => void;
  onRetry: () => void;
  /** The points shop (PTS-09). Nothing of it shows while `shop.on` is false. */
  shop: ShopState;
  onUnlock: (id: string) => void;
  onShopRetry: () => void;
};

/** A small decorative figure of a look (front, standing); nothing without art. */
function Figure({
  atlas,
  look,
  label,
}: {
  atlas: Atlas | null;
  look: CharacterLook | null;
  label: string;
}) {
  const box = useMemo(
    () =>
      atlas && look
        ? (posePreview(atlas.manifest, look, { anim: "stand", dir: "s", frame: 0 })?.box ?? null)
        : null,
    [atlas, look],
  );
  return atlas && box ? (
    <PreviewCanvas atlas={atlas} box={box} scale={1} label={label} decorative />
  ) : null;
}

/** A small decorative figure of a pet (sitting, front); nothing without art. */
function PetFigure({ atlas, pet }: { atlas: Atlas | null; pet: PickerPet | null }) {
  const box = useMemo(
    () => (atlas && pet ? petOps(atlas.manifest, pet.key, { anim: "sit", dir: "s" }) : null),
    [atlas, pet],
  );
  return atlas && pet && box ? (
    <PreviewCanvas atlas={atlas} box={box} scale={2} label={pet.name} decorative />
  ) : null;
}

/** The pixel character picker: live previews, one radio group per layer and Reset (saved by the footer). Pure view. */
export function PixelLookPicker(p: PixelLookPickerProps) {
  const [pose, setPose] = useState<PoseCell>({ dir: "s", anim: "sit" });
  const locked = p.locked || p.optionsStatus !== "ready";
  const uid = useId();
  const shop = copy.shop;

  const check = (size: number, className: string) => (
    <Icon name="check" size={size} className={className} />
  );

  const swatches = (key: (typeof COLOUR_GROUPS)[number], offers: Offer[]) =>
    offers.map((o) => {
      const checked = p.draft?.[key] === o.id;
      const name = o.mark ? `${o.name}, ${copy.notOffered}` : o.name;
      return (
        <label key={o.id} className={o.mark ? cardClass : swatchClass}>
          <input
            type="radio"
            className="sr-only"
            name={`pixel-look-${key}`}
            value={o.id}
            checked={checked}
            disabled={locked}
            aria-label={name}
            onChange={() => p.onChoose(key, o.id)}
          />
          <span
            className="block size-8 rounded border border-divider"
            style={{ background: o.hex }}
          />
          {o.mark && (
            <span className="text-caption font-normal text-text-secondary">{copy.notOffered}</span>
          )}
          {checked &&
            (o.mark
              ? check(16, "pointer-events-none absolute right-1 top-1 text-pixel-primary")
              : check(18, "pointer-events-none absolute text-on-action drop-shadow"))}
        </label>
      );
    });

  const cards = (key: (typeof CARD_GROUPS)[number], offers: Offer[]) => {
    const optional = key !== "style";
    const card = (o: Offer | null) => {
      const id = o?.id ?? "";
      const checked = o ? p.draft?.[key] === o.id : p.draft?.[key] === undefined;
      const label = (
        <label key={id || "none"} className={cardClass}>
          <input
            type="radio"
            className="sr-only"
            name={`pixel-look-${key}`}
            value={id}
            checked={checked}
            disabled={locked || o?.lock === true}
            aria-label={
              o?.lock && o.price !== undefined
                ? shop.lockedName(o.name, o.price)
                : o?.owned
                  ? shop.ownedName(o.name)
                  : undefined
            }
            onChange={() => p.onChoose(key, o ? o.id : null)}
          />
          {o &&
            (key === "pet" ? (
              <PetFigure atlas={p.atlasFailed ? null : p.atlas} pet={p.petWith(o.id)} />
            ) : (
              <Figure
                atlas={p.atlasFailed ? null : p.atlas}
                look={p.lookWith(key, o.id)}
                label={o.name}
              />
            ))}
          <span className="text-label font-normal text-text-primary">
            {o ? o.name : key === "pet" ? copy.noPet : copy.none}
          </span>
          {o?.slot === "outfit" && (
            <span className="text-caption text-text-secondary">{copy.outfitTag}</span>
          )}
          {o?.mark && <span className="text-caption text-text-secondary">{copy.notOffered}</span>}
          {checked && check(16, "pointer-events-none absolute right-1 top-1 text-pixel-primary")}
        </label>
      );
      if (!o || o.price === undefined) return label;
      // The price line and Unlock sit beside the label, never inside it: a click on them must not toggle the radio.
      const verdict = unlockCheck(p.shop, o.price);
      const reason = checkReason(verdict);
      const reasonId = `${uid}-${o.id}-why`;
      return (
        <div key={o.id} className="flex w-32 flex-col gap-1">
          {label}
          <p className="flex flex-wrap items-center gap-1 text-caption text-text-secondary">
            <Icon name="lock" size={14} />
            <CookieIcon size={2} className="shrink-0" />
            {shop.priceTag(o.price)}
          </p>
          {!o.lock && <p className="text-caption text-text-secondary">{shop.keepHint}</p>}
          <Button
            type="button"
            variant="tonal"
            size="sm"
            aria-label={shop.unlockLabel(o.name, o.price)}
            aria-disabled={verdict.ok ? undefined : true}
            aria-describedby={reason ? reasonId : undefined}
            disabled={p.locked}
            onClick={() => {
              if (verdict.ok) p.onUnlock(o.id);
            }}
          >
            {shop.unlock}
          </Button>
          {reason && (
            <p id={reasonId} className="text-caption text-text-secondary">
              {reason}
            </p>
          )}
        </div>
      );
    };
    const owned = p.shop.on ? offers.filter((o) => o.owned) : [];
    const rest = owned.length > 0 ? offers.filter((o) => !o.owned) : offers;
    const ownedId = `${uid}-${key}-owned`;
    return (
      <>
        {optional && card(null)}
        {owned.length > 0 && (
          <>
            <p id={ownedId} className="w-full text-caption font-medium text-text-secondary">
              {shop.owned}
            </p>
            <div role="group" aria-labelledby={ownedId} className="flex w-full flex-wrap gap-1">
              {owned.map(card)}
            </div>
          </>
        )}
        {rest.map(card)}
        {optional && offers.length === 0 && (
          <p className="text-caption text-text-secondary">
            {key === "pet" ? copy.noPets : copy.noItems}
          </p>
        )}
      </>
    );
  };

  const group = (key: PixelLookKey, body: ReactNode) => (
    <fieldset key={key} className="flex flex-col gap-1">
      <legend className="text-label text-text-primary">{copy.layers[key]}</legend>
      <div className={key === "style" ? "grid grid-cols-3 gap-1" : "flex flex-wrap gap-1"}>
        {body}
      </div>
    </fieldset>
  );

  return (
    <SectionCard
      headingId="pixel-look-heading"
      title={copy.heading}
      subtitle={copy.subtitle}
      titleAdornment={<Icon name="auto_awesome" size={18} className="text-pixel-primary" />}
      aside={<Pill tone="success" decorative label={copy.livePreview} />}
      footer={
        <div className="flex flex-wrap items-center justify-between gap-3">
          <p className="text-caption text-text-secondary">{copy.tagline}</p>
          <Button
            type="button"
            variant="tonal"
            size="sm"
            icon="restart_alt"
            disabled={!p.canReset || p.locked}
            onClick={p.onReset}
          >
            {copy.reset}
          </Button>
        </div>
      }
    >
      <div className="flex flex-col gap-3">
        {p.optionsStatus === "failed" ? (
          <div className="flex flex-col items-start gap-2">
            <p className="text-caption text-text-secondary">{copy.optionsFailed}</p>
            <Button type="button" variant="tonal" size="sm" onClick={p.onRetry}>
              {copy.retry}
            </Button>
          </div>
        ) : (
          <>
            {p.character ? (
              <LookStage
                atlas={p.atlas}
                atlasFailed={p.atlasFailed}
                character={p.character}
                pet={p.pet}
                pose={pose}
                onPoseChange={setPose}
              />
            ) : (
              <div className="h-48 animate-pulse rounded-lg bg-tile" aria-busy="true" />
            )}
            {p.shop.on && (
              <div className="flex flex-col items-start gap-1">
                {p.shop.balanceStatus === "failed" || p.shop.ownedStatus === "failed" ? (
                  <>
                    <p className="text-caption text-text-secondary">{shop.balanceFailed}</p>
                    <Button type="button" variant="tonal" size="sm" onClick={p.onShopRetry}>
                      {shop.retry}
                    </Button>
                  </>
                ) : (
                  <p className="flex items-center gap-1 text-label text-text-primary">
                    {p.shop.spend !== null && <CookieIcon className="shrink-0" />}
                    {p.shop.spend === null ? shop.balanceLoading : shop.balance(p.shop.spend)}
                  </p>
                )}
                {p.shop.notice && (
                  <p
                    role={p.shop.notice.tone === "error" ? "alert" : "status"}
                    className={`text-caption ${p.shop.notice.tone === "error" ? "text-danger" : "text-text-secondary"}`}
                  >
                    {p.shop.notice.text}
                  </p>
                )}
              </div>
            )}
            {p.isDerived && <p className="text-caption text-text-secondary">{copy.automatic}</p>}
            {p.lookFailed && <p className="text-caption text-text-secondary">{copy.loadFailed}</p>}
            <div
              className="flex flex-col gap-3"
              aria-busy={p.optionsStatus === "loading" ? true : undefined}
            >
              {p.groups && (
                <>
                  {group("skin", swatches("skin", p.groups.skin))}
                  {group("hair", swatches("hair", p.groups.hair))}
                  {group("style", cards("style", p.groups.style))}
                  {group("shirt", swatches("shirt", p.groups.shirt))}
                  {group("pants", swatches("pants", p.groups.pants))}
                  {group("top", cards("top", p.groups.top))}
                  {group("headwear", cards("headwear", p.groups.headwear))}
                  {group("face", cards("face", p.groups.face))}
                  {group("pet", cards("pet", p.groups.pet))}
                </>
              )}
            </div>
          </>
        )}
      </div>
    </SectionCard>
  );
}
