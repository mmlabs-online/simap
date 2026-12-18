"use client";

import { useEffect, useState } from "react";
import { applySeasonStateToRoot } from "@/lib/season";
import { initialForm, selectDraft, toggleEffect } from "@/ui/theme/theme-state";
import { ThemeSettingsView } from "@/ui/theme/ThemeSettingsView";

export function ThemeDemo({ season, theme }: { season: string; theme: "light" | "dark" }) {
  const [form, setForm] = useState(() =>
    selectDraft(initialForm({ season: null, effects: [] }), season),
  );
  useEffect(() => {
    document.documentElement.dataset.theme = theme;
    applySeasonStateToRoot(document.documentElement, form.draft);
  }, [theme, form.draft]);
  return (
    <main className="p-6">
      <ThemeSettingsView
        access="ok"
        state={{ status: "ready", form }}
        onRetry={() => {}}
        onSelect={(v) => setForm((f) => selectDraft(f, v))}
        onToggleEffect={(k, on) => setForm((f) => toggleEffect(f, k, on))}
        onSave={() => {}}
      />
    </main>
  );
}
