import { notFound } from "next/navigation";

// Dev-only: the layout editor's two arena limit messages (SIM-263), the two xì dách table ones (SIM-282), the two
// tug-of-war machine ones (SIM-292) and the two scene ones (SIM-297), for screenshots without a sign-in or database.
export default async function DevArenaLimitPage() {
  if (process.env.NODE_ENV === "development") {
    const { EditorStatusLine, SaveErrorBanner } = await import("@/ui/roomlayout/EditorViews");
    const noop = () => {};
    return (
      <main className="flex flex-col gap-4 p-6">
        <EditorStatusLine notice={{ kind: "refused", code: "arena_limit" }} />
        <SaveErrorBanner code="arena_limit" roomHref="/rooms" onReload={noop} onRetry={noop} />
        <EditorStatusLine notice={{ kind: "refused", code: "xidach_table_limit" }} />
        <SaveErrorBanner
          code="xidach_table_limit"
          roomHref="/rooms"
          onReload={noop}
          onRetry={noop}
        />
        <EditorStatusLine notice={{ kind: "refused", code: "tug_machine_limit" }} />
        <SaveErrorBanner
          code="tug_machine_limit"
          roomHref="/rooms"
          onReload={noop}
          onRetry={noop}
        />
        <EditorStatusLine notice={{ kind: "refused", code: "scene_limit" }} />
        <SaveErrorBanner code="scene_limit" roomHref="/rooms" onReload={noop} onRetry={noop} />
      </main>
    );
  }
  notFound();
}
