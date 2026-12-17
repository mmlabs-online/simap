"use client";

import { useState } from "react";
import type { DeviceDto } from "@/lib/devices/types";
import type { RoomDto } from "@/lib/rooms/types";
import type { SeatDto } from "@/lib/seats/types";
import { devicesCopy } from "@/ui/copy/devices";
import { portalCopy } from "@/ui/copy/portal";
import { PlaceDeviceFields } from "@/ui/devices/PlaceDeviceDialog";
import { EntityFormDialog } from "@/ui/EntityFormDialog";
import { BulkPlaceFields } from "@/ui/portal/MyBulkDialogs";

const noop = () => {};
const ha = { id: "u1", displayName: "Nguyễn Hà", hasPhoto: false, photoVersion: 0 };
const binh = { id: "u2", displayName: "Trần Bình", hasPhoto: false, photoVersion: 0 };

const device: DeviceDto = {
  id: "d1",
  name: "Dell OptiPlex 7010",
  type: "PC",
  inventoryNumber: "INV-0142",
  mac: null,
  owner: ha,
  placement: null,
  mine: false,
  canEdit: true,
  canPlace: true,
  canDelete: false,
  serial: null,
  manufacturer: null,
  brand: null,
  holding: null,
  canAssign: false,
  canEditHolding: false,
  canTransfer: false,
  canReturn: false,
  canTakeBack: false,
  overdue: false,
  pendingHandoff: null,
};

const room = (id: string, code: string, name: string): RoomDto => ({
  id,
  code,
  name,
  description: null,
  floor: null,
  seatCount: 4,
  occupiedCount: 2,
  disabled: false,
  musicLounge: false,
  lobby: false,
});

const seat = (over: Partial<SeatDto>): SeatDto => ({
  id: "s1",
  code: "C302-01",
  seq: 1,
  roomId: "r1",
  roomCode: "C302",
  status: "empty",
  cannotSeat: false,
  cannotSeatReason: null,
  occupant: null,
  mine: false,
  group: null,
  project: null,
  deviceCount: 0,
  devices: [],
  ...over,
});

const primaryDev = {
  id: "d9",
  name: "HP EliteDesk",
  type: "PC",
  inventoryNumber: "INV-0099",
  role: "primary" as const,
  owner: binh,
};

const SEATS: SeatDto[] = [
  seat({ id: "s1", code: "C302-01", occupant: ha, status: "occupied" }),
  seat({
    id: "s2",
    code: "C302-02",
    occupant: binh,
    status: "occupied",
    deviceCount: 1,
    devices: [primaryDev],
  }),
  seat({ id: "s3", code: "C302-03" }),
  seat({ id: "s4", code: "C302-04" }),
];

export function PlaceDeviceDemo({ view }: { view: "single" | "bulk" }) {
  const [seatId, setSeatId] = useState<string | null>("s1");
  const [target, setTarget] = useState<string | null | undefined>("s1");
  if (view === "bulk") {
    return (
      <EntityFormDialog
        open
        title={portalCopy.devices.bulk.placeTitle(2)}
        submitLabel={portalCopy.devices.bulk.placeSubmit(2)}
        onClose={noop}
        onSubmit={(e) => e.preventDefault()}
      >
        <BulkPlaceFields
          seats={{ status: "ready", seats: SEATS.slice(0, 2), onRetry: noop }}
          target={target}
          onTarget={setTarget}
        />
      </EntityFormDialog>
    );
  }
  return (
    <EntityFormDialog
      open
      title={devicesCopy.place.titles.place}
      subtitle={devicesCopy.typeLine(device.name, device.inventoryNumber)}
      submitLabel={devicesCopy.place.submit.place}
      onClose={noop}
      onSubmit={(e) => e.preventDefault()}
    >
      <PlaceDeviceFields
        device={device}
        mode="place"
        tier="manager"
        rooms={{ status: "ready", rooms: [room("r1", "C302", "Engineering")] }}
        roomId="r1"
        seats={{ status: "ready", seats: SEATS, truncated: false, errorCode: null }}
        seatId={seatId}
        onRoom={noop}
        onSeat={setSeatId}
        onRetryRooms={noop}
        onRetrySeats={noop}
      />
    </EntityFormDialog>
  );
}
