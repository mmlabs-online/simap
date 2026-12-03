"use client";

import { PushCardView } from "./PushCardView";
import { usePushOptIn } from "./usePushOptIn";

/** The Profile push card: the opt-in hook plus its view. */
export function PushCard() {
  return <PushCardView {...usePushOptIn()} />;
}
