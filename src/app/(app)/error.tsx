"use client";

import { RouteErrorView } from "@/ui";

export default function Error({
  error,
  reset,
}: {
  error: Error & { digest?: string };
  reset: () => void;
}) {
  return <RouteErrorView digest={error.digest} reset={reset} />;
}
