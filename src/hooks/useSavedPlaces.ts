"use client";

import { useCallback, useEffect, useState } from "react";

export type SavedPlaceKind = "home" | "work";

export interface SavedPlace {
  kind: SavedPlaceKind;
  address: string;
  lat: number;
  lng: number;
}

export interface SavedPlacesState {
  home: SavedPlace | null;
  work: SavedPlace | null;
}

const STORAGE_KEY = "onibus-rio:saved-places:v1";

export function useSavedPlaces() {
  const [places, setPlaces] = useState<SavedPlacesState>({
    home: null,
    work: null,
  });

  useEffect(() => {
    try {
      const raw = window.localStorage.getItem(STORAGE_KEY);
      if (raw) {
        const parsed = JSON.parse(raw) as Partial<SavedPlacesState>;
        setPlaces({
          home:
            parsed.home &&
            typeof parsed.home.lat === "number" &&
            typeof parsed.home.lng === "number"
              ? parsed.home
              : null,
          work:
            parsed.work &&
            typeof parsed.work.lat === "number" &&
            typeof parsed.work.lng === "number"
              ? parsed.work
              : null,
        });
      }
    } catch {
      // ignore storage errors
    }
  }, []);

  const persist = useCallback((next: SavedPlacesState) => {
    try {
      window.localStorage.setItem(STORAGE_KEY, JSON.stringify(next));
    } catch {
      // ignore storage errors
    }
  }, []);

  const savePlace = useCallback(
    (kind: SavedPlaceKind, place: Omit<SavedPlace, "kind">) => {
      setPlaces((prev) => {
        const next: SavedPlacesState = {
          ...prev,
          [kind]: { ...place, kind },
        };
        persist(next);
        return next;
      });
    },
    [persist]
  );

  const clearPlace = useCallback(
    (kind: SavedPlaceKind) => {
      setPlaces((prev) => {
        const next: SavedPlacesState = {
          ...prev,
          [kind]: null,
        };
        persist(next);
        return next;
      });
    },
    [persist]
  );

  return {
    places,
    savePlace,
    clearPlace,
  };
}
