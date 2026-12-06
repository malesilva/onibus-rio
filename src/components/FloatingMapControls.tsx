"use client";

import { Loader2, Moon, Navigation, Search, Sun } from "lucide-react";
import type { ThemePreference } from "@/lib/theme";

interface FloatingMapControlsProps {
  isDark: boolean;
  themePreference: ThemePreference;
  onToggleTheme: () => void;
  isSearchExpanded: boolean;
  hasActiveRoute: boolean;
  onToggleSearch: () => void;
  isLocating: boolean;
  hasLocation: boolean;
  sheetMode: "none" | "stop" | "vehicle" | "tray" | "route" | "bubble";
  onLocate: () => void;
}

export function FloatingMapControls({
  isDark,
  themePreference,
  onToggleTheme,
  isSearchExpanded,
  hasActiveRoute,
  onToggleSearch,
  isLocating,
  hasLocation,
  sheetMode,
  onLocate,
}: FloatingMapControlsProps) {
  const bottomOffset =
    sheetMode === "stop" || sheetMode === "vehicle"
      ? "calc(min(68dvh, 34rem) + 0.75rem)"
      : sheetMode === "route"
        ? "calc(min(58dvh, 27rem) + 0.75rem)"
        : sheetMode === "tray"
          ? "calc(15.5rem + env(safe-area-inset-bottom, 0px))"
          : sheetMode === "bubble"
            ? "calc(5.6rem + env(safe-area-inset-bottom, 0px))"
            : "calc(1.75rem + env(safe-area-inset-bottom, 0px))";

  return (
    <div
      className="fixed right-3 z-[1042] flex items-end gap-2.5 transition-[bottom] duration-200"
      style={{
        right: "max(0.875rem, env(safe-area-inset-right, 0px))",
        bottom: bottomOffset,
      }}
    >
      {/* Apple Maps Liquid Glass Vertical Capsule: Search + Theme + Locate (Map locked to Aero Neutro) */}
      <div className="flex flex-col items-center rounded-full border border-white/95 bg-white/84 p-1 shadow-[0_8px_28px_rgba(15,23,42,0.11)] backdrop-blur-xl dark:border-slate-700/80 dark:bg-slate-900/84 dark:shadow-[0_8px_28px_rgba(0,0,0,0.4)]">
        {/* Search / Trip Planner Button */}
        <button
          type="button"
          onClick={onToggleSearch}
          aria-label={
            isSearchExpanded
              ? "Fechar busca de endereço, trajeto ou linha"
              : "Abrir busca de endereço, trajeto ou linha"
          }
          aria-expanded={isSearchExpanded}
          title="Buscar endereço, trajeto ou linha"
          className={`relative flex h-11 w-11 items-center justify-center rounded-full transition-colors active:scale-95 ${
            isSearchExpanded
              ? "bg-blue-600 text-white shadow-xs"
              : "text-slate-700 hover:bg-slate-100/70 dark:text-slate-100 dark:hover:bg-slate-800/80"
          }`}
        >
          <Search aria-hidden="true" className="h-[19px] w-[19px]" />
          {hasActiveRoute && !isSearchExpanded && (
            <span
              aria-hidden="true"
              className="absolute right-2.5 top-2.5 h-2 w-2 rounded-full bg-blue-500 ring-2 ring-white dark:ring-slate-900"
            />
          )}
        </button>

        <span
          aria-hidden="true"
          className="my-0.5 h-px w-6 bg-slate-200/90 dark:bg-slate-700/80"
        />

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

        {/* Geolocation Button */}
        <button
          type="button"
          onClick={onLocate}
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
