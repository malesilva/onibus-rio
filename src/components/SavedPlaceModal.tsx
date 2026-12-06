"use client";

import {
  Briefcase,
  Home,
  Loader2,
  MapPin,
  Navigation,
  Search,
  Trash2,
  X,
} from "lucide-react";
import { useEffect, useRef, useState } from "react";
import type { SavedPlace, SavedPlaceKind } from "@/hooks/useSavedPlaces";
import type { GeocodeSuggestion } from "@/lib/types";

interface SavedPlaceModalProps {
  kind: SavedPlaceKind | null;
  currentPlace: SavedPlace | null;
  onSave: (
    kind: SavedPlaceKind,
    place: { address: string; lat: number; lng: number }
  ) => void;
  onClear: (kind: SavedPlaceKind) => void;
  onClose: () => void;
}

export function SavedPlaceModal({
  kind,
  currentPlace,
  onSave,
  onClear,
  onClose,
}: SavedPlaceModalProps) {
  const dialogRef = useRef<HTMLDialogElement | null>(null);
  const inputRef = useRef<HTMLInputElement | null>(null);
  const [query, setQuery] = useState("");
  const [results, setResults] = useState<GeocodeSuggestion[]>([]);
  const [isSearching, setIsSearching] = useState(false);
  const [isLocating, setIsLocating] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog) return;

    if (kind && !dialog.open) {
      setQuery(currentPlace?.address ?? "");
      setResults([]);
      setError(null);
      dialog.showModal();
      setTimeout(() => inputRef.current?.focus(), 60);
    } else if (!kind && dialog.open) {
      dialog.close();
    }
  }, [kind, currentPlace]);

  // Debounced address search in Rio de Janeiro
  useEffect(() => {
    if (!kind) return;
    const trimmed = query.trim();
    if (trimmed.length < 3 || trimmed === currentPlace?.address) {
      setResults([]);
      setIsSearching(false);
      return;
    }

    const controller = new AbortController();
    const timer = window.setTimeout(async () => {
      setIsSearching(true);
      setError(null);
      try {
        const res = await fetch(
          `/api/geocode?q=${encodeURIComponent(trimmed)}`,
          { signal: controller.signal }
        );
        if (!res.ok) throw new Error("Não foi possível buscar endereços.");
        const data = (await res.json()) as { results?: GeocodeSuggestion[] };
        setResults(data.results ?? []);
      } catch (err) {
        if (err instanceof DOMException && err.name === "AbortError") return;
        setError("Falha ao buscar endereço. Tente novamente.");
      } finally {
        setIsSearching(false);
      }
    }, 350);

    return () => {
      window.clearTimeout(timer);
      controller.abort();
    };
  }, [query, kind, currentPlace?.address]);

  const handleUseCurrentGps = () => {
    if (!kind || typeof window === "undefined" || !("geolocation" in navigator)) {
      setError("Geolocalização não disponível neste navegador.");
      return;
    }
    setIsLocating(true);
    setError(null);

    navigator.geolocation.getCurrentPosition(
      async (pos) => {
        const lat = pos.coords.latitude;
        const lng = pos.coords.longitude;
        let address = `${lat.toFixed(4)}, ${lng.toFixed(4)}`;
        try {
          const res = await fetch(
            `/api/geocode?lat=${encodeURIComponent(lat)}&lng=${encodeURIComponent(lng)}`
          );
          if (res.ok) {
            const data = (await res.json()) as { result?: GeocodeSuggestion };
            if (data.result?.fullAddress) {
              address = data.result.fullAddress;
            }
          }
        } catch {
          // Keep coordinate fallback if reverse geocode fails
        } finally {
          setIsLocating(false);
          onSave(kind, { address, lat, lng });
          onClose();
        }
      },
      () => {
        setIsLocating(false);
        setError(
          "Não foi possível obter sua localização. Digite o endereço acima."
        );
      },
      { enableHighAccuracy: true, timeout: 10_000, maximumAge: 15_000 }
    );
  };

  const title = kind === "work" ? "Endereço do Trabalho" : "Endereço de Casa";

  return (
    <dialog
      ref={dialogRef}
      aria-labelledby="saved-place-modal-title"
      onCancel={(e) => {
        e.preventDefault();
        onClose();
      }}
      onClick={(e) => {
        if (e.target === dialogRef.current) onClose();
      }}
      className="fixed inset-0 z-[1200] m-auto w-[min(92vw,26rem)] max-h-[82dvh] overflow-hidden rounded-[28px] border border-white/90 bg-white p-0 shadow-2xl backdrop:bg-slate-950/45 backdrop:backdrop-blur-xs dark:border-slate-700/80 dark:bg-slate-900"
    >
      {kind && (
        <div className="flex max-h-[82dvh] flex-col">
          {/* Header */}
          <div className="flex items-center justify-between gap-3 border-b border-slate-100 px-5 py-4 dark:border-slate-800">
            <div className="flex items-center gap-2.5">
              <span className="flex h-9 w-9 items-center justify-center rounded-xl bg-blue-50 text-blue-600 dark:bg-blue-950/70 dark:text-blue-300">
                {kind === "work" ? (
                  <Briefcase aria-hidden="true" className="h-4 w-4" />
                ) : (
                  <Home aria-hidden="true" className="h-4 w-4" />
                )}
              </span>
              <h1
                id="saved-place-modal-title"
                className="text-base font-semibold text-slate-900 dark:text-slate-50"
              >
                {title}
              </h1>
            </div>

            <button
              type="button"
              onClick={onClose}
              aria-label="Fechar"
              className="flex h-10 w-10 items-center justify-center rounded-full border border-slate-200/80 text-slate-500 hover:bg-slate-50 dark:border-slate-700 dark:text-slate-400 dark:hover:bg-slate-800"
            >
              <X aria-hidden="true" className="h-4 w-4" />
            </button>
          </div>

          {/* Search input & GPS button */}
          <div className="space-y-3 px-5 py-4">
            <div className="relative flex items-center rounded-2xl border border-slate-200 bg-slate-50/80 focus-within:border-blue-500 focus-within:bg-white dark:border-slate-700 dark:bg-slate-800/80 dark:focus-within:bg-slate-800">
              <Search
                aria-hidden="true"
                className="ml-3.5 h-4 w-4 shrink-0 text-slate-400"
              />
              <input
                ref={inputRef}
                type="text"
                inputMode="search"
                autoComplete="street-address"
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                placeholder="Ex: Rua Doutor Agra, 80, Catumbi, Rio de Janeiro - RJ"
                aria-label={`Digite o ${title.toLowerCase()} completo`}
                className="w-full bg-transparent px-3 py-3 text-base text-slate-900 placeholder:text-slate-400 focus:outline-none dark:text-slate-100"
              />
              {isSearching ? (
                <Loader2
                  aria-hidden="true"
                  className="mr-3 h-4 w-4 shrink-0 animate-spin text-blue-500"
                />
              ) : (
                query && (
                  <button
                    type="button"
                    onClick={() => {
                      setQuery("");
                      setResults([]);
                      inputRef.current?.focus();
                    }}
                    aria-label="Limpar endereço"
                    className="mr-2 flex h-7 w-7 shrink-0 items-center justify-center rounded-full text-slate-400 hover:bg-slate-200/70 dark:hover:bg-slate-700"
                  >
                    <X aria-hidden="true" className="h-3.5 w-3.5" />
                  </button>
                )
              )}
            </div>

            <p className="px-1 text-[11px] text-slate-500 dark:text-slate-400">
              Inclua rua, número e bairro para localização exata no mapa e nos
              trajetos.
            </p>

            <button
              type="button"
              onClick={handleUseCurrentGps}
              disabled={isLocating}
              className="flex w-full items-center justify-center gap-2 rounded-2xl bg-sky-50 px-3.5 py-2.5 text-xs font-semibold text-sky-700 transition-colors hover:bg-sky-100/80 disabled:opacity-70 dark:bg-sky-950/70 dark:text-sky-300 dark:hover:bg-sky-900/60"
            >
              {isLocating ? (
                <Loader2 aria-hidden="true" className="h-4 w-4 animate-spin" />
              ) : (
                <Navigation aria-hidden="true" className="h-3.5 w-3.5" />
              )}
              <span>
                {isLocating
                  ? "Obtendo endereço atual..."
                  : "Usar minha localização atual"}
              </span>
            </button>

            {error && (
              <p className="text-xs font-medium text-rose-600 dark:text-rose-400">
                {error}
              </p>
            )}
          </div>

          {/* Suggestions list */}
          <div className="flex-1 overflow-y-auto overscroll-contain px-5 pb-4">
            {results.length > 0 && (
              <ul className="divide-y divide-slate-100 rounded-2xl border border-slate-100 dark:divide-slate-800 dark:border-slate-800">
                {results.map((item) => (
                  <li key={item.id}>
                    <button
                      type="button"
                      onClick={() => {
                        onSave(kind, {
                          address: item.fullAddress,
                          lat: item.lat,
                          lng: item.lng,
                        });
                        onClose();
                      }}
                      className="flex w-full items-start gap-3 px-3.5 py-3 text-left transition-colors hover:bg-slate-50 dark:hover:bg-slate-800/70"
                    >
                      <MapPin
                        aria-hidden="true"
                        className="mt-0.5 h-4 w-4 shrink-0 text-blue-500"
                      />
                      <span className="min-w-0 flex-1">
                        <span className="block truncate text-sm font-medium text-slate-900 dark:text-slate-100">
                          {item.title}
                        </span>
                        <span className="block truncate text-xs text-slate-400">
                          {item.subtitle}
                        </span>
                      </span>
                    </button>
                  </li>
                ))}
              </ul>
            )}

            {results.length === 0 &&
              !isSearching &&
              query.trim().length >= 4 &&
              query.trim() !== currentPlace?.address && (
                <p className="px-2 py-3 text-center text-xs text-slate-400">
                  Nenhum endereço encontrado. Tente incluir rua, número e bairro
                  no Rio.
                </p>
              )}

            {currentPlace && (
              <button
                type="button"
                onClick={() => {
                  onClear(kind);
                  onClose();
                }}
                className="mt-3 flex w-full items-center justify-center gap-1.5 rounded-2xl border border-rose-200/80 py-2.5 text-xs font-semibold text-rose-600 transition-colors hover:bg-rose-50 dark:border-rose-900/60 dark:text-rose-400 dark:hover:bg-rose-950/50"
              >
                <Trash2 aria-hidden="true" className="h-3.5 w-3.5" />
                <span>Remover endereço salvo</span>
              </button>
            )}
          </div>
        </div>
      )}
    </dialog>
  );
}
