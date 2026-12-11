export const announcementsCopy = {
  popup: {
    label: "What's new",
    close: "Close What's new",
    ok: "Got it",
    readAgain: "Read again: Help \u2192 What's new",
    version: (v: string) => `Version ${v}`,
  },
  help: {
    entry: "What's new",
    dialogTitle: "What's new",
    empty: "Nothing new right now",
    close: "Close",
  },
  admin: {
    title: "Announcements",
    lead: "Publish a What's new message that every member of your organization sees in a pop-up the next time they open simap.",
    noAccess: "Only admins can publish announcements.",
    loading: "Loading announcements…",
    retry: "Try again",
    current: {
      heading: "Current announcement",
      none: "No current announcement.",
      withdraw: "Withdraw",
    },
    form: {
      heading: "New announcement",
      titleLabel: "Title",
      versionLabel: "Version label (optional)",
      bodyLabel: "Message",
      bodyHint: 'Start a line with "- " for a list item; https:// links open in a new tab.',
      titlePlaceholder: "simap 1.4 is here",
      versionPlaceholder: "v1.4",
      bodyPlaceholder:
        "- Your cookie balance now sits in the header.\n- The Online list is tidier: same-width cards.\n- Re-read announcements any time from Help \u2192 What's new.",
      counter: (n: number, max: number) => `${n}/${max}`,
      publish: "Publish…",
    },
    preview: { heading: "Preview", empty: "Start typing to see the pop-up." },
    confirmPublish: {
      title: "Publish this announcement?",
      body: (org: string) =>
        `Every member of ${org} will see this in a pop-up, including members who closed an earlier one.`,
      fallbackOrg: "your organization",
      submit: "Publish",
      submitting: "Publishing…",
    },
    confirmWithdraw: {
      title: "Withdraw this announcement?",
      body: (title: string) =>
        `Members stop seeing \u201C${title}\u201D. It cannot be shown again; to bring the text back, publish it again.`,
      submit: "Withdraw",
      submitting: "Withdrawing…",
    },
    notices: {
      published: "Announcement published.",
      withdrawn: "Announcement withdrawn.",
      notCurrent: "A newer announcement has replaced this one.",
      gone: "This announcement no longer exists.",
    },
    history: {
      heading: "Past announcements",
      empty: "Nothing has been published yet.",
      loadMore: "Load more",
      sentBy: (name: string) => `Sent by ${name}`,
      published: (t: string) => `Published ${t}`,
      withdrawn: (t: string) => `Withdrawn ${t}`,
      notWithdrawn: "—",
      closedBy: (n: number) => (n === 1 ? "Closed by 1 account" : `Closed by ${n} accounts`),
      currentChip: "Current",
    },
    senderFallback: "Super admin",
  },
};
