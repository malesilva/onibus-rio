"use client";

import {
  ArrowLeftRight,
  Briefcase,
  Eye,
  GraduationCap,
  Heart,
  Home,
  MapPin,
  Pencil,
  Search,
  X,
} from "lucide-react";
import { useMemo, useRef, useState } from "react";
import { FAVORITE_STOP_TAG_LABELS } from "@/hooks/useFavoriteStops";
import type {
  SavedPlace,
  SavedPlaceKind,
  SavedPlacesState,
} from "@/hooks/useSavedPlaces";
import { resolveLineColor } from "@/lib/line-colors";
import type {
  FavoriteStop,
  FavoriteStopTag,
  RouteIndexEntry,
} from "@/lib/types";

export type DirectionFilter = "all" | "0" | "1";

export interface DirectionOptionLabels {
  dir0?: string;
  dir1?: string;
}

interface LineSearchBarProps {
  routesIndex: RouteIndexEntry[];
  isLoadingIndex: boolean;
  favorites: string[];
  favoriteStops: FavoriteStop[];
  savedPlaces: SavedPlacesState;
  searchedLine: string | null;
  lineColors: Record<string, string>;
  routeByLine: Map<string, RouteIndexEntry>;
  directionFilter: DirectionFilter;
  directionLabels: DirectionOptionLabels | null;
  onChangeDirectionFilter: (next: DirectionFilter) => void;
  onToggleFavorite: (line: string) => void;
  onRemoveFavorite: (line: string) => void;
  onSelectSavedPlace: (place: SavedPlace) => void;
  onEditSavedPlace: (kind: SavedPlaceKind) => void;
  onSelectFavoriteStop: (stop: FavoriteStop) => void;
  onRemoveFavoriteStop: (stopId: string) => void;
  onSelectSearchedLine: (line: string | null) => void;
  onFocusLine: (line: string) => void;
}

function FavoriteStopIcon({ tag }: { tag: FavoriteStopTag }) {
  switch (tag) {
    case "casa":
      return <Home aria-hidden="true" className="h-4 w-4 text-slate-500 dark:text-slate-400" />;
    case "trabalho":
      return <Briefcase aria-hidden="true" className="h-4 w-4 text-slate-500 dark:text-slate-400" />;
    case "faculdade":
      return <GraduationCap aria-hidden="true" className="h-4 w-4 text-slate-500 dark:text-slate-400" />;
    default:
      return <MapPin aria-hidden="true" className="h-4 w-4 text-slate-500 dark:text-slate-400" />;
  }
}

