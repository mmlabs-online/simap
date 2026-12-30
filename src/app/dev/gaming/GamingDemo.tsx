"use client";

import { useState } from "react";
import { LOTTERY_SETTINGS_DEFAULTS } from "@/lib/lottery/settings";
import { PET_BATTLE_SETTINGS_DEFAULTS, type PetBattleArena } from "@/lib/pet-battle/settings";
import type { TugRoom } from "@/lib/tug/settings";
import type { XidachTable } from "@/lib/xidach/settings";
import { GamingBody, GamingPageFrame } from "@/ui/gaming/GamingSettingsView";
import { initialForm, setField } from "@/ui/gaming/gaming-state";
import { PetBattleSection } from "@/ui/gaming/PetBattleSection";
import { TugSection } from "@/ui/gaming/TugSection";
import * as petBattle from "@/ui/gaming/pet-battle-state";
import { XidachSection } from "@/ui/gaming/XidachSection";
import * as xidach from "@/ui/gaming/xidach-state";

const VIEW = {
  settings: { ...LOTTERY_SETTINGS_DEFAULTS, enabled: true },
  pointsOn: true,
  draw: { drawNo: 12, drawAt: "2026-12-17T09:00:00.000000Z", jackpot: 1234, ticketsSold: 7 },
  kiosk: { roomCode: "C302", roomName: "Room C302", roomDisabled: false },
};

const arena = (roomCode: string, roomDisabled = false): PetBattleArena => ({
  roomCode,
  roomName: `Room ${roomCode}`,
  roomDisabled,
});
const ARENAS: Record<string, PetBattleArena[]> = {
  placed: [arena("C302"), arena("C401")],
  none: [],
  closed: [arena("C210", true)],
};

const table = (roomCode: string, roomDisabled = false): XidachTable => ({
  ...arena(roomCode, roomDisabled),
  small: false,
});

const TABLES: Record<string, XidachTable[]> = {
  placed: [table("C302"), table("C401")],
  none: [],
  closed: [table("C210", true)],
  // A room with the old table, to see its hint.
  small: [{ ...table("C302"), small: true }],
};

const tug = (roomCode: string, machines: number, roomDisabled = false): TugRoom => ({
  ...arena(roomCode, roomDisabled),
  machines,
});
const MACHINES: Record<string, TugRoom[]> = {
  placed: [tug("C302", 3), tug("C401", 1)],
  none: [],
  closed: [tug("C210", 2, true)],
};

export type GamingDemoProps = {
  machines?: string;
  tables?: string;
  event?: string;
  hours?: string;
  minutes?: string;
  points?: string;
  arenas?: string;
  stake?: string;
  cap?: string;
};

export function GamingDemo(props: GamingDemoProps) {
  const { hours, minutes, points, arenas, stake, cap, tables, event, machines } = props;
  const pointsOn = points !== "off";
  const [form, setForm] = useState(() => {
    const f = initialForm({ ...VIEW, pointsOn });
    const withHours = hours === undefined ? f : setField(f, "intervalHours", hours);
    return minutes === undefined ? withHours : setField(withHours, "intervalMinutes", minutes);
  });
  const [battle, setBattle] = useState(() => {
    let f = petBattle.initialForm({
      settings: { ...PET_BATTLE_SETTINGS_DEFAULTS, enabled: true },
      pointsOn,
      arenas: ARENAS[arenas ?? "placed"] ?? ARENAS.placed!,
    });
    if (stake !== undefined) f = petBattle.setField(f, "maxStake", stake);
    if (cap !== undefined) f = petBattle.setField(f, "dailyStakeCap", cap);
    return f;
  });
  const [table, setTable] = useState(() =>
    xidach.initialForm({
      enabled: true,
      pointsOn,
      eventRunning: event === "on",
      tables: TABLES[tables ?? "placed"] ?? TABLES.placed!,
    }),
  );
  const [rope, setRope] = useState(() =>
    xidach.initialForm({
      enabled: true,
      pointsOn,
      eventRunning: event === "on",
      rooms: MACHINES[machines ?? "placed"] ?? MACHINES.placed!,
    }),
  );
  return (
    <main className="p-6">
      <GamingPageFrame>
        <GamingBody
          state={{ status: "ready", form }}
          onRetry={() => {}}
          onChange={(k, v) => setForm((f) => setField(f, k, v))}
          onSave={() => {}}
        />
        <PetBattleSection
          form={battle}
          onChange={(k, v) => setBattle((f) => petBattle.setField(f, k, v))}
          onSave={() => {}}
        />
        <XidachSection
          form={table}
          onChange={(v) => setTable((f) => xidach.setEnabled(f, v))}
          onSave={() => {}}
        />
        <TugSection
          form={rope}
          onChange={(v) => setRope((f) => xidach.setEnabled(f, v))}
          onSave={() => {}}
        />
      </GamingPageFrame>
    </main>
  );
}
