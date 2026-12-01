"use client";

import { Button } from "../Button";
import { reportCopy } from "../copy/report";
import { useReport } from "./ReportProvider";

type ViewProps = { errorCode?: string; onReport: (prefill?: { errorCode?: string }) => void };

export function ReportProblemButtonView({ errorCode, onReport }: ViewProps) {
  return (
    <Button variant="tonal" size="sm" icon="bug_report" onClick={() => onReport({ errorCode })}>
      {reportCopy.reportThis}
    </Button>
  );
}

/** "Report this problem" for error screens: opens the report dialog with the error code prefilled (SYS-05). */
export function ReportProblemButton({ errorCode }: { errorCode?: string }) {
  const { openReport } = useReport();
  return <ReportProblemButtonView errorCode={errorCode} onReport={openReport} />;
}
