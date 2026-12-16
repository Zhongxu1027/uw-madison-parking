import { useEffect, useState } from "react";
import { LANGUAGE_KEY, type Language } from "./language.ts";

export type ParkedCar = { id: string; at: number; note: string };
const SAVED = "uw-madison-parking.saved";
const RECENT = "uw-madison-parking.recent";
const CAR = "uw-madison-parking.car";

function read(key: string) {
  try { return localStorage.getItem(key); } catch { return null; }
}

export function parseIds(raw: string | null): string[] {
  try {
    const value: unknown = JSON.parse(raw ?? "null");
    return Array.isArray(value) ? [...new Set(value.filter(id => typeof id === "string"))] : [];
  } catch { return []; }
}

export function parseCar(raw: string | null, now: number): ParkedCar | null {
  try {
    const car = JSON.parse(raw ?? "null");
    if (!car || typeof car.id !== "string" || typeof car.note !== "string" ||
        !Number.isSafeInteger(car.at) || car.at <= 0 || car.at > now + 60_000) return null;
    return { id: car.id, at: car.at, note: car.note.slice(0, 160) };
  } catch { return null; }
}

export function usePersonal() {
  const [language, setLanguage] = useState<Language>(() => read(LANGUAGE_KEY) === "zh-CN" ? "zh-CN" : "en");
  const [favorites, setFavorites] = useState(() => parseIds(read(SAVED)));
  const [recent, setRecent] = useState(() => parseIds(read(RECENT)).slice(0, 3));
  const [car, setCar] = useState(() => parseCar(read(CAR), Date.now()));
  const [blocked, setBlocked] = useState(false);

  useEffect(() => {
    function sync({ key, newValue }: StorageEvent) {
      if (key === SAVED || key === null) setFavorites(parseIds(newValue));
      if (key === RECENT || key === null) setRecent(parseIds(newValue).slice(0, 3));
      if (key === CAR || key === null) setCar(parseCar(newValue, Date.now()));
      if (key === LANGUAGE_KEY || key === null) setLanguage(newValue === "zh-CN" ? "zh-CN" : "en");
    }
    window.addEventListener("storage", sync);
    return () => window.removeEventListener("storage", sync);
  }, []);

  function write(key: string, value: string | null) {
    try {
      if (value === null) localStorage.removeItem(key);
      else localStorage.setItem(key, value);
    } catch { setBlocked(true); }
  }

  function toggleLanguage() {
    const next = language === "en" ? "zh-CN" : "en";
    setLanguage(next);
    write(LANGUAGE_KEY, next);
  }
  function toggleFavorite(id: string) {
    const ids = favorites.includes(id) ? favorites.filter(key => key !== id) : [...favorites, id];
    setFavorites(ids);
    write(SAVED, JSON.stringify(ids));
  }
  function remember(id?: string) {
    const ids = id ? [id, ...recent.filter(key => key !== id)].slice(0, 3) : [];
    setRecent(ids);
    write(RECENT, id ? JSON.stringify(ids) : null);
  }
  function park(record: ParkedCar | null) {
    setCar(record);
    write(CAR, record ? JSON.stringify(record) : null);
  }
  return { language, toggleLanguage, favorites, toggleFavorite, recent, remember, car, park, blocked };
}
