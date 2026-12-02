"use client";

import { routeErrorCode } from "@/lib/report/route-error";
import { Button } from "../Button";
import { Card } from "../Card";
import { reportCopy } from "../copy/report";
import { ReportProblemButton } from "./ReportProblemButton";

type Props = { digest?: string; reset: () => void };

/** The route-level error screen inside the signed-in shell. Never shows the error message or stack. */
export function RouteErrorView({ digest, reset }: Props) {
  const copy = reportCopy.routeError;
  return (
    <div className="page-content flex flex-col gap-4">
      <Card className="flex flex-col items-start gap-3 p-4">
        <h1 className="text-display text-text-primary">{copy.title}</h1>
        <p role="alert" className="text-label text-text-secondary">
          {copy.message}
        </p>
        <div className="flex flex-wrap gap-2">
          <Button variant="tonal" size="sm" onClick={reset}>
            {copy.retry}
          </Button>
          <ReportProblemButton errorCode={routeErrorCode(digest)} />
        </div>
      </Card>
    </div>
  );
}
