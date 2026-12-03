import { LayoutEditorPage, RoomsRedirect } from "@/ui";

export default async function RoomEditorPage({
  params,
}: {
  params: Promise<{ roomCode: string }>;
}) {
  const { roomCode } = await params;
  return (
    <RoomsRedirect>
      <LayoutEditorPage key={roomCode} roomCode={roomCode} />
    </RoomsRedirect>
  );
}
