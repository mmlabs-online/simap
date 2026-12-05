import { DEVICE_LIMITS, type DeviceDto, type PlacementFilter } from "@/lib/devices/types";
import { apiErrorMessage } from "../copy/api";
import { devicesCopy } from "../copy/devices";
import { shellCopy } from "../copy/shell";
import { Button } from "../Button";
import { Card } from "../Card";
import { FilterChips } from "../Chip";
import { DeviceTable, type DeviceSelection } from "./DeviceTable";
import type { DeviceRowHandlers } from "./device-actions";
import { emptyText, filterOptions, listSummary } from "./devices-state";

export type DevicesViewProps = {
  status: "loading" | "error" | "ready";
  devices: DeviceDto[];
  truncated: boolean;
  errorCode: string | null;
  filter: PlacementFilter;
  onFilter: (filter: PlacementFilter) => void;
  onRetry: () => void;
  actions?: DeviceRowHandlers;
  onNew?: () => void;
  /** Admin only: opens the import dialog (DEV-13). */
  onImport?: () => void;
  headingRef?: React.Ref<HTMLHeadingElement>;
  busyId?: string | null;
  notice?: { tone: "status" | "error"; text: string } | null;
  /** The incoming-transfers section, rendered between the notice and the filter chips. */
  incoming?: React.ReactNode;
  /** Admin only (DEV-14): row checkboxes and select-all. */
  selection?: DeviceSelection;
  /** The bulk action bar, between the filter row and the list. */
  bulkBar?: React.ReactNode;
  /** The result of the last bulk action, inside the live region after the notice. */
  bulkResult?: React.ReactNode;
};

/** The Devices page body. Pure: data and handlers come from props. */
export function DevicesView({
  status,
  devices,
  truncated,
  errorCode,
  filter,
  onFilter,
  onRetry,
  actions,
  onNew,
  onImport,
  headingRef,
  busyId,
  notice,
  incoming,
  selection,
  bulkBar,
  bulkResult,
}: DevicesViewProps) {
  return (
    <div className="page-content flex flex-col gap-4">
      <div className="flex items-center justify-between gap-3">
        <h1 ref={headingRef} tabIndex={-1} className="text-display text-text-primary outline-none">
          {shellCopy.pages.devices.title}
        </h1>
        <div className="flex flex-wrap justify-end gap-2">
          {onImport && (
            <Button variant="tonal" icon="upload" onClick={onImport}>
              {devicesCopy.importDevices}
            </Button>
          )}
          {onNew && (
            <Button icon="add" onClick={onNew}>
              {devicesCopy.newDevice}
            </Button>
          )}
        </div>
      </div>

      <div aria-live="polite">
        {notice &&
          (notice.tone === "error" ? (
            <p role="alert" className="text-label font-semibold text-danger">
              {notice.text}
            </p>
          ) : (
            <p role="status" className="text-label font-semibold text-text-primary">
              {notice.text}
            </p>
          ))}
        {bulkResult}
      </div>

      {incoming}

      <div className="flex flex-wrap items-center gap-3">
        <FilterChips
          options={filterOptions()}
          value={filter}
          onChange={onFilter}
          ariaLabel={devicesCopy.filterLabel}
        />
        <p aria-live="polite" className="text-label font-normal text-text-secondary">
          {status === "ready" ? listSummary(devices.length, filter) : null}
        </p>
      </div>

      {bulkBar}

      {status === "loading" && (
        <div aria-busy="true" className="flex flex-col gap-2">
          {[0, 1, 2].map((i) => (
            <Card key={i} className="h-12 animate-pulse">
              {null}
            </Card>
          ))}
        </div>
      )}

      {status === "error" && (
        <Card className="flex flex-col items-start gap-3 p-4">
          <p role="alert" className="text-label font-semibold text-danger">
            {apiErrorMessage(errorCode ?? "internal")}
          </p>
          <Button variant="tonal" size="sm" onClick={onRetry}>
            {devicesCopy.retry}
          </Button>
        </Card>
      )}

      {status === "ready" && devices.length === 0 && (
        <Card className="flex flex-col items-center gap-3 px-6 py-12 text-center">
          <p className="text-label text-text-secondary">{emptyText(filter)}</p>
          {filter !== "all" && (
            <Button variant="tonal" size="sm" onClick={() => onFilter("all")}>
              {devicesCopy.showAll}
            </Button>
          )}
        </Card>
      )}

      {status === "ready" && truncated && (
        <p className="text-label font-normal text-text-secondary">
          {devicesCopy.truncated(DEVICE_LIMITS.list)}
        </p>
      )}

      {status === "ready" && devices.length > 0 && (
        <DeviceTable devices={devices} actions={actions} busyId={busyId} selection={selection} />
      )}
    </div>
  );
}
