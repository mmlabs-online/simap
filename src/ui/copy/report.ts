import type { ContextKey, ReportType } from "@/lib/report/contract";
import type { ReportErrorKind, UploadErrorKind } from "@/lib/report/errors";
import type { ImageRefusal } from "@/lib/report/images";

/** English strings for the "Report a problem" flow (SYS-05, D36). */
export const reportCopy = {
  open: "Report a problem",
  reportThis: "Report this problem",
  routeError: {
    title: "Something went wrong",
    message: "This page could not be shown. Try again; if it keeps happening, report it.",
    retry: "Try again",
  },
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
  images: {
    add: "Add images",
    hint: "Up to 5 images, 5 MB each (PNG, JPEG, WebP or GIF).",
    label: "Images",
    remove: (name: string) => `Remove ${name}`,
    refusedTitle: "These files were not added:",
    refused: {
      type: "not a PNG, JPEG, WebP or GIF image",
      too_large: "larger than 5 MB",
      empty: "the file is empty",
      too_many: "no more than 5 images",
    } satisfies Record<ImageRefusal, string>,
    status: {
      pending: "Waiting",
      done: "Sent",
      not_sent: "Not sent",
      failed: {
        session: "Session ended",
        forbidden: "Not allowed",
        window_closed: "Upload time has passed",
        too_large: "Too large",
        unsupported: "Not supported",
        invalid: "Not accepted",
        rate_limited: "Too many requests",
        network: "Could not reach the service",
        unknown: "Failed",
      } satisfies Record<UploadErrorKind, string>,
    },
    partial: "Your report was sent, but some images were not uploaded.",
    windowClosed:
      "Your report was sent, but the images could not be added because the upload time has passed.",
    session: "Your report was sent, but your session ended before the images were uploaded.",
    rateLimited: (seconds?: number) =>
      seconds === undefined
        ? "Too many uploads. The remaining images were not sent. Try again later."
        : `Too many uploads. The remaining images were not sent. Try again in ${Math.max(
            1,
            Math.ceil(seconds / 60),
          )} ${seconds <= 60 ? "minute" : "minutes"}.`,
    retry: "Retry failed images",
    retrying: "Uploading…",
  },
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
