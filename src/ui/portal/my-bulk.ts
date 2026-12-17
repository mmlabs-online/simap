import type { BulkAction } from "@/lib/devices/bulk";
import type { DeviceDto, DeviceRole } from "@/lib/devices/types";
import type { SeatDto } from "@/lib/seats/types";
import { devicesCopy } from "../copy/devices";
import { portalCopy } from "../copy/portal";
import type { BulkResult } from "../devices/bulk-api";
import { bulkSummary, settleBulk, type BulkSummary, type Snapshot } from "../devices/bulk-result";
import type { DeviceSelection } from "../devices/DeviceTable";
import { headerState } from "../devices/device-selection";
import { toReturnBody } from "../devices/return-device";
import { toTransferBody } from "../devices/transfer-device";
import { effectiveType, filterDevices, typeSummary } from "./my-devices-filter";

/** What the table needs to show checkboxes; owned by `useMyBulkDevices`. */
export type MyDevicesSelection = {
  ids: ReadonlySet<string>;
  disabled: boolean;
  truncated: boolean;
  onChange: (ids: ReadonlySet<string>) => void;
};

/** The rows the table shows for a query and type key (same rule as the table). */
export function visibleRows(devices: DeviceDto[], query: string, typeKey: string): DeviceDto[] {
  return filterDevices(devices, query, effectiveType(typeSummary(devices), typeKey));
}

/** The ids that are still among the rows. */
export function keepRows(ids: ReadonlySet<string>, rows: readonly DeviceDto[]): Set<string> {
  return new Set(rows.filter((d) => ids.has(d.id)).map((d) => d.id));
}

export function toggleId(visible: ReadonlySet<string>, id: string): Set<string> {
  const next = new Set(visible);
  if (!next.delete(id)) next.add(id);
  return next;
}

/** None or some selected: every shown row. All selected: none. */
export function toggleAllRows(
  visible: ReadonlySet<string>,
  rows: readonly DeviceDto[],
): Set<string> {
  if (rows.length === 0 || headerState(visible, rows as DeviceDto[]) === "all") return new Set();
  return new Set(rows.map((d) => d.id));
}

export function toDeviceSelection(
  sel: MyDevicesSelection,
  rows: readonly DeviceDto[],
): DeviceSelection {
  const visible = keepRows(sel.ids, rows);
  return {
    ids: visible,
    header: headerState(visible, rows as DeviceDto[]),
    selectAllLabel: devicesCopy.bulk.selectAll(rows.length, sel.truncated),
    disabled: sel.disabled,
    onToggle: (id) => sel.onChange(toggleId(visible, id)),
    onToggleAll: () => sel.onChange(toggleAllRows(visible, rows)),
  };
}

/** The owner id of the first selected device that has one (every My devices row is held by the caller). */
export function ownerIdOf(items: readonly DeviceDto[], ids: ReadonlySet<string>): string | null {
  for (const d of items) if (ids.has(d.id) && d.owner) return d.owner.id;
  return null;
}

export type BulkBody<T> = ({ kind: "ok" } & T) | { kind: "invalid"; message: string };

export function toBulkReturnBody(note: string): BulkBody<{ note: string | null }> {
  const r = toReturnBody({ note });
  return r.kind === "ok" ? { kind: "ok", note: r.body.note } : r;
}

export function toBulkTransferBody(
  note: string,
  memberId: string | null,
): BulkBody<{ toMemberId: string; note: string | null }> {
  const r = toTransferBody({ note }, memberId);
  if (r.kind !== "ok") return r;
  const body = r.body;
  return body.kind === "transfer"
    ? { kind: "ok", toMemberId: body.toMemberId, note: body.note }
    : { kind: "invalid", message: portalCopy.devices.bulk.pickTarget };
}

/**
 * The role for a bulk place, now that the dialog offers no choice: one device on a seat without another primary
 * becomes primary (a device already on that seat keeps its role); otherwise secondary, so no device is skipped as a
 * second primary.
 */
export function autoBulkRole(seat: SeatDto, ids: readonly string[]): DeviceRole {
  if (ids.length !== 1) return "secondary";
  const here = seat.devices.find((d) => d.id === ids[0]);
  if (here) return here.role;
  return seat.devices.some((d) => d.role === "primary") ? "secondary" : "primary";
}

/** `undefined`: nothing chosen. `null`: my inventory. A string: a seat id. */
export function toBulkPlaceBody(
  target: string | null | undefined,
  seats: SeatDto[],
  ids: readonly string[],
): BulkBody<{ seatId: string | null; role?: DeviceRole }> {
  if (target === undefined) {
    return { kind: "invalid", message: portalCopy.devices.bulk.pickTarget };
  }
  if (target === null) return { kind: "ok", seatId: null };
  const seat = seats.find((s) => s.id === target);
  return { kind: "ok", seatId: target, role: seat ? autoBulkRole(seat, ids) : "secondary" };
}

export const MY_REASONS: Record<string, string> = {
  ...devicesCopy.bulk.reasons,
  ...portalCopy.devices.bulk.reasons,
};

export type AfterBulk =
  | { kind: "report"; summary: BulkSummary }
  | {
      kind: "error";
      message: string;
      refresh: boolean;
      reloadMembers: boolean;
      reloadSeats: boolean;
    };

const SEAT_STALE = ["seat_not_yours", "room_disabled", "not_found"];

/** Turns one bulk call result into a summary or an error with what the host must reload. */
export function afterBulk(result: BulkResult, snapshot: Snapshot, action: BulkAction): AfterBulk {
  if (result.ok) {
    return { kind: "report", summary: bulkSummary(result.value, snapshot, MY_REASONS) };
  }
  const settled = settleBulk(result);
  if (settled.kind !== "error") throw new Error("unreachable");
  const reloadSeats = action === "place" && SEAT_STALE.includes(result.code);
  const base =
    action === "place" && result.code === "not_found"
      ? portalCopy.devices.bulk.seatStale
      : settled.message;
  return {
    kind: "error",
    message: settled.written ? `${base} ${devicesCopy.bulk.retrySafe}` : base,
    refresh: settled.written,
    reloadMembers: settled.reloadMembers,
    reloadSeats,
  };
}
