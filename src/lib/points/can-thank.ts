/** PTS-07: whether the viewer may be offered Thanks for a member. UX only; the server decides. `recipientActive` defaults to true when the surface cannot tell. */
export function canThank(a: {
  pointsOn: boolean;
  viewerId: string | null;
  recipientId: string;
  recipientActive?: boolean;
}): boolean {
  return (
    a.pointsOn && a.viewerId !== null && a.recipientId !== a.viewerId && (a.recipientActive ?? true)
  );
}
