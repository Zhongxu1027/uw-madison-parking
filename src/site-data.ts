import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import campusDirectory from "./data/garages.json";
import mapUrl from "./data/campus-map.json?url";
import { CITY_GARAGE, isStale, type Feed, type Garage, type ParkingRow, type Source } from "./parking";
import { readParking, newestFeed, type Snapshot } from "./parking-client";
import type { CampusMapData } from "./map/geometry";
import { MINUTE } from "./planner";

export const knownCampus: Garage[] = campusDirectory.map(row => ({
  ...row, coordinates: [row.coordinates[0], row.coordinates[1]],
}));
export const sources = ["campus", "city"] as const;
export const liveUrl: string | undefined = import.meta.env.VITE_PARKING_API_URL;
type FeedState = { feed: Feed | null; failed: boolean };
export type SourceStates = Record<Source, FeedState>;
const emptyFeed: FeedState = { feed: null, failed: false };

export function useParking() {
  const [states, setStates] = useState<SourceStates>({ campus: emptyFeed, city: emptyFeed });
  const [busy, setBusy] = useState(() => navigator.onLine);
  const [slow, setSlow] = useState(false);
  const [now, setNow] = useState(Date.now);
  const [offline, setOffline] = useState(() => !navigator.onLine);
  const inFlight = useRef<AbortController | null>(null);
  const lastStarted = useRef(0);

  const refresh = useCallback(async () => {
    if (inFlight.current || !navigator.onLine) return false;
    const request = new AbortController();
    inFlight.current = request;
    lastStarted.current = Date.now();
    setBusy(true);
    let result: Snapshot | null = null;
    try {
      result = await readParking(liveUrl, request.signal);
    } catch {
      // A failed request never erases the previously loaded directory.
    } finally {
      if (inFlight.current === request) inFlight.current = null;
    }
    if (request.signal.aborted) return false;
    const checked = Date.now();
    const update = (previous: SourceStates, source: Source) => ({
      feed: newestFeed(previous[source].feed, result?.[source]),
      failed: !result?.[source]?.garages.length || !!result.failed?.includes(source),
    });
    setStates(previous => ({ campus: update(previous, "campus"), city: update(previous, "city") }));
    setNow(checked);
    setBusy(false);
    return sources.some(source => {
      const feed = result?.[source];
      return !!feed?.garages.length && !isStale(source, feed, !!result?.failed?.includes(source), checked);
    });
  }, []);

  useEffect(() => {
    let timer: number;
    const tick = () => {
      window.clearTimeout(timer);
      if (document.visibilityState !== "visible") return;
      const time = Date.now();
      setNow(time);
      const elapsed = time - lastStarted.current;
      if (navigator.onLine && !inFlight.current && (elapsed >= MINUTE || elapsed < 0)) void refresh();
      const wait = MINUTE - (time - lastStarted.current);
      timer = window.setTimeout(tick, Math.max(50, Math.min(MINUTE - time % MINUTE, wait > 0 ? wait : MINUTE)));
    };
    const online = () => { setOffline(false); lastStarted.current = 0; tick(); };
    const offline = () => {
      inFlight.current?.abort();
      inFlight.current = null;
      setBusy(false);
      setOffline(true);
      setNow(Date.now());
    };
    tick();
    document.addEventListener("visibilitychange", tick);
    window.addEventListener("online", online);
    window.addEventListener("offline", offline);
    return () => {
      window.clearTimeout(timer);
      document.removeEventListener("visibilitychange", tick);
      window.removeEventListener("online", online);
      window.removeEventListener("offline", offline);
      inFlight.current?.abort();
      inFlight.current = null;
    };
  }, [refresh]);

  // Make the directory available before a slow live request times out.
  useEffect(() => {
    const timeout = window.setTimeout(() => setSlow(true), 1400);
    return () => window.clearTimeout(timeout);
  }, []);

  const rows = useMemo(() => sources.flatMap<ParkingRow>(source => {
    const { feed, failed } = states[source];
    const directory = source === "city" ? [CITY_GARAGE] : knownCampus;
    // Keep locally saved spots usable even if an operator temporarily omits
    // that garage. The directory supplies no counts.
    const current = feed?.garages ?? [];
    const garages = [...current, ...directory.filter(g => !current.some(reading => reading.id === g.id))];
    const stale = offline || !!feed && isStale(source, feed, failed, now);
    return garages.map(garage => ({
      garage: garage.lot === "80" && garage.address === "West Dayton Street" ?
        { ...garage, address: "1308 W. Dayton Street" } : garage,
      source, stale,
    }));
  }), [states, now, offline]);

  const pending = busy && sources.every(source => !states[source].feed && !states[source].failed);
  return { states, busy, now, refresh, pending, showSkeleton: pending && !offline && !slow, offline, rows };
}

export function useCampusMap() {
  const [data, setData] = useState<CampusMapData | null>(null);
  const [failed, setFailed] = useState(false);
  const [reload, setReload] = useState(0);
  useEffect(() => {
    const request = new AbortController();
    setFailed(false);
    fetch(mapUrl, { signal: request.signal }).then(async response => {
      if (!response.ok) throw new Error("Map unavailable");
      const map = await response.json() as CampusMapData;
      if (!map.walk?.length || !map.layers?.water || !map.labels) throw new Error("Incomplete map");
      if (!request.signal.aborted) setData(map);
    }).catch(() => { if (!request.signal.aborted) setFailed(true); });
    return () => request.abort();
  }, [reload]);
  return { data, failed, retry: () => setReload(n => n + 1) };
}
