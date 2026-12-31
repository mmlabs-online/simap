/** English strings of the Audit page (D36). API error messages come from `apiErrorMessage`. */
export const auditCopy = {
  noAccess: "Only organization admins can view the audit log.",
  emptyFiltered: "No audit entries match these filters.",
  retry: "Try again",
  loadMore: "Load more",
  loadingMore: "Loading...",
  reset: "Clear filters",
  withPlanImage: "with floor plan image",
  unknownMember: "Unknown member",
  rangeInvalid: "The end date must not be before the start date.",
  filtersLabel: "Filters",
  filters: {
    actor: "Who",
    entity: "Entity",
    from: "From",
    to: "To",
    all: "All",
  },
  columns: {
    when: "When",
    who: "Who",
    action: "Action",
    entity: "Entity",
    details: "Details",
  },
  /** Detail labels of the chat mute rows. */
  muteDetails: {
    startedBy: "Started by",
    voters: "Agreed",
    decliners: "Declined",
    endsAt: "Mute ends",
    /** On the row of an early end. */
    wouldEnd: "Would have ended",
  },
  actions: {
    "room.create": "Created a room",
    "room.update": "Updated a room",
    "room.music_lounge": "Changed a room's music lounge setting",
    "room.lobby": "Changed a room's lobby setting",
    "room.delete": "Deleted a room",
    "room.disable": "Disabled a room",
    "room.enable": "Enabled a room",
    "presence.move_room": "Moved a check-in to another room",
    "org_settings.maintenance_set": "Changed maintenance mode",
    "access.super_admin": "Support access (mmlabs)",
    "chat.mute_vote.start": "Started a vote to mute a member",
    "chat.mute_vote.declined": "Mute vote ended by declines",
    "chat.mute": "Muted a member in chat by vote",
    "chat.mute.end": "Ended a chat mute early",
  } as Record<string, string>,
} as const;

/** Readable text for an audit action code (a room created from a floor plan has its own); an unknown code shows as is. */
export function actionLabel(action: string, meta?: Record<string, unknown> | null): string {
  if (action === "room.create" && meta?.source === "floor_plan") return "New room from floor plan";
  return Object.hasOwn(auditCopy.actions, action) ? auditCopy.actions[action] : action;
}
