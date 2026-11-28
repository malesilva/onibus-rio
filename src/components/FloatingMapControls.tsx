"use client";

import {
  Check,
  Clock,
  Loader2,
  Map as MapIcon,
  Moon,
  Navigation,
  Sun,
} from "lucide-react";
import { useState } from "react";
import type { ThemePreference } from "@/lib/theme";
import type { MapStyleId } from "@/lib/types";

interface MapStyleOption {
  id: MapStyleId;
  label: string;
  description: string;
  swatch: string;
}

const BASE_OPTIONS: MapStyleOption[] = [
  {
    id: "aero-neutral",
    label: "Aero Neutro",
    description: "Limpo e respirável",
    swatch:
      "bg-gradient-to-br from-[#F6F6F3] via-[#D7EED3] to-[#CFE6F5] dark:from-[#121A24] dark:via-[#172E28] dark:to-[#0C1E30]",
  },
  {
    id: "esri-topo",
    label: "Relevo & Praias",
    description: "Topografia do Rio",
    swatch: "bg-gradient-to-br from-[#E7EFE4] via-[#CDE4CE] to-[#B7D7EA]",
  },
  {
    id: "esri-satellite",
    label: "Satélite",
    description: "Imagem aérea",
    swatch: "bg-gradient-to-br from-slate-700 via-emerald-900 to-slate-900",
  },
];

interface FloatingMapControlsProps {
  mapStyle: MapStyleId;
  onChangeMapStyle: (style: MapStyleId) => void;
  isDark: boolean;
  themePreference: ThemePreference;
  onToggleTheme: () => void;
  onChangeThemePreference: (pref: ThemePreference) => void;
  isLocating: boolean;
  hasLocation: boolean;
  sheetMode: "none" | "stop" | "vehicle" | "tray";
  onLocate: () => void;
}

