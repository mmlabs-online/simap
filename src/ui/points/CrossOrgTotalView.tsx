import type { CrossOrgTotal } from "@/lib/points/cross-org";
import { pointsCopy } from "../copy/points";
import { Button } from "../Button";
import { Card } from "../Card";
import { CookieIcon } from "../CookieIcon";

export type CrossOrgTotalViewProps =
  | { status: "loading" }
  | { status: "error"; onRetry: () => void }
  | { status: "ready"; data: CrossOrgTotal };

const c = pointsCopy.crossOrg;

/** "All my orgs: N earned", with the orgs that were not counted named. Pure. */
export function CrossOrgTotalView(p: CrossOrgTotalViewProps) {
  return (
    <Card as="section" className="flex min-w-0 flex-col gap-2 p-4">
      <h2 className="sr-only">{c.region}</h2>
      {p.status === "loading" && (
        <p aria-busy="true" className="text-label text-text-secondary">
          {c.loading}
        </p>
      )}
      {p.status === "error" && (
        <>
          <p role="alert" className="text-label font-semibold text-danger">
            {c.error}
          </p>
          <Button variant="tonal" size="sm" onClick={p.onRetry} className="self-start">
            {c.retry}
          </Button>
        </>
      )}
      {p.status === "ready" && (
        <>
          <p className="flex min-w-0 items-center gap-1 break-words text-subtitle text-text-primary">
            <CookieIcon className="shrink-0" />
            {c.total(p.data.total)}
          </p>
          {p.data.skipped.length > 0 && (
            <p className="min-w-0 break-words text-label text-text-secondary">
              {c.skippedLead}{" "}
              {p.data.skipped
                .map((s) => `${s.name} (${s.reason === "points_off" ? c.pointsOff : c.failed})`)
                .join(", ")}
            </p>
          )}
        </>
      )}
    </Card>
  );
}
