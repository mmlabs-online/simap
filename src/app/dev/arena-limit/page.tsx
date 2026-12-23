import { notFound } from "next/navigation";

// Dev-only: the layout editor's two arena limit messages, for screenshots without a sign-in or database (SIM-263).
export default async function DevArenaLimitPage() {
  if (process.env.NODE_ENV === "development") {
    const { EditorStatusLine, SaveErrorBanner } = await import("@/ui/roomlayout/EditorViews");
    const noop = () => {};
    return (
      <main className="flex flex-col gap-4 p-6">
        <EditorStatusLine notice={{ kind: "refused", code: "arena_limit" }} />
        <SaveErrorBanner code="arena_limit" roomHref="/rooms" onReload={noop} onRetry={noop} />
      </main>
    );
  }
  notFound();
}
