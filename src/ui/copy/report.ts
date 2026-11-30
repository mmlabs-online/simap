import type { ContextKey, ReportType } from "@/lib/report/contract";
import type { ReportErrorKind } from "@/lib/report/errors";

/** English strings for the "Report a problem" flow (SYS-05, D36). */
export const reportCopy = {
  open: "Report a problem",
  title: "Report a problem",
  subtitle: "Tell us what went wrong. The report goes to the mmlabs team.",
  fields: {
    type: "What kind of problem?",
    summary: "Summary",
    summaryPlaceholder: "A few words about the problem",
    details: "Details",
    detailsPlaceholder: "What did you do, and what happened?",
  },
  types: {
    broken: "Something is broken",
    looks_wrong: "Something looks wrong",
    other: "Other",
  } satisfies Record<ReportType, string>,
  counter: (used: number, max: number) => `${used} / ${max}`,
  includeTech: "Include technical details",
  preview: "What will be sent",
  previewOff: "No technical details will be sent.",
  contextLabels: {
    page_path: "Page",
    app_version: "App version",
    browser: "Browser",
    viewport: "Window size",
    occurred_at: "Time (UTC)",
    tier: "Your role",
    error_code: "Error code",
  } satisfies Record<ContextKey, string>,
  send: "Send report",
  sending: "Sending…",
  cancel: "Cancel",
  done: "Done",
  success: "Thanks — report sent.",
  reference: "Reference",
  fieldErrors: {
    summary_required: "Enter a short summary.",
    summary_too_long: (max: number) => `Keep the summary to ${max} characters or fewer.`,
    details_too_long: (max: number) => `Keep the details to ${max} characters or fewer.`,
    type_invalid: "Choose a kind of problem.",
  },
  errors: {
    session: "Your session has ended. Sign in again, then send the report.",
    email_unverified: "Verify your email address first, then send the report.",
    not_member: "Your account is not a member of this app, so the report could not be sent.",
    forbidden: "You are not allowed to send reports right now.",
    invalid: "Some of the report was not accepted. Check the fields and try again.",
    rate_limited: (seconds?: number) =>
      seconds === undefined
        ? "Too many reports. Try again later."
        : `Too many reports. Try again in ${Math.max(1, Math.ceil(seconds / 60))} ${
            seconds <= 60 ? "minute" : "minutes"
          }.`,
    network:
      "Could not reach the report service. Check your connection and try again. If it was only slow, the report may already have arrived.",
    unknown: "The report could not be sent. Try again in a moment.",
  } satisfies Record<ReportErrorKind, string | ((seconds?: number) => string)>,
} as const;
