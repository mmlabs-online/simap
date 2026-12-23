import Link from "next/link";
import { MAINTENANCE_PATH } from "@/lib/nav";
import { shellCopy } from "./copy/shell";

/** The bar under the header that tells an Admin the org is in maintenance (SHL-08). The shell decides who sees it. */
export function MaintenanceNotice() {
  const copy = shellCopy.maintenanceNotice;
  return (
    <section
      aria-label={copy.label}
      className="flex flex-none items-center gap-x-3 border-b border-warning bg-warning-tint px-4 text-label text-text-primary md:px-6"
    >
      <p className="min-w-0 py-2">{copy.body}</p>
      <Link
        href={MAINTENANCE_PATH}
        className="inline-flex min-h-control flex-none items-center font-semibold underline"
      >
        {copy.link}
      </Link>
    </section>
  );
}
