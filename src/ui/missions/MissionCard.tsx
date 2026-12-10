"use client";

import { useId, useState } from "react";
import type { MissionListItem } from "@/lib/points/missions";
import { Button } from "../Button";
import { Card } from "../Card";
import { Pill } from "../Chip";
import { CookieIcon } from "../CookieIcon";
import { missionsCopy } from "../copy/missions";
import { Icon } from "../Icon";
import {
  claimControl,
  claimedText,
  dueText,
  linkHost,
  rewardText,
  statusLabel,
} from "./missions-state";

const LONG_DESCRIPTION = 200;
const TONES = {
  pending: "warning",
  approved: "success",
  rejected: "danger",
  withdrawn: "neutral",
} as const;

export type MissionCardProps = {
  item: MissionListItem;
  /** The UTC+7 day, passed in so tests can fix it. */
  today: string;
  superAdmin: boolean;
  /** A Done or Withdraw is in flight for this card. */
  busy: boolean;
  /** An inline refusal for this card. */
  errorText: string | null;
  onDone: () => void;
  onWithdraw: () => void;
};

/** One open mission for a member. Opening the link never claims: Done is a separate button. */
export function MissionCard({
  item,
  today,
  superAdmin,
  busy,
  errorText,
  onDone,
  onWithdraw,
}: MissionCardProps) {
  const [expanded, setExpanded] = useState(false);
  const descId = useId();
  const control = claimControl(item, today, superAdmin);
  const host = item.link === null ? null : linkHost(item.link);
  const long = [...item.description].length > LONG_DESCRIPTION;
  return (
    <Card as="article" className="flex min-w-0 flex-col gap-3 p-4">
      <div className="flex flex-wrap items-start justify-between gap-2">
        <h3 className="min-w-0 break-words text-title text-text-primary">{item.title}</h3>
        <span className="inline-flex items-center gap-1 text-label font-semibold text-text-primary">
          <CookieIcon className="shrink-0" />
          {rewardText(item.rewardPoints)}
        </span>
      </div>
      <p className="flex flex-wrap gap-x-4 gap-y-1 text-caption text-text-secondary">
        <span>{dueText(item.dueDate)}</span>
        <span>{claimedText(item.takenCount, item.maxClaimants)}</span>
      </p>
      {item.description !== "" && (
        <div className="flex flex-col items-start gap-1">
          <p
            id={descId}
            className={`whitespace-pre-line break-words text-body text-text-primary ${
              long && !expanded ? "line-clamp-3" : ""
            }`}
          >
            {item.description}
          </p>
          {long && (
            <Button
              variant="text"
              size="sm"
              aria-expanded={expanded}
              aria-controls={descId}
              onClick={() => setExpanded(!expanded)}
            >
              {expanded ? missionsCopy.card.showLess : missionsCopy.card.showMore}
            </Button>
          )}
        </div>
      )}
      {host !== null && item.link !== null && (
        <div>
          <a
            href={item.link}
            target="_blank"
            rel="noopener noreferrer"
            className="state-layer inline-flex min-h-control max-w-full flex-wrap items-center gap-x-2 rounded-lg border border-border bg-surface px-4 text-label text-text-primary"
          >
            <Icon name="open_in_new" size={18} />
            <span>{missionsCopy.card.openLink}</span>
            <span className="break-all text-text-secondary">
              {missionsCopy.card.linkHost(host)}
            </span>
            <span className="sr-only">{missionsCopy.card.opensInNewTab}</span>
          </a>
        </div>
      )}
      <div className="flex flex-wrap items-center gap-2">
        {control.kind === "done" && (
          <Button disabled={busy} onClick={onDone}>
            {busy ? missionsCopy.card.sending : missionsCopy.card.done}
          </Button>
        )}
        {control.kind === "pending" && (
          <>
            <Pill {...chip("pending")} />
            <Button variant="tonal" disabled={busy} onClick={onWithdraw}>
              {busy ? missionsCopy.card.withdrawing : missionsCopy.card.withdraw}
            </Button>
          </>
        )}
        {control.kind === "status" && <Pill {...chip(control.status)} />}
        {control.kind === "reason" && (
          <span className="text-label font-semibold text-text-secondary">
            {missionsCopy.card.reason[control.reason]}
          </span>
        )}
        {control.kind === "own" && (
          <span className="text-label font-semibold text-text-secondary">
            {missionsCopy.card.yours}
          </span>
        )}
      </div>
      {control.kind === "done" && (
        <p className="text-caption text-text-secondary">{missionsCopy.card.checkHint}</p>
      )}
      {errorText !== null && (
        <p role="alert" className="text-label font-semibold text-danger">
          {errorText}
        </p>
      )}
    </Card>
  );
}

/** Pill props for a claim status: text and icon, with a tone as extra. */
export function chip(status: keyof typeof TONES) {
  const { text, icon } = statusLabel(status);
  return { label: text, icon, tone: TONES[status] };
}
