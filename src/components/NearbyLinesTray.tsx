"use client";

import { Heart, Navigation, Plus, X } from "lucide-react";
import { resolveLineColor } from "@/lib/line-colors";
import type { NearbyLineEntry } from "@/lib/types";

interface NearbyLinesTrayProps {
  nearbyLines: NearbyLineEntry[];
  radiusMeters: number;
  contextLabel?: string;
  favorites: string[];
  onToggleFavorite: (line: string) => void;
  onAddTopNearby: (lines: string[]) => void;
  onDismiss: () => void;
}

export function NearbyLinesTray({
  nearbyLines,
  radiusMeters,
  contextLabel = "Linhas perto de você",
  favorites,
  onToggleFavorite,
  onAddTopNearby,
  onDismiss,
}: NearbyLinesTrayProps) {
  if (nearbyLines.length === 0) return null;

  const unfavoritedTop = nearbyLines
    .filter((item) => !favorites.includes(item.line))
    .slice(0, 3)
    .map((item) => item.line);

  return (
    <div
      className="fixed inset-x-0 bottom-0 z-[1035] mx-auto w-full max-w-md px-3.5"
      style={{
        paddingBottom: "max(1.25rem, env(safe-area-inset-bottom, 0px))",
      }}
    >
      <div className="rounded-[26px] border border-white/95 bg-white/94 p-4 shadow-[0_12px_36px_rgba(15,23,42,0.10)] backdrop-blur-xl dark:border-slate-700/80 dark:bg-slate-900/94 dark:shadow-[0_14px_40px_rgba(0,0,0,0.45)]">
        <div className="flex items-start justify-between gap-2">
          <div className="min-w-0 flex-1">
            <div className="flex items-center gap-1.5 text-xs font-semibold text-slate-700 dark:text-slate-200">
              <Navigation
                aria-hidden="true"
                className="h-3.5 w-3.5 text-[#0A84FF]"
              />
              <span>
                {contextLabel} · até {radiusMeters}m
              </span>
            </div>
            <p className="mt-0.5 text-xs text-slate-400 dark:text-slate-500">
              Toque para acompanhar pontos e ônibus ao vivo
            </p>
          </div>
          <button
            type="button"
            onClick={onDismiss}
            aria-label="Fechar sugestões próximas"
            className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full text-slate-400 hover:bg-slate-100 hover:text-slate-600 dark:hover:bg-slate-800 dark:hover:text-slate-200"
          >
            <X aria-hidden="true" className="h-4 w-4" />
          </button>
        </div>

        <div className="no-scrollbar mt-3 flex items-center gap-2 overflow-x-auto pb-0.5">
          {nearbyLines.slice(0, 8).map((item) => {
            const fav = favorites.includes(item.line);
            const consortiumColor = resolveLineColor(item.color);
            return (
              <button
                key={item.line}
                type="button"
                onClick={() => onToggleFavorite(item.line)}
                className={`inline-flex shrink-0 items-center gap-1.5 rounded-full border px-2.5 py-1.5 text-xs font-semibold transition-colors ${
                  fav
                    ? "border-rose-200 bg-rose-50/70 text-rose-900 dark:border-rose-900/60 dark:bg-rose-950/50 dark:text-rose-200"
                    : "border-slate-200/80 bg-slate-50/80 text-slate-700 hover:bg-slate-100 dark:border-slate-700 dark:bg-slate-800/80 dark:text-slate-200 dark:hover:bg-slate-800"
                }`}
              >
                <span
                  className="inline-flex rounded-md px-1.5 py-0.5 text-[11px] font-bold text-white"
                  style={{ backgroundColor: consortiumColor }}
                >
                  {item.line}
                </span>
                <span className="text-[11px] font-normal text-slate-400 dark:text-slate-500">
                  {item.distanceMeters}m
                </span>
                {fav ? (
                  <Heart
                    aria-hidden="true"
                    className="h-3.5 w-3.5 fill-rose-500 text-rose-500"
                  />
                ) : (
                  <Plus
                    aria-hidden="true"
                    className="h-3.5 w-3.5 text-slate-400"
                  />
                )}
              </button>
            );
          })}
        </div>

        {unfavoritedTop.length > 0 && (
          <button
            type="button"
            onClick={() => onAddTopNearby(unfavoritedTop)}
            className="mt-3 flex w-full items-center justify-center gap-1.5 rounded-2xl bg-sky-50 px-3 py-2.5 text-xs font-semibold text-sky-700 transition-colors hover:bg-sky-100/80 active:bg-sky-100 dark:bg-sky-950/70 dark:text-sky-300 dark:hover:bg-sky-900/60"
          >
            <Navigation aria-hidden="true" className="h-3.5 w-3.5" />
            <span>
              Mostrar linhas próximas ({unfavoritedTop.join(", ")})
            </span>
          </button>
        )}
      </div>
    </div>
  );
}
