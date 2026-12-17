"use client";

import { useState } from "react";
import { LOTTERY_SETTINGS_DEFAULTS } from "@/lib/lottery/settings";
import { GamingSettingsView } from "@/ui/gaming/GamingSettingsView";
import { initialForm, setField } from "@/ui/gaming/gaming-state";

const VIEW = {
  settings: { ...LOTTERY_SETTINGS_DEFAULTS, enabled: true },
  pointsOn: true,
  draw: { drawNo: 12, drawAt: "2026-12-17T09:00:00.000000Z", jackpot: 1234, ticketsSold: 7 },
  kiosk: { roomCode: "C302", roomName: "Room C302", roomDisabled: false },
};

export function GamingDemo() {
  const [form, setForm] = useState(() => initialForm(VIEW));
  return (
    <main className="p-6">
      <GamingSettingsView
        access="ok"
        state={{ status: "ready", form }}
        onRetry={() => {}}
        onChange={(k, v) => setForm((f) => setField(f, k, v))}
        onSave={() => {}}
      />
    </main>
  );
}
