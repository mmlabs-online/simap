"use client";

import { createContext, useCallback, useContext, useMemo, useState, type ReactNode } from "react";
import { usePathname } from "next/navigation";
import { buildTechDetails, type TechLine } from "@/lib/report/tech-details";
import { APP_VERSION } from "../app-version";
import { getAuthRuntime } from "../auth/runtime";
import { useSession } from "../session";
import { ReportDialog } from "./ReportDialog";
import { retryImages, submitReport, type PartialPhase, type ReportForm } from "./report-state";

export type ReportPrefill = { errorCode?: string };
type ReportContextValue = { openReport: (prefill?: ReportPrefill) => void };

const ReportContext = createContext<ReportContextValue>({ openReport: () => {} });

/** `openReport()` opens the report dialog from anywhere under `AppShell` (header button now, error screens later). */
export function useReport(): ReportContextValue {
  return useContext(ReportContext);
}

/** Owns the single report dialog. The technical details are snapshotted when it opens; closing discards the draft. */
export function ReportProvider({ children }: { children: ReactNode }) {
  const pathname = usePathname() ?? "/";
  const session = useSession();
  const [tech, setTech] = useState<TechLine[] | null>(null);

  const openReport = useCallback(
    (prefill?: ReportPrefill) => {
      if (!session) return;
      setTech(
        buildTechDetails({
          pathname,
          appVersion: APP_VERSION,
          userAgent: navigator.userAgent,
          viewport: { width: window.innerWidth, height: window.innerHeight },
          openedAt: new Date(),
          tier: session.tier,
          errorCode: prefill?.errorCode,
        }),
      );
    },
    [pathname, session],
  );

  const value = useMemo(() => ({ openReport }), [openReport]);

  const onSend = useCallback(
    (form: ReportForm, images: readonly { key: string; file: File }[]) => {
      const rt = getAuthRuntime();
      return submitReport({
        form,
        tech: tech ?? [],
        accountId: rt.store.accountId(),
        images,
        create: rt.report.create,
        upload: rt.report.upload,
      });
    },
    [tech],
  );

  const onRetry = useCallback(
    (phase: PartialPhase) => retryImages(phase, getAuthRuntime().report.upload),
    [],
  );

  return (
    <ReportContext.Provider value={value}>
      {children}
      {tech && (
        <ReportDialog
          open
          tech={tech}
          onSend={onSend}
          onRetry={onRetry}
          onClose={() => setTech(null)}
        />
      )}
    </ReportContext.Provider>
  );
}
