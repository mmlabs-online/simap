import { notFound } from "next/navigation";

// Dev-only Gift cookies (PTS-16) fixtures for screenshots without a sign-in or database:
// ?view=form|confirm|error|empty|sent|entries|history|celebration.
export default async function DevGiftCookiesPage({
  searchParams,
}: {
  searchParams?: Promise<{ view?: string | string[] }>;
} = {}) {
  if (process.env.NODE_ENV === "development") {
    const { GiftCookiesDemo } = await import("./GiftCookiesDemo");
    const v = (await searchParams)?.view;
    return <GiftCookiesDemo view={typeof v === "string" ? v : "form"} />;
  }
  notFound();
}
