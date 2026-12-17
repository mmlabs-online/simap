import { notFound } from "next/navigation";

// Dev-only place-device dialogs with fixture data, for screenshots without a sign-in or database (D225).
// `?view=single` (default): the place / move dialog with a seat chosen. `?view=bulk`: My Portal bulk place.
export default async function DevPlaceDevicePage({
  searchParams,
}: {
  searchParams: Promise<{ view?: string }>;
}) {
  if (process.env.NODE_ENV === "development") {
    const q = await searchParams;
    const { PlaceDeviceDemo } = await import("./PlaceDeviceDemo");
    return <PlaceDeviceDemo view={q.view === "bulk" ? "bulk" : "single"} />;
  }
  notFound();
}
