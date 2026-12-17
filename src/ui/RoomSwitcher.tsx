"use client";

import { useId, useState } from "react";
import { filterRooms, pickerKey } from "@/lib/room-switcher";
import type { RoomDto } from "@/lib/rooms/types";
import { shellCopy } from "./copy/shell";

const copy = shellCopy.roomSwitcher;

/** PRE-01: a lobby carries the text "(Lobby)", never colour alone. */
const optionLabel = (r: Pick<RoomDto, "code" | "name" | "lobby">) =>
  r.lobby ? copy.lobbyOption(r.code, r.name) : copy.option(r.code, r.name);

/** The open list of the picker: one option per room, the active one selected, or the no-match row. */
export function RoomPickerOptions({
  rooms,
  active,
  listId,
  current,
  onPick,
}: {
  rooms: RoomDto[];
  active: number;
  listId: string;
  current?: string | null;
  onPick?: (code: string) => void;
}) {
  return (
    <ul
      id={listId}
      role="listbox"
      aria-label={copy.label}
      className="absolute inset-x-0 top-full mt-1 max-h-72 overflow-auto rounded-lg border border-border bg-surface shadow-card"
    >
      {rooms.length === 0 && (
        <li
          role="presentation"
          className="flex min-h-control items-center px-3 text-label text-text-secondary"
        >
          {copy.noMatch}
        </li>
      )}
      {rooms.map((r, i) => (
        <li
          key={r.id}
          id={`${listId}-${i}`}
          role="option"
          aria-selected={i === active}
          aria-current={r.code === current ? "true" : undefined}
          onMouseDown={(e) => e.preventDefault()}
          onClick={() => onPick?.(r.code)}
          className={`flex min-h-control cursor-pointer items-center px-3 text-label text-text-primary${i === active ? " bg-canvas" : ""}${r.code === current ? " font-semibold" : ""}`}
        >
          {optionLabel(r)}
        </li>
      ))}
    </ul>
  );
}

/** Presentational: a searchable room picker (ARIA combobox). Picking a room calls `onPick`; no Go button. */
export function RoomSwitcherView({
  rooms,
  current,
  onPick,
}: {
  rooms: RoomDto[];
  /** The code of the shown room, or null. */
  current: string | null;
  onPick: (code: string) => void;
}) {
  const id = useId();
  const listId = `${id}-list`;
  const [query, setQuery] = useState<string | null>(null);
  const [open, setOpen] = useState(false);
  const [active, setActive] = useState(-1);

  const currentRoom = rooms.find((r) => r.code === current);
  const shown = filterRooms(rooms, query ?? "");
  const close = () => {
    setOpen(false);
    setActive(-1);
    setQuery(null);
  };
  const pick = (code: string) => {
    close();
    onPick(code);
  };

  return (
    <div className="relative z-40 has-[[aria-expanded=true]]:z-[41] w-full min-w-0">
      <label htmlFor={id} className="sr-only">
        {copy.label}
      </label>
      <input
        id={id}
        type="text"
        role="combobox"
        aria-expanded={open}
        aria-controls={listId}
        aria-autocomplete="list"
        aria-activedescendant={open && active >= 0 ? `${listId}-${active}` : undefined}
        autoComplete="off"
        disabled={rooms.length === 0}
        placeholder={copy.placeholder}
        value={query ?? (currentRoom ? optionLabel(currentRoom) : "")}
        onFocus={(e) => {
          setOpen(true);
          if (query === null) e.currentTarget.select();
        }}
        onClick={(e) => {
          setOpen(true);
          if (query === null) e.currentTarget.select();
        }}
        onMouseUp={(e) => {
          // Keep the select-all from focus/click: a mouseup would collapse it to a caret.
          if (query === null) e.preventDefault();
        }}
        onBlur={close}
        onChange={(e) => {
          const next = e.target.value;
          setQuery(next);
          setOpen(true);
          setActive(filterRooms(rooms, next).length > 0 ? 0 : -1);
        }}
        onKeyDown={(e) => {
          const step = pickerKey(e.key, { open, active }, shown.length);
          if (!step) return;
          if (e.key !== "Tab") e.preventDefault();
          setOpen(step.open);
          setActive(step.active);
          if (step.reset) setQuery(null);
          if (step.pick !== undefined) pick(shown[step.pick].code);
        }}
        className="min-h-control w-full min-w-0 rounded-lg border border-border-strong bg-surface px-3 text-label text-text-primary transition-[color,background-color,border-color,box-shadow,transform] duration-(--duration-ui) ease-out"
      />
      {open && (
        <RoomPickerOptions
          rooms={shown}
          active={active}
          listId={listId}
          current={current}
          onPick={pick}
        />
      )}
    </div>
  );
}
