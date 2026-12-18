"use client";

import { useEffect } from "react";
import { TET_BLOSSOM } from "@/lib/snow";

const PANELS = [
  { name: "Light", bg: "var(--color-surface)" },
  { name: "Dark", bg: "var(--color-text-primary)" },
  { name: "Tet red", bg: "var(--color-workspace-primary)" },
] as const;
const NAMES = ["Mai", "Dao", "Petal"] as const;
const SIZES = [12, 16, 22, 64] as const;
const TURNS = [0, 36, 72] as const;

export function TetBlossomsDemo({ theme }: { theme: "light" | "dark" }) {
  useEffect(() => {
    document.documentElement.dataset.theme = theme;
    document.documentElement.dataset.season = "tet";
  }, [theme]);
  return (
    <main className="space-y-4 p-6">
      <h1 className="text-lg font-semibold">{"Tet blossoms review sheet"}</h1>
      <div className="grid gap-4 md:grid-cols-3">
        {PANELS.map((p) => (
          <section key={p.name} className="space-y-3 rounded-lg p-4" style={{ background: p.bg }}>
            <h2 className="text-sm font-medium text-gray-500">{p.name}</h2>
            {[1, 0.7].map((alpha) => (
              <div key={alpha} className="space-y-2">
                <p className="text-xs text-gray-500">{`alpha ${alpha}`}</p>
                {TURNS.map((deg) => (
                  <div key={deg} className="flex items-end gap-3">
                    {TET_BLOSSOM.sprites.map((src, i) => (
                      <span key={src} className="flex items-end gap-2" title={NAMES[i]}>
                        {SIZES.map((px) => (
                          // eslint-disable-next-line @next/next/no-img-element
                          <img
                            key={px}
                            src={src}
                            alt={""}
                            width={px}
                            height={px}
                            style={{ opacity: alpha, transform: `rotate(${deg}deg)` }}
                          />
                        ))}
                      </span>
                    ))}
                  </div>
                ))}
              </div>
            ))}
          </section>
        ))}
      </div>
    </main>
  );
}
