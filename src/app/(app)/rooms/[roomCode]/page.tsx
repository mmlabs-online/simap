import { SeatsPage, RoomsRedirect } from "@/ui";

export default async function RoomDetailPage({
  params,
}: {
  params: Promise<{ roomCode: string }>;
}) {
  const { roomCode } = await params;
  return (
    <RoomsRedirect>
      <SeatsPage key={roomCode} roomCode={roomCode} />
    </RoomsRedirect>
  );
}
