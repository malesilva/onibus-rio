"use client";

import { useCallback, useEffect, useState } from "react";
import type { FavoriteStop, FavoriteStopTag } from "@/lib/types";

const STORAGE_KEY = "onibus-rio:favorite-stops:v1";

export const FAVORITE_STOP_TAG_LABELS: Record<FavoriteStopTag, string> = {
  casa: "Casa",
  trabalho: "Trabalho",
  faculdade: "Faculdade",
  outro: "Parada",
};

export function useFavoriteStops() {
  const [favoriteStops, setFavoriteStops] = useState<FavoriteStop[]>([]);
  const [isLoaded, setIsLoaded] = useState(false);

  useEffect(() => {
    try {
      const raw = window.localStorage.getItem(STORAGE_KEY);
      if (raw) {
        const parsed = JSON.parse(raw);
        if (Array.isArray(parsed)) {
          setFavoriteStops(
            parsed.filter(
              (item): item is FavoriteStop =>
                Boolean(item) &&
                typeof item.id === "string" &&
                typeof item.name === "string" &&
                typeof item.lat === "number" &&
                typeof item.lng === "number"
            )
          );
        }
      }
    } catch {
      // ignore storage errors
    } finally {
      setIsLoaded(true);
    }
  }, []);

  const persist = useCallback((next: FavoriteStop[]) => {
    try {
      window.localStorage.setItem(STORAGE_KEY, JSON.stringify(next));
    } catch {
      // ignore storage errors
    }
  }, []);

  const isFavoriteStop = useCallback(
    (stopId: string) => favoriteStops.some((s) => s.id === stopId),
    [favoriteStops]
  );

  const getFavoriteStop = useCallback(
    (stopId: string) => favoriteStops.find((s) => s.id === stopId) ?? null,
    [favoriteStops]
  );

  const toggleFavoriteStop = useCallback(
    (stop: {
      id: string;
      name: string;
      lat: number;
      lng: number;
      lines: string[];
    }) => {
      setFavoriteStops((prev) => {
        const exists = prev.some((s) => s.id === stop.id);
        const next = exists
          ? prev.filter((s) => s.id !== stop.id)
          : [
              ...prev,
              {
                id: stop.id,
                name: stop.name,
                lat: stop.lat,
                lng: stop.lng,
                lines: Array.from(new Set(stop.lines)),
                tag: "outro" as FavoriteStopTag,
              },
            ];
        persist(next);
        return next;
      });
    },
    [persist]
  );

  const updateFavoriteStopTag = useCallback(
    (stopId: string, tag: FavoriteStopTag) => {
      setFavoriteStops((prev) => {
        const next = prev.map((s) => (s.id === stopId ? { ...s, tag } : s));
        persist(next);
        return next;
      });
    },
    [persist]
  );

  const removeFavoriteStop = useCallback(
    (stopId: string) => {
      setFavoriteStops((prev) => {
        const next = prev.filter((s) => s.id !== stopId);
        persist(next);
        return next;
      });
    },
    [persist]
  );

  return {
    favoriteStops,
    isLoaded,
    isFavoriteStop,
    getFavoriteStop,
    toggleFavoriteStop,
    updateFavoriteStopTag,
    removeFavoriteStop,
  };
}