export function FloatingMapControls({
  mapStyle,
  onChangeMapStyle,
  isDark,
  themePreference,
  onToggleTheme,
  onChangeThemePreference,
  isLocating,
  hasLocation,
  sheetMode,
  onLocate,
}: FloatingMapControlsProps) {
  const [menuOpen, setMenuOpen] = useState(false);

  const hasCartoKey = Boolean(process.env.NEXT_PUBLIC_CARTO_API_KEY?.trim());
  const options: MapStyleOption[] = hasCartoKey
    ? [
        ...BASE_OPTIONS,
        {
          id: "carto-positron",
          label: "Positron",
          description: "CartoDB clássico",
          swatch: "bg-gradient-to-br from-slate-100 to-slate-300",
        },
      ]
    : BASE_OPTIONS;

  const bottomOffset =
    sheetMode === "stop" || sheetMode === "vehicle"
      ? "calc(min(68dvh, 34rem) + 0.75rem)"
      : sheetMode === "tray"
        ? "calc(13.5rem + env(safe-area-inset-bottom, 0px))"
        : "calc(1.75rem + env(safe-area-inset-bottom, 0px))";

  const sheetIsOpen = sheetMode === "stop" || sheetMode === "vehicle";

  return (
    <div
      className="fixed right-3 z-[1042] flex items-end gap-2.5"
      style={{
        right: "max(0.875rem, env(safe-area-inset-right, 0px))",
        bottom: bottomOffset,
      }}
    >
      {/* Frosted Map Style & Theme Popover — opens to the LEFT of the capsule when a sheet is open so it never clips at the top on 390x844 */}
      {menuOpen && (
        <div
          role="menu"
          aria-label="Aparência e estilo do mapa"
          className={`w-60 max-h-[calc(100dvh-7rem)] overflow-y-auto overscroll-contain rounded-3xl border border-white/95 bg-white/94 p-2 shadow-[0_12px_36px_rgba(15,23,42,0.14)] backdrop-blur-xl dark:border-slate-700/80 dark:bg-slate-900/94 dark:shadow-[0_14px_40px_rgba(0,0,0,0.45)] ${
            sheetIsOpen ? "self-end" : "absolute right-0 bottom-[10.25rem]"
          }`}
        >
          {/* Theme mode selector (Auto 05h-18h | Light | Dark) */}
          <div className="mb-2 border-b border-slate-100 pb-2 dark:border-slate-800">
            <span className="block px-2 pb-1.5 text-[10px] font-semibold uppercase tracking-wider text-slate-400">
              Aparência (Auto: 05h–18h)
            </span>
            <div className="grid grid-cols-3 gap-1 rounded-2xl bg-slate-100/90 p-1 dark:bg-slate-800/90">
              {(
                [
                  { id: "auto", label: "Auto", Icon: Clock },
                  { id: "light", label: "Claro", Icon: Sun },
                  { id: "dark", label: "Escuro", Icon: Moon },
                ] as const
              ).map(({ id, label, Icon }) => {
                const active = themePreference === id;
                return (
                  <button
                    key={id}
                    type="button"
                    role="menuitemradio"
                    aria-checked={active}
                    onClick={() => onChangeThemePreference(id)}
                    className={`flex min-h-[34px] items-center justify-center gap-1 rounded-xl px-2 py-1.5 text-[11px] font-semibold transition-colors ${
                      active
                        ? "bg-white text-slate-900 shadow-xs dark:bg-slate-700 dark:text-white"
                        : "text-slate-500 hover:text-slate-800 dark:text-slate-400 dark:hover:text-slate-200"
                    }`}
                  >
                    <Icon aria-hidden="true" className="h-3.5 w-3.5" />
                    <span>{label}</span>
                  </button>
                );
              })}
            </div>
          </div>

          <span className="block px-2 pb-1 text-[10px] font-semibold uppercase tracking-wider text-slate-400">
            Estilo do mapa
          </span>
          {options.map((opt) => {
            const active = opt.id === mapStyle;
            return (
              <button
                key={opt.id}
                type="button"
                role="menuitemradio"
                aria-checked={active}
                onClick={() => {
                  onChangeMapStyle(opt.id);
                  setMenuOpen(false);
                }}
                className={`flex w-full items-center gap-3 rounded-2xl px-2.5 py-2 text-left transition-colors ${
                  active
                    ? "bg-slate-100/90 dark:bg-slate-800"
                    : "hover:bg-slate-50 dark:hover:bg-slate-800/60"
                }`}
              >
                <span
                  aria-hidden="true"
                  className={`h-6 w-6 shrink-0 rounded-full border border-black/10 dark:border-white/15 ${opt.swatch}`}
                />
                <span className="min-w-0 flex-1">
                  <span className="block text-xs font-semibold text-slate-800 dark:text-slate-100">
                    {opt.label}
                  </span>
                  <span className="block text-[11px] text-slate-400">
                    {opt.description}
                  </span>
                </span>
                {active && (
                  <Check
                    aria-hidden="true"
                    className="h-4 w-4 shrink-0 text-[#0A84FF]"
                  />
                )}
              </button>
            );
          })}
        </div>
      )}

      {/* Apple Maps Liquid Glass Unified Vertical Capsule */}
      <div className="flex flex-col items-center rounded-full border border-white/95 bg-white/84 p-1 shadow-[0_8px_28px_rgba(15,23,42,0.11)] backdrop-blur-xl dark:border-slate-700/80 dark:bg-slate-900/84 dark:shadow-[0_8px_28px_rgba(0,0,0,0.4)]">
        {/* 1-tap Dark / Light Mode Toggle */}
        <button
          type="button"
          onClick={onToggleTheme}
          aria-label={
            isDark ? "Mudar para modo claro" : "Mudar para modo escuro"
          }
          title={
            themePreference === "auto"
              ? `Modo ${isDark ? "escuro" : "claro"} (automático)`
              : `Modo ${isDark ? "escuro" : "claro"} (manual)`
          }
          className="relative flex h-11 w-11 items-center justify-center rounded-full text-slate-700 transition-colors hover:bg-slate-100/70 active:scale-95 dark:text-amber-300 dark:hover:bg-slate-800/80"
        >
          {isDark ? (
            <Sun aria-hidden="true" className="h-[19px] w-[19px]" />
          ) : (
            <Moon aria-hidden="true" className="h-[18px] w-[18px]" />
          )}
          {themePreference === "auto" && (
            <span
              aria-hidden="true"
              className="absolute right-2.5 bottom-2.5 h-1.5 w-1.5 rounded-full bg-sky-500"
            />
          )}
        </button>

        <span
          aria-hidden="true"
          className="my-0.5 h-px w-6 bg-slate-200/90 dark:bg-slate-700/80"
        />

        {/* Map Style Button */}
        <button
          type="button"
          onClick={() => setMenuOpen((prev) => !prev)}
          aria-label="Alterar estilo do mapa e tema"
          aria-expanded={menuOpen}
          title="Estilo do mapa e tema"
          className={`flex h-11 w-11 items-center justify-center rounded-full transition-colors active:scale-95 ${
            menuOpen
              ? "bg-slate-100 text-slate-900 dark:bg-slate-800 dark:text-white"
              : "text-slate-700 hover:bg-slate-100/70 dark:text-slate-200 dark:hover:bg-slate-800/80"
          }`}
        >
          <MapIcon aria-hidden="true" className="h-[19px] w-[19px]" />
        </button>

        <span
          aria-hidden="true"
          className="my-0.5 h-px w-6 bg-slate-200/90 dark:bg-slate-700/80"
        />

        {/* Geolocation Button */}
        <button
          type="button"
          onClick={() => {
            setMenuOpen(false);
            onLocate();
          }}
          aria-label="Centralizar na minha localização"
          title="Minha localização"
          className={`flex h-11 w-11 items-center justify-center rounded-full transition-colors active:scale-95 hover:bg-slate-100/70 dark:hover:bg-slate-800/80 ${
            hasLocation
              ? "text-[#0A84FF]"
              : "text-slate-700 dark:text-slate-200"
          }`}
        >
          {isLocating ? (
            <Loader2
              aria-hidden="true"
              className="h-[19px] w-[19px] animate-spin text-[#0A84FF]"
            />
          ) : (
            <Navigation
              aria-hidden="true"
              className={`h-[18px] w-[18px] ${hasLocation ? "fill-[#0A84FF]" : ""}`}
            />
          )}
        </button>
      </div>
    </div>
  );
}
