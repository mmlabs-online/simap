export const announcementsCopy = {
  banner: {
    label: "What's new",
    showMore: "Show more",
    showLess: "Show less",
    close: "Close What's new",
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
    lead: "Publish a What's new message that every member of your organization sees as a banner.",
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
      bodyHint:
        'Plain text. Lines starting with "- " show as a list; https:// links open in a new tab.',
      counter: (n: number, max: number) => `${n}/${max}`,
      publish: "Publish…",
    },
    preview: { heading: "Preview", empty: "Start typing to see the banner." },
    confirmPublish: {
      title: "Publish this announcement?",
      body: (org: string) =>
        `Every member of ${org} will see this banner. A banner they closed will show again with this text.`,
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
