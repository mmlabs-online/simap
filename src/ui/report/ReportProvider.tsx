"use client";

import { createContext, useCallback, useContext, useMemo, useState, type ReactNode } from "react";
import { usePathname } from "next/navigation";
import { buildTechDetails, type TechLine } from "@/lib/report/tech-details";
import { APP_VERSION } from "../app-version";
import { getAuthRuntime } from "../auth/runtime";
import { useSession } from "../session";
import type { UploadResult } from "./reportClient";
import { ReportDialog } from "./ReportDialog";
import { retryImages, submitReport, type PartialPhase, type ReportForm } from "./report-state";

export type ReportPrefill = { errorCode?: string };
type ReportContextValue = { openReport: (prefill?: ReportPrefill) => void };

const ReportContext = createContext<ReportContextValue>({ openReport: () => {} });

/** `openReport()` opens the report dialog from anywhere under `AppShell` (header button now, error screens later). */
export function useReport(): ReportContextValue {
  return useContext(ReportContext);
}

/** Binds the current account id (read when uploading); without one the upload fails as a session error. */
const uploadWith =
  (rt: ReturnType<typeof getAuthRuntime>) =>
  async (reportId: string, file: File): Promise<UploadResult> => {
    const accountId = rt.store.accountId();
    if (!accountId) return { ok: false, error: { kind: "session" } };
    return rt.report.upload(reportId, accountId, file);
  };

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
        pageOrigin: window.location.origin,
        images,
        create: rt.report.create,
        upload: uploadWith(rt),
      });
    },
    [tech],
  );

  const onRetry = useCallback(
    (phase: PartialPhase) => retryImages(phase, uploadWith(getAuthRuntime())),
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
