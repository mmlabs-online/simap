/** Distinct mentioned member ids, minus the author. */
export function selectRecipients(
  mentionedMemberIds: readonly string[],
  authorMemberId: string,
): string[] {
  return [...new Set(mentionedMemberIds)].filter((id) => id !== authorMemberId);
}
