"use client";

import { useCallback, useEffect, useState } from "react";

const STORAGE_KEY = "onibus-rio:favorites:v1";

export function useFavorites() {
  const [favorites, setFavorites] = useState<string[]>([]);
  const [isLoaded, setIsLoaded] = useState(false);

  useEffect(() => {
    try {
      const raw = window.localStorage.getItem(STORAGE_KEY);
      if (raw) {
        const parsed = JSON.parse(raw);
        if (Array.isArray(parsed)) {
          const clean = parsed
            .filter((item): item is string => typeof item === "string")
            .map((item) => item.trim())
            .filter(Boolean);
          setFavorites(Array.from(new Set(clean)));
        }
      }
    } catch {
      // Ignore storage errors (private browsing or quota)
    } finally {
      setIsLoaded(true);
    }
  }, []);

  const persist = useCallback((next: string[]) => {
    try {
      window.localStorage.setItem(STORAGE_KEY, JSON.stringify(next));
    } catch {
      // Ignore storage errors
    }
  }, []);

  const toggleFavorite = useCallback(
    (line: string): boolean => {
      const clean = line.trim();
      if (!clean) return false;
      let added = false;
      setFavorites((prev) => {
        const exists = prev.includes(clean);
        const next = exists
          ? prev.filter((item) => item !== clean)
          : [...prev, clean];
        added = !exists;
        persist(next);
        return next;
      });
      return added;
    },
    [persist]
  );

  const addFavorites = useCallback(
    (lines: string[]) => {
      const clean = lines.map((l) => l.trim()).filter(Boolean);
      if (clean.length === 0) return;
      setFavorites((prev) => {
        const next = Array.from(new Set([...prev, ...clean]));
        persist(next);
        return next;
      });
    },
    [persist]
  );

  const removeFavorite = useCallback(
    (line: string) => {
      setFavorites((prev) => {
        const next = prev.filter((item) => item !== line);
        persist(next);
        return next;
      });
    },
    [persist]
  );

  const isFavorite = useCallback(
    (line: string) => favorites.includes(line),
    [favorites]
  );

  return {
    favorites,
    isLoaded,
    isFavorite,
    toggleFavorite,
    addFavorites,
    removeFavorite,
  };
}
