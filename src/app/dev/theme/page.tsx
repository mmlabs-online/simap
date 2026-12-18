import { notFound } from "next/navigation";

// Dev-only Theme settings view for screenshots and the cursor check without a sign-in or database (SIM-254).
// `?season=tet|christmas|none` (default tet) and `?theme=light|dark` (default light).
export default async function DevThemePage({
  searchParams,
}: {
  searchParams: Promise<{ season?: string; theme?: string }>;
}) {
  if (process.env.NODE_ENV === "development") {
    const { ThemeDemo } = await import("./ThemeDemo");
    const { season, theme } = await searchParams;
    return <ThemeDemo season={season ?? "tet"} theme={theme === "dark" ? "dark" : "light"} />;
  }
  notFound();
}