export function LineSearchBar({
  routesIndex,
  isLoadingIndex,
  favorites,
  favoriteStops,
  savedPlaces,
  searchedLine,
  lineColors,
  routeByLine,
  directionFilter,
  directionLabels,
  onChangeDirectionFilter,
  onToggleFavorite,
  onRemoveFavorite,
  onSelectSavedPlace,
  onEditSavedPlace,
  onSelectFavoriteStop,
  onRemoveFavoriteStop,
  onSelectSearchedLine,
  onFocusLine,
}: LineSearchBarProps) {
  const [query, setQuery] = useState("");
  const [modeFilter, setModeFilter] = useState<"all" | "sppo" | "brt">("all");
  const [isOpen, setIsOpen] = useState(false);
  const inputRef = useRef<HTMLInputElement | null>(null);

  const normalizedQuery = query.trim().toLowerCase();

  const matches = useMemo(() => {
    if (!normalizedQuery && modeFilter === "all") return [];
    const exactPrefix: RouteIndexEntry[] = [];
    const contains: RouteIndexEntry[] = [];

    for (const route of routesIndex) {
      if (modeFilter !== "all" && (route.mode ?? "sppo") !== modeFilter) {
        continue;
      }

      if (!normalizedQuery) {
        contains.push(route);
        if (contains.length >= 12) break;
        continue;
      }

      const lineLower = route.line.toLowerCase();
      const nameLower = route.longName.toLowerCase();
      if (
        lineLower === normalizedQuery ||
        lineLower.startsWith(normalizedQuery) ||
        (normalizedQuery === "brt" && route.mode === "brt")
      ) {
        exactPrefix.push(route);
      } else if (
        lineLower.includes(normalizedQuery) ||
        nameLower.includes(normalizedQuery)
      ) {
        contains.push(route);
      }
      if (exactPrefix.length + contains.length >= 20) break;
    }

    return [...exactPrefix, ...contains].slice(0, 12);
  }, [routesIndex, normalizedQuery, modeFilter]);

  const handleSelectRow = (line: string) => {
    onToggleFavorite(line);
    onFocusLine(line);
    setQuery("");
    setIsOpen(false);
    inputRef.current?.blur();
  };

  const handlePreviewOnly = (e: React.MouseEvent, line: string) => {
    e.stopPropagation();
    onSelectSearchedLine(line);
    onFocusLine(line);
    setQuery("");
    setIsOpen(false);
    inputRef.current?.blur();
  };

  // Always show dropdown when focused so user can easily configure Casa / Trabalho or filter BRT
  const showDropdown = isOpen;

  return (
    <header
      className="pointer-events-none fixed inset-x-0 top-0 z-[1050] mx-auto w-full max-w-lg"
      style={{
        paddingTop: "calc(env(safe-area-inset-top, 0px) + 1.75rem)",
        paddingLeft: "calc(env(safe-area-inset-left, 0px) + 0.875rem)",
        paddingRight: "calc(env(safe-area-inset-right, 0px) + 0.875rem)",
      }}
    >
      <div className="pointer-events-auto">
        {/* Airy Frosted Glass Search Pill */}
        <div className="relative flex items-center rounded-full border border-white/95 bg-white/86 shadow-[0_8px_30px_rgba(15,23,42,0.08)] backdrop-blur-xl transition-shadow focus-within:bg-white/96 focus-within:shadow-[0_10px_34px_rgba(15,23,42,0.12)] dark:border-slate-700/80 dark:bg-slate-900/86 dark:shadow-[0_8px_30px_rgba(0,0,0,0.38)] dark:focus-within:bg-slate-900/96">
          <Search
            aria-hidden="true"
            className="pointer-events-none ml-4 h-[18px] w-[18px] shrink-0 text-slate-400 dark:text-slate-500"
          />
          <input
            ref={inputRef}
            type="search"
            inputMode="search"
            enterKeyHint="search"
            autoComplete="off"
            autoCorrect="off"
            spellCheck={false}
            value={query}
            onFocus={() => setIsOpen(true)}
            onChange={(e) => {
              setQuery(e.target.value);
              setIsOpen(true);
            }}
            onKeyDown={(e) => {
              if (e.key === "Escape") {
                setIsOpen(false);
                inputRef.current?.blur();
              } else if (
                e.key === "Enter" &&
                !e.nativeEvent.isComposing &&
                matches.length > 0
              ) {
                e.preventDefault();
                handleSelectRow(matches[0].line);
              }
            }}
            placeholder={
              isLoadingIndex
                ? "Carregando linhas..."
                : "Buscar ônibus, BRT ou bairro..."
            }
            aria-label="Buscar linha de ônibus ou BRT do Rio de Janeiro"
            className="w-full bg-transparent px-3 py-3 text-base text-slate-800 placeholder:text-slate-400 focus:outline-none dark:text-slate-100 dark:placeholder:text-slate-500"
          />
          {(query || isOpen) && (
            <button
              type="button"
              onClick={() => {
                if (query) {
                  setQuery("");
                  inputRef.current?.focus();
                } else {
                  setIsOpen(false);
                  setModeFilter("all");
                  inputRef.current?.blur();
                }
              }}
              aria-label={query ? "Limpar busca" : "Fechar busca"}
              className="mr-1.5 flex h-11 w-11 shrink-0 items-center justify-center rounded-full text-slate-400 hover:bg-slate-100 hover:text-slate-600 dark:hover:bg-slate-800 dark:hover:text-slate-200"
            >
              <X aria-hidden="true" className="h-4 w-4" />
            </button>
          )}
        </div>

        {/* Clean Breathable Search Results & Favorite Stops Panel */}
        {showDropdown && (
          <div className="mt-2.5 max-h-[56dvh] overflow-y-auto overscroll-contain rounded-3xl border border-slate-100 bg-white/98 p-2 shadow-[0_16px_44px_rgba(15,23,42,0.12)] backdrop-blur-xl dark:border-slate-800 dark:bg-slate-900/98 dark:shadow-[0_18px_48px_rgba(0,0,0,0.5)]">
            {/* Modal Filter Pills: Todos | Ônibus | BRT */}
            <div className="mb-2 flex items-center gap-1.5 px-1">
              {(
                [
                  { id: "all", label: "Todos" },
                  { id: "sppo", label: "Ônibus" },
                  { id: "brt", label: "BRT" },
                ] as const
              ).map((tab) => {
                const active = modeFilter === tab.id;
                return (
                  <button
                    key={tab.id}
                    type="button"
                    onClick={() => setModeFilter(tab.id)}
                    className={`min-h-[32px] rounded-full px-3 py-1 text-xs font-semibold transition-colors ${
                      active
                        ? "bg-slate-900 text-white dark:bg-slate-100 dark:text-slate-900"
                        : "bg-slate-100 text-slate-600 hover:bg-slate-200/80 dark:bg-slate-800 dark:text-slate-300 dark:hover:bg-slate-700"
                    }`}
                  >
                    {tab.label}
                  </button>
                );
              })}
            </div>

            {/* Dedicated Casa & Trabalho Address Cards + Saved Favorite Stops */}
            {normalizedQuery.length === 0 && modeFilter === "all" && (
              <div className="space-y-2 px-1 pb-1">
                <span className="block px-2 pt-0.5 text-[10px] font-semibold uppercase tracking-wider text-slate-400">
                  Seus endereços
                </span>
                <div className="space-y-1.5">
                  {(
                    [
                      {
                        kind: "home" as const,
                        label: "Casa",
                        emptyText: "Definir endereço de casa",
                        place: savedPlaces.home,
                        Icon: Home,
                      },
                      {
                        kind: "work" as const,
                        label: "Trabalho",
                        emptyText: "Definir endereço do trabalho",
                        place: savedPlaces.work,
                        Icon: Briefcase,
                      },
                    ] as const
                  ).map(({ kind, label, emptyText, place, Icon }) => (
                    <div
                      key={kind}
                      className="flex items-center gap-1 rounded-2xl bg-slate-50/90 px-2.5 py-2 dark:bg-slate-800/70"
                    >
                      <button
                        type="button"
                        onClick={() => {
                          setIsOpen(false);
                          inputRef.current?.blur();
                          if (place) {
                            onSelectSavedPlace(place);
                          } else {
                            onEditSavedPlace(kind);
                          }
                        }}
                        className="flex min-w-0 flex-1 items-center gap-3 text-left"
                      >
                        <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-white text-slate-600 shadow-2xs dark:bg-slate-900 dark:text-slate-300">
                          <Icon aria-hidden="true" className="h-4 w-4" />
                        </span>
                        <span className="min-w-0 flex-1">
                          <span className="block text-[13px] font-semibold text-slate-900 dark:text-slate-100">
                            {label}
                          </span>
                          <span className="block truncate text-xs text-slate-400 dark:text-slate-500">
                            {place ? place.address : emptyText}
                          </span>
                        </span>
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          setIsOpen(false);
                          inputRef.current?.blur();
                          onEditSavedPlace(kind);
                        }}
                        aria-label={`Editar endereço de ${label}`}
                        title={`Alterar ${label}`}
                        className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full text-slate-400 hover:bg-slate-200/60 hover:text-slate-700 dark:hover:bg-slate-700 dark:hover:text-slate-200"
                      >
                        <Pencil aria-hidden="true" className="h-3.5 w-3.5" />
                      </button>
                    </div>
                  ))}
                </div>

                {favoriteStops.length > 0 && (
                  <div className="pt-1">
                    <span className="block px-2 pb-1.5 text-[10px] font-semibold uppercase tracking-wider text-slate-400">
                      Paradas favoritas
                    </span>
                    <ul className="space-y-1.5">
                      {favoriteStops.map((stop) => (
                        <li
                          key={stop.id}
                          className="flex items-center gap-1 rounded-2xl bg-slate-50/90 px-2.5 py-2 dark:bg-slate-800/70"
                        >
                          <button
                            type="button"
                            onClick={() => {
                              onSelectFavoriteStop(stop);
                              setIsOpen(false);
                              inputRef.current?.blur();
                            }}
                            className="flex min-w-0 flex-1 items-center gap-3 text-left"
                          >
                            <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-white shadow-2xs dark:bg-slate-900">
                              <FavoriteStopIcon tag={stop.tag} />
                            </span>
                            <span className="min-w-0 flex-1">
                              <span className="block truncate text-[13px] font-semibold text-slate-900 dark:text-slate-100">
                                {stop.name}
                              </span>
                              <span className="block truncate text-xs text-slate-400 dark:text-slate-500">
                                {stop.lines.join(" · ")}
                              </span>
                            </span>
                          </button>
                          <button
                            type="button"
                            onClick={() => onRemoveFavoriteStop(stop.id)}
                            aria-label={`Remover parada favorita ${stop.name}`}
                            className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full text-slate-400 hover:bg-slate-200/60 hover:text-rose-500 dark:hover:bg-slate-700"
                          >
                            <Heart
                              aria-hidden="true"
                              className="h-4 w-4 fill-rose-500 text-rose-500"
                            />
                          </button>
                        </li>
                      ))}
                    </ul>
                  </div>
                )}
              </div>
            )}

            {/* Route Search Results */}
            {(normalizedQuery.length > 0 || modeFilter !== "all") &&
              (matches.length === 0 ? (
                <p className="px-4 py-5 text-center text-sm text-slate-400">
                  Nenhuma linha encontrada para &ldquo;{query.trim()}&rdquo;.
                </p>
              ) : (
                <ul
                  role="listbox"
                  aria-label="Linhas encontradas"
                  className="divide-y divide-slate-100/90 dark:divide-slate-800"
                >
                  {matches.map((route) => {
                    const fav = favorites.includes(route.line);
                    const consortiumColor = resolveLineColor(route.color);
                    const isBrt = route.mode === "brt";
                    return (
                      <li
                        key={route.line}
                        className="flex items-center gap-1 py-0.5"
                      >
                        <button
                          type="button"
                          onClick={() => handleSelectRow(route.line)}
                          className="flex min-w-0 flex-1 items-center gap-3 rounded-2xl px-2.5 py-2.5 text-left transition-colors hover:bg-slate-50 active:bg-slate-100/70 dark:hover:bg-slate-800/70 dark:active:bg-slate-800"
                        >
                          <span
                            className="inline-flex min-w-[3rem] shrink-0 items-center justify-center rounded-lg px-2 py-1 text-xs font-bold text-white"
                            style={{ backgroundColor: consortiumColor }}
                          >
                            {route.line}
                          </span>
                          <span className="min-w-0 flex-1">
                            <span className="flex items-center gap-1.5">
                              <span className="truncate text-[14px] font-medium text-slate-800 dark:text-slate-100">
                                {route.longName}
                              </span>
                              {isBrt && (
                                <span className="shrink-0 rounded bg-sky-100 px-1.5 py-0.5 text-[10px] font-bold text-sky-700 dark:bg-sky-950 dark:text-sky-300">
                                  BRT
                                </span>
                              )}
                            </span>
                            <span className="block text-xs text-slate-400 dark:text-slate-500">
                              {fav
                                ? "Nos favoritos · toque para remover"
                                : "Toque para favoritar"}
                            </span>
                          </span>
                          <span
                            className={`flex h-9 w-9 shrink-0 items-center justify-center rounded-full border ${
                              fav
                                ? "border-rose-100 bg-rose-50/70 dark:border-rose-900/60 dark:bg-rose-950/50"
                                : "border-slate-200/80 bg-white dark:border-slate-700 dark:bg-slate-800"
                            }`}
                          >
                            <Heart
                              aria-hidden="true"
                              className={`h-4 w-4 ${
                                fav
                                  ? "fill-rose-500 text-rose-500"
                                  : "text-slate-400"
                              }`}
                            />
                          </span>
                        </button>
                        {!fav && (
                          <button
                            type="button"
                            onClick={(e) => handlePreviewOnly(e, route.line)}
                            aria-label={`Visualizar linha ${route.line} sem favoritar`}
                            title="Apenas visualizar"
                            className="flex h-11 w-11 shrink-0 items-center justify-center rounded-full text-slate-400 hover:bg-slate-100 hover:text-slate-700 dark:hover:bg-slate-800 dark:hover:text-slate-200"
                          >
                            <Eye aria-hidden="true" className="h-4 w-4" />
                          </button>
                        )}
                      </li>
                    );
                  })}
                </ul>
              ))}
          </div>
        )}

        {/* Minimal Neutral Favorite Chips + Casa & Trabalho Quick Pills */}
        <div className="no-scrollbar mt-2.5 flex items-center gap-2 overflow-x-auto pb-0.5">
          {favorites.map((line) => {
            const color = resolveLineColor(lineColors[line]);
            const isBrt = routeByLine.get(line)?.mode === "brt";
            return (
              <div
                key={line}
                className="inline-flex shrink-0 items-center rounded-full border border-white/95 bg-white/88 pl-3 pr-1 shadow-[0_4px_14px_rgba(15,23,42,0.07)] backdrop-blur-xl dark:border-slate-700/80 dark:bg-slate-900/86 dark:shadow-[0_4px_14px_rgba(0,0,0,0.35)]"
              >
                <button
                  type="button"
                  onClick={() => onFocusLine(line)}
                  aria-label={`Centralizar linha favorita ${line}`}
                  className="flex min-h-[34px] items-center gap-1.5 pr-1 text-xs font-semibold text-slate-700 dark:text-slate-200"
                >
                  <span
                    className="h-2 w-2 rounded-full"
                    style={{ backgroundColor: color }}
                  />
                  <span>{isBrt ? `BRT ${line}` : line}</span>
                </button>
                <button
                  type="button"
                  onClick={() => onRemoveFavorite(line)}
                  aria-label={`Remover linha ${line} dos favoritos`}
                  className="flex h-8 w-8 items-center justify-center rounded-full text-slate-400 hover:bg-slate-100 hover:text-slate-600 dark:hover:bg-slate-800 dark:hover:text-slate-200"
                >
                  <X aria-hidden="true" className="h-3.5 w-3.5" />
                </button>
              </div>
            );
          })}

          {searchedLine && !favorites.includes(searchedLine) && (
            <div className="inline-flex shrink-0 items-center rounded-full border border-sky-100 bg-sky-50/92 pl-3 pr-1 shadow-[0_4px_14px_rgba(15,23,42,0.06)] backdrop-blur-xl dark:border-sky-800/60 dark:bg-sky-950/85">
              <button
                type="button"
                onClick={() => onFocusLine(searchedLine)}
                className="flex min-h-[34px] items-center gap-1.5 pr-1 text-xs font-semibold text-sky-800 dark:text-sky-200"
              >
                <Eye
                  aria-hidden="true"
                  className="h-3.5 w-3.5 text-sky-600 dark:text-sky-400"
                />
                <span>{searchedLine}</span>
              </button>
              <button
                type="button"
                onClick={() => onToggleFavorite(searchedLine)}
                aria-label={`Favoritar linha ${searchedLine}`}
                className="flex h-8 w-8 items-center justify-center rounded-full text-rose-500 hover:bg-sky-100/80 dark:hover:bg-sky-900/60"
              >
                <Heart aria-hidden="true" className="h-3.5 w-3.5" />
              </button>
              <button
                type="button"
                onClick={() => onSelectSearchedLine(null)}
                aria-label={`Fechar visualização da linha ${searchedLine}`}
                className="flex h-8 w-8 items-center justify-center rounded-full text-sky-600 hover:bg-sky-100/80 dark:text-sky-300 dark:hover:bg-sky-900/60"
              >
                <X aria-hidden="true" className="h-3.5 w-3.5" />
              </button>
            </div>
          )}

          {/* Casa & Trabalho Address Pills (click to jump or configure address) */}
          <button
            type="button"
            onClick={() =>
              savedPlaces.home
                ? onSelectSavedPlace(savedPlaces.home)
                : onEditSavedPlace("home")
            }
            className="inline-flex min-h-[34px] shrink-0 items-center gap-1.5 rounded-full border border-white/95 bg-white/88 px-3 py-1 text-xs font-semibold text-slate-700 shadow-[0_4px_14px_rgba(15,23,42,0.07)] backdrop-blur-xl transition-colors hover:bg-white dark:border-slate-700/80 dark:bg-slate-900/86 dark:text-slate-200"
          >
            <Home aria-hidden="true" className="h-3.5 w-3.5 text-blue-600 dark:text-blue-400" />
            <span>{savedPlaces.home ? "Casa" : "Definir Casa"}</span>
          </button>

          <button
            type="button"
            onClick={() =>
              savedPlaces.work
                ? onSelectSavedPlace(savedPlaces.work)
                : onEditSavedPlace("work")
            }
            className="inline-flex min-h-[34px] shrink-0 items-center gap-1.5 rounded-full border border-white/95 bg-white/88 px-3 py-1 text-xs font-semibold text-slate-700 shadow-[0_4px_14px_rgba(15,23,42,0.07)] backdrop-blur-xl transition-colors hover:bg-white dark:border-slate-700/80 dark:bg-slate-900/86 dark:text-slate-200"
          >
            <Briefcase aria-hidden="true" className="h-3.5 w-3.5 text-slate-500 dark:text-slate-400" />
            <span>{savedPlaces.work ? "Trabalho" : "Definir Trabalho"}</span>
          </button>
        </div>

        {/* Direction Filter Pill (Ida / Volta / Ambos) — Suggestion 2 */}
        {directionLabels && (directionLabels.dir0 || directionLabels.dir1) && (
          <div className="no-scrollbar mt-1.5 flex items-center gap-1.5 overflow-x-auto pb-0.5">
            <div
              role="group"
              aria-label="Filtrar sentido da linha"
              className="inline-flex items-center gap-0.5 rounded-full border border-white/95 bg-white/84 p-0.5 shadow-[0_4px_14px_rgba(15,23,42,0.06)] backdrop-blur-xl dark:border-slate-700/80 dark:bg-slate-900/84"
            >
              <button
                type="button"
                onClick={() => onChangeDirectionFilter("all")}
                aria-pressed={directionFilter === "all"}
                className={`inline-flex min-h-[28px] items-center gap-1 rounded-full px-2.5 py-1 text-[11px] font-semibold transition-colors ${
                  directionFilter === "all"
                    ? "bg-slate-900 text-white dark:bg-slate-100 dark:text-slate-900"
                    : "text-slate-600 hover:text-slate-900 dark:text-slate-300 dark:hover:text-white"
                }`}
              >
                <ArrowLeftRight aria-hidden="true" className="h-3 w-3" />
                <span>Ambos</span>
              </button>
              {directionLabels.dir0 && (
                <button
                  type="button"
                  onClick={() => onChangeDirectionFilter("0")}
                  aria-pressed={directionFilter === "0"}
                  className={`max-w-[10.5rem] min-h-[28px] truncate rounded-full px-2.5 py-1 text-[11px] font-semibold transition-colors ${
                    directionFilter === "0"
                      ? "bg-slate-900 text-white dark:bg-slate-100 dark:text-slate-900"
                      : "text-slate-600 hover:text-slate-900 dark:text-slate-300 dark:hover:text-white"
                  }`}
                >
                  → {directionLabels.dir0}
                </button>
              )}
              {directionLabels.dir1 && (
                <button
                  type="button"
                  onClick={() => onChangeDirectionFilter("1")}
                  aria-pressed={directionFilter === "1"}
                  className={`max-w-[10.5rem] min-h-[28px] truncate rounded-full px-2.5 py-1 text-[11px] font-semibold transition-colors ${
                    directionFilter === "1"
                      ? "bg-slate-900 text-white dark:bg-slate-100 dark:text-slate-900"
                      : "text-slate-600 hover:text-slate-900 dark:text-slate-300 dark:hover:text-white"
                  }`}
                >
                  → {directionLabels.dir1}
                </button>
              )}
            </div>
          </div>
        )}
      </div>
    </header>
  );
}
