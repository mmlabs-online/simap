/** An open event hold (D242): `members` is how many members still have cookies to be returned. */
export type EventHold = { id: string; heldAt: string; members: number };

export type EventHoldDto = { hold: EventHold | null };
