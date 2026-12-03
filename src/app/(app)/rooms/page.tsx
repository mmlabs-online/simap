import { RoomsPage, RoomsRedirect } from "@/ui";

export default function Page() {
  return (
    <RoomsRedirect>
      <RoomsPage />
    </RoomsRedirect>
  );
}
