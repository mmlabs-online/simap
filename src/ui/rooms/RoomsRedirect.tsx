"use client";

import { useEffect, type ReactNode } from "react";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { userRoomsRedirectTarget } from "@/lib/rooms-redirect";
import { useSession } from "../session";

/**
 * Rooms pages are Manager/Admin only (D108): a User is sent to check-in. UX only, the API
 * still enforces permissions. Renders nothing until the tier is known. Renders only below `AuthGate`.
 */
export function RoomsRedirect({ children }: { children: ReactNode }) {
  const tier = useSession()?.tier;
  const router = useRouter();
  const pathname = usePathname();
  const search = useSearchParams().toString();
  const isUser = tier === "user";
  useEffect(() => {
    if (!isUser) return;
    const target = userRoomsRedirectTarget(pathname, search === "" ? "" : `?${search}`);
    router.replace(target ?? "/checkin");
  }, [isUser, pathname, search, router]);
  return tier === undefined || isUser ? null : <>{children}</>;
}
