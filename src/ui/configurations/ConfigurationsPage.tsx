"use client";

import { configurationItemsFor } from "@/lib/nav";
import { useSession } from "../session";
import { ConfigurationsView } from "./ConfigurationsView";

/** Configurations page (cards). Below Admin it shows the no-access message; it reads no data. */
export function ConfigurationsPage() {
  const session = useSession();
  if (session?.tier !== "admin") return <ConfigurationsView access="forbidden" items={[]} />;
  return <ConfigurationsView access="ok" items={configurationItemsFor(session.tier)} />;
}
