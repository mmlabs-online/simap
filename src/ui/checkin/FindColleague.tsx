"use client";

import { useId, useState } from "react";
import type { ApiFetch } from "@/lib/api/fetch";
import type { MentionableMember } from "@/lib/chat/types";
import { pickerKey } from "@/lib/room-switcher";
import type { FindRow, FindTarget, FoundLobby } from "@/lib/find-colleague";
import type { Atlas } from "../roomlayout/loadAtlas";
import { findColleagueCopy as copy } from "../copy/find-colleague";
import { PixelHead } from "./PixelHead";
import type { PresenceApi } from "./presence-api";
import { useFindColleague, type FindStatus } from "./useFindColleague";

type Row = FindRow<MentionableMember>;

/** The open list: one option per seat or lobby, the "No seat" row is shown but cannot be picked. */
export function FindList({
  listId,
  rows,
  status,
  active,
  atlas,
  onPick,
  incomplete = false,
}: {
  listId: string;
  rows: readonly Row[];
  status: FindStatus;
  active: number;
  atlas: Atlas | null;
  onPick: (row: Row) => void;
  /** Some seat or presence reads failed: say so above the rows. */
  incomplete?: boolean;
}) {
  return (
    <ul
      id={listId}
      role="listbox"
      aria-label={copy.listLabel}
      className="absolute inset-x-0 top-full mt-1 max-h-72 overflow-auto rounded-lg border border-border bg-surface shadow-card"
    >
      {status === "loading" && rows.length === 0 && (
        <li role="presentation" className="flex min-h-control items-center px-3 text-label">
          {copy.loading}
        </li>
      )}
      {status === "error" && (
        <li
          role="presentation"
          className="flex min-h-control items-center px-3 text-label font-semibold text-danger"
        >
          {copy.error}
        </li>
      )}
      {status === "ready" && incomplete && (
        <li role="presentation" className="px-3 py-2 text-label text-text-secondary">
          {copy.partial}
        </li>
      )}
      {status === "ready" && !incomplete && rows.length === 0 && (
        <li
          role="presentation"
          className="flex min-h-control items-center px-3 text-label text-text-secondary"
        >
          {copy.empty}
        </li>
      )}
      {status !== "error" &&
        rows.map((r, i) => (
          <li
            key={r.key}
            id={`${listId}-${i}`}
            role="option"
            aria-selected={i === active}
            aria-disabled={r.seat || r.lobby ? undefined : true}
            onMouseDown={(e) => e.preventDefault()}
            onClick={() => onPick(r)}
            className={`flex min-h-control items-center gap-2 px-3 py-1 text-label text-text-primary${r.seat || r.lobby ? " cursor-pointer" : ""}${i === active ? " bg-canvas" : ""}`}
          >
            <PixelHead atlas={atlas} character={r.member.character} />
            <span className="min-w-0 flex-1">
              <span className="block truncate font-semibold">{r.member.displayName}</span>
              <span className="block truncate text-text-secondary">
                {r.lobby
                  ? copy.lobbyOf(r.lobby.name)
                  : r.seat
                    ? copy.seatOf(r.seat.roomCode, r.seat.code)
                    : copy.noSeat}
              </span>
            </span>
            <span className="shrink-0 rounded border border-border px-2 text-text-secondary">
              {r.checkedIn === null
                ? copy.checkInUnknown
                : r.checkedIn
                  ? copy.checkedIn
                  : copy.notIn}
            </span>
          </li>
        ))}
    </ul>
  );
}

/** Presentational combobox: the search box and the open list of colleagues, one option per seat. */
export function FindColleagueView({
  query,
  onQuery,
  rows,
  status,
  atlas,
  onFind,
  announcement,
  incomplete = false,
}: {
  query: string;
  onQuery: (q: string) => void;
  rows: readonly Row[];
  status: FindStatus;
  atlas: Atlas | null;
  onFind: (target: FindTarget) => void;
  /** Text for the live region after a pick. */
  announcement: string;
  incomplete?: boolean;
}) {
  const id = useId();
  const listId = `${id}-list`;
  const [open, setOpen] = useState(false);
  const [active, setActive] = useState(-1);
  const showList = open && status !== "idle";

  const pick = (row: Row) => {
    if (!row.seat && !row.lobby) return;
    setOpen(false);
    setActive(-1);
    onFind(
      row.lobby
        ? {
            kind: "lobby",
            roomCode: row.lobby.roomCode,
            name: row.lobby.name,
            memberId: row.member.id,
          }
        : { kind: "seat", roomCode: row.seat!.roomCode, seatCode: row.seat!.code },
    );
  };

  return (
    <div className="relative z-40 w-full min-w-0">
      <label htmlFor={id} className="sr-only">
        {copy.label}
      </label>
      <input
        id={id}
        type="text"
        role="combobox"
        aria-expanded={showList}
        aria-controls={listId}
        aria-autocomplete="list"
        aria-activedescendant={showList && active >= 0 ? `${listId}-${active}` : undefined}
        autoComplete="off"
        placeholder={copy.placeholder}
        value={query}
        onFocus={() => setOpen(true)}
        onBlur={() => {
          setOpen(false);
          setActive(-1);
        }}
        onChange={(e) => {
          onQuery(e.target.value);
          setOpen(true);
          setActive(0);
        }}
        onKeyDown={(e) => {
          const step = pickerKey(e.key, { open: showList, active }, rows.length);
          if (!step) return;
          if (e.key !== "Tab") e.preventDefault();
          setOpen(step.open);
          setActive(step.active);
          if (step.reset) onQuery("");
          if (step.pick !== undefined) pick(rows[step.pick]);
        }}
        className="min-h-control w-full min-w-0 rounded-lg border border-border-strong bg-surface px-3 text-label text-text-primary"
      />
      {showList && (
        <FindList
          listId={listId}
          rows={rows}
          status={status}
          active={active}
          atlas={atlas}
          onPick={pick}
          incomplete={incomplete}
        />
      )}
      <p aria-live="polite" className="sr-only">
        {announcement}
      </p>
      {/* Always mounted, so a screen reader hears the notice when it appears. */}
      <p role="status" className="sr-only">
        {showList && status === "ready" && incomplete ? copy.partial : ""}
      </p>
    </div>
  );
}

/** The check-in view's search box (PRE-12): reads through the page's `apiFetch` and `presenceApi`. */
export function FindColleague({
  apiFetch,
  presenceApi,
  lobbies,
  atlas,
  onFind,
  announcement,
}: {
  apiFetch: ApiFetch;
  presenceApi: PresenceApi;
  /** The open lobby rooms: their presence is read to find members checked in to one. */
  lobbies: readonly FoundLobby[];
  atlas: Atlas | null;
  onFind: (target: FindTarget) => void;
  announcement: string;
}) {
  const [query, setQuery] = useState("");
  const { rows, status, incomplete } = useFindColleague(apiFetch, presenceApi, query, lobbies);
  return (
    <FindColleagueView
      query={query}
      onQuery={setQuery}
      rows={rows}
      status={status}
      atlas={atlas}
      onFind={(t) => {
        setQuery("");
        onFind(t);
      }}
      announcement={announcement}
      incomplete={incomplete}
    />
  );
}
