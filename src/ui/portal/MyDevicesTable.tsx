import type { DeviceDto } from "@/lib/devices/types";
import { Button } from "../Button";
import { Pill } from "../Chip";
import { apiErrorMessage } from "../copy/api";
import { devicesCopy } from "../copy/devices";
import { portalCopy } from "../copy/portal";
import { hasAnyAction, type DeviceRowHandlers } from "../devices/device-actions";
import { DeviceNameLink, Details, Mac, OwnerLabel, PlacementLabel } from "../devices/device-labels";
import { pendingText } from "../devices/devices-state";
import { DeviceRowActions } from "../devices/DeviceRowActions";
import { RowCheckbox, SelectAll } from "../devices/DeviceTable";
import { FilledInput } from "../FilledInput";
import { Icon } from "../Icon";
import { SectionCard } from "../SectionCard";
import { TABLE_CELL, TABLE_HEAD, TABLE_ROW } from "../table";
import { effectiveType, tileValue, typeIcon, typeSummary } from "./my-devices-filter";
import { toDeviceSelection, visibleRows, type MyDevicesSelection } from "./my-bulk";

const COLUMNS = [
  "name",
  "type",
  "inventoryNumber",
  "mac",
  "details",
  "owner",
  "placement",
] as const;
const STICKY = "sticky left-0 z-10 bg-surface";
const TYPE_SELECT_ID = "my-devices-type";

export type MyDevicesTableProps = {
  devices: DeviceDto[];
  hasMore: boolean;
  loadingMore: boolean;
  /** Load-more error code; the footer alert shows when set. */
  errorCode: string | null;
  actions: DeviceRowHandlers;
  busyId: string | null;
  query: string;
  typeKey: string;
  onQueryChange: (q: string) => void;
  onTypeChange: (key: string) => void;
  onClear: () => void;
  onLoadMore: () => void;
  /** Adds the checkbox column and the select-all header (POR-03). */
  selection?: MyDevicesSelection;
};

/** The "Your assigned devices" card: search, type filter, one scrollable table and a footer. Pure. */
export function MyDevicesTable({
  devices,
  hasMore,
  loadingMore,
  errorCode,
  actions,
  busyId,
  query,
  typeKey,
  onQueryChange,
  onTypeChange,
  onClear,
  onLoadMore,
  selection,
}: MyDevicesTableProps) {
  const copy = portalCopy.devices;
  const options = typeSummary(devices);
  const type = effectiveType(options, typeKey);
  const rows = visibleRows(devices, query, typeKey);
  const sel = selection && toDeviceSelection(selection, rows);
  const showActions = hasAnyAction(devices, actions);
  const cols = 7 + (showActions ? 1 : 0) + (sel ? 1 : 0);
  return (
    <SectionCard
      headingId="my-devices-card"
      title={copy.cardTitle}
      subtitle={copy.cardSubtitle}
      titleAdornment={
        <Pill tone="neutral" label={tileValue(devices.length, hasMore, copy.atLeast)} />
      }
      flush
      aside={
        <div className="flex w-full flex-wrap gap-2 sm:w-auto">
          <FilledInput
            type="search"
            icon="search"
            aria-label={copy.searchLabel}
            placeholder={copy.searchPlaceholder}
            value={query}
            onChange={(e) => onQueryChange(e.target.value)}
            className="w-full sm:w-56"
          />
          <label htmlFor={TYPE_SELECT_ID} className="sr-only">
            {copy.typeLabel}
          </label>
          <select
            id={TYPE_SELECT_ID}
            value={type}
            onChange={(e) => onTypeChange(e.target.value)}
            className="min-h-control min-w-0 rounded-lg border border-border-strong bg-surface px-3 text-label font-semibold text-text-primary"
          >
            <option value="">{copy.allTypes}</option>
            {options.map((o) => (
              <option key={o.key} value={o.key}>
                {o.label}
              </option>
            ))}
          </select>
        </div>
      }
      footer={
        <div className="flex flex-wrap items-center justify-between gap-3 text-caption text-text-secondary">
          <p role="status">
            {(hasMore ? copy.showingLoaded : copy.showing)(rows.length, devices.length)}
          </p>
          <span className="lg:hidden">{copy.scrollHint}</span>
          {errorCode !== null && (
            <p role="alert" className="font-semibold text-danger">
              {copy.loadMoreFailed} {apiErrorMessage(errorCode)}
            </p>
          )}
          {hasMore && (
            <Button variant="tonal" size="sm" disabled={loadingMore} onClick={onLoadMore}>
              {copy.loadMore}
            </Button>
          )}
        </div>
      }
    >
      <div className="overflow-x-auto">
        <table className="w-full min-w-240 border-collapse">
          <caption className="sr-only">{copy.tableCaption}</caption>
          <thead>
            <tr className="border-b border-divider">
              {sel && (
                <th scope="col" className={`${TABLE_HEAD} ${STICKY}`}>
                  <SelectAll selection={sel} visibleLabel={false} />
                </th>
              )}
              {COLUMNS.map((c) => (
                <th key={c} scope="col" className={TABLE_HEAD}>
                  {devicesCopy.columns[c]}
                </th>
              ))}
              {showActions && (
                <th scope="col" className={TABLE_HEAD}>
                  {devicesCopy.columns.actions}
                </th>
              )}
            </tr>
          </thead>
          <tbody>
            {rows.map((d) => (
              <tr key={d.id} className={TABLE_ROW}>
                {sel && (
                  <td className={`${TABLE_CELL} ${STICKY}`}>
                    <RowCheckbox device={d} selection={sel} />
                  </td>
                )}
                <td className={TABLE_CELL}>
                  <span className="inline-flex items-center gap-2">
                    <Icon name={typeIcon(d.type)} size={20} className="text-text-secondary" />
                    <DeviceNameLink device={d} />
                    {pendingText(d) && <Pill dot tone="warning" label={pendingText(d)!.chip} />}
                  </span>
                </td>
                <td className={TABLE_CELL}>{d.type}</td>
                <td className={`${TABLE_CELL} font-mono`}>{d.inventoryNumber}</td>
                <td className={TABLE_CELL}>
                  <Mac mac={d.mac} />
                </td>
                <td className={TABLE_CELL}>
                  <Details device={d} />
                </td>
                <td className={TABLE_CELL}>
                  <OwnerLabel device={d} />
                </td>
                <td className={TABLE_CELL}>
                  <PlacementLabel device={d} inventoryLabel={copy.inMyInventory} />
                </td>
                {showActions && (
                  <td className={TABLE_CELL}>
                    <DeviceRowActions device={d} handlers={actions} busyId={busyId} />
                  </td>
                )}
              </tr>
            ))}
            {rows.length === 0 && (
              <tr className={TABLE_ROW}>
                <td colSpan={cols} className={`${TABLE_CELL} text-center`}>
                  <span className="inline-flex flex-wrap items-center justify-center gap-3">
                    <span className="text-text-secondary">{copy.noMatches}</span>
                    <Button variant="tonal" size="sm" type="button" onClick={onClear}>
                      {copy.clearFilters}
                    </Button>
                  </span>
                </td>
              </tr>
            )}
          </tbody>
        </table>
      </div>
    </SectionCard>
  );
}
