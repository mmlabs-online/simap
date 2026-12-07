import Link from "next/link";
import type { ConfigChildId, NavItem } from "@/lib/nav";
import { configurationsCopy } from "../copy/configurations";
import { shellCopy } from "../copy/shell";
import { Card } from "../Card";
import { Icon } from "../Icon";

/** The Configurations page body: one card per Admin settings page (the mobile entry, SHL-05). Pure. */
export function ConfigurationsView({
  access,
  items,
}: {
  access: "ok" | "forbidden";
  items: NavItem[];
}) {
  const title = <h1 className="text-display text-text-primary">{configurationsCopy.title}</h1>;
  if (access === "forbidden") {
    return (
      <div className="page-content flex flex-col gap-6">
        {title}
        <Card className="px-6 py-12 text-center">
          <p role="alert" className="text-label text-text-secondary">
            {configurationsCopy.noAccess}
          </p>
        </Card>
      </div>
    );
  }
  return (
    <div className="page-content flex flex-col gap-6">
      {title}
      <ul className="grid gap-3 sm:grid-cols-2">
        {items.map((item) => (
          <li key={item.id}>
            <Link href={item.href} className="block rounded-xl no-underline">
              <Card interactive className="flex items-center gap-4 p-4 min-h-16">
                <span className="flex size-10 flex-none items-center justify-center rounded-full bg-workspace-primary/15 text-workspace-primary">
                  <Icon name={item.icon} size={22} />
                </span>
                <span className="flex min-w-0 flex-1 flex-col">
                  <h2 className="text-subtitle text-text-primary">{shellCopy.nav[item.id]}</h2>
                  <p className="text-label text-text-secondary">
                    {configurationsCopy.descriptions[item.id as ConfigChildId]}
                  </p>
                </span>
                <Icon name="arrow_forward" size={20} className="text-text-secondary" />
              </Card>
            </Link>
          </li>
        ))}
      </ul>
    </div>
  );
}
