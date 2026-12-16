import { availabilityStatus, distanceMeters, hasSpaces, MADISON_TIME_ZONE, MIN_SAMPLE_DAYS, recommendedOrder,
  type Coordinates, type Garage, type ParkingRow, type Source } from "./parking.ts";
import { accessAdvisory, hasCharging } from "./facilities.ts";
import { estimateStay } from "./visitor-rates.ts";
import type { Language } from "./language.ts";

export const MINUTE = 60_000;
export const ARRIVALS = [0, 15, 30, 60] as const;
export const DURATIONS = [30, 60, 90, 120, 180, 240, 300, 360, 480, 600, 720, 1440];
export const DEFAULT_STAY = 120;
export type Arrival = { after: typeof ARRIVALS[number] } | { at: number };
export type Visit = { arrival: Arrival; stay: number };
export type Sort = "closest" | "spaces" | "price" | "lot";
export type Filters = {
  spaces: 0 | 1 | 20;
  source: Source | "all";
  maxCost: number | null;
  maxWalk: number | null;
  charging: boolean;
};
export const DEFAULT_FILTERS: Filters = { spaces: 0, source: "all", maxCost: null, maxWalk: null, charging: false };

export function activeFilterCount(filters: Filters) {
  return (Object.keys(filters) as (keyof Filters)[]).filter(key => filters[key] !== DEFAULT_FILTERS[key]).length;
}

export function arrivalTime(arrival: Arrival, now: number) {
  return "at" in arrival ? arrival.at : now + arrival.after * MINUTE;
}

export function isLater(arrival: Arrival) {
  return "at" in arrival || arrival.after > 0;
}

const localFormat = new Intl.DateTimeFormat("en-CA", {
  timeZone: MADISON_TIME_ZONE, year: "numeric", month: "2-digit", day: "2-digit",
  hour: "2-digit", minute: "2-digit", hourCycle: "h23",
});

export function madisonInput(at: number) {
  const p = Object.fromEntries(localFormat.formatToParts(at).map(({ type, value }) => [type, value]));
  return p.year + "-" + p.month + "-" + p.day + "T" + p.hour + ":" + p.minute;
}

// A wall time can be absent in spring and occur twice in autumn. Choose the
// earliest future occurrence for a visit and the most recent past one for a car.
export function parseMadisonInput(input: string, now: number, mode: "arrival" | "parked" = "arrival") {
  if (!/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/.test(input)) return null;
  const wall = Date.parse(input + ":00Z");
  if (!Number.isFinite(wall)) return null;
  for (const offset of mode === "arrival" ? [5, 6] : [6, 5]) {
    const at = wall + offset * 60 * MINUTE;
    const eligible = mode === "arrival" ? at > now : at <= now;
    if (eligible && Math.abs(now - at) <= 7 * 1440 * MINUTE && madisonInput(at) === input) return at;
  }
  return null;
}

const clocks = {
  en: new Intl.DateTimeFormat("en-US", { timeZone: MADISON_TIME_ZONE, hour: "numeric", minute: "2-digit", hour12: true }),
  "zh-CN": new Intl.DateTimeFormat("zh-CN", { timeZone: MADISON_TIME_ZONE, hour: "2-digit", minute: "2-digit", hourCycle: "h23" }),
};
export function clock(at: number, language: Language) {
  return clocks[language].format(at);
}

export function shortDate(at: number, language: Language) {
  return new Intl.DateTimeFormat(language, {
    timeZone: MADISON_TIME_ZONE, weekday: "short", month: "short", day: "numeric",
  }).format(at);
}

export function durationLabel(minutes: number, language: Language) {
  if (minutes < 60) return language === "en" ? minutes + " min" : minutes + " 分钟";
  const hours = minutes / 60;
  return language === "en" ? hours + (hours === 1 ? " hour" : " hours") : hours + " 小时";
}

export function readVisit(params: URLSearchParams, now: number): Visit {
  const stay = Number(params.get("stay"));
  const at = Number(params.get("at"));
  const after = ARRIVALS.find(value => value === Number(params.get("in"))) ?? 0;
  const scheduled = Number.isSafeInteger(at) && at > now && at <= now + 7 * 1440 * MINUTE;
  return {
    arrival: scheduled ? { at } : { after },
    stay: DURATIONS.includes(stay) ? stay : DEFAULT_STAY,
  };
}

export function updatePlanUrl(url: URL, buildingId: string | null, lotId: string | null, visit: Visit) {
  const { arrival, stay } = visit;
  const params = url.searchParams;
  for (const key of ["b", "lot", "in", "at", "stay"]) params.delete(key);
  if (buildingId) params.set("b", buildingId);
  if (lotId) params.set("lot", lotId);
  if ("at" in arrival) params.set("at", String(arrival.at));
  else if (arrival.after) params.set("in", String(arrival.after));
  if (stay !== DEFAULT_STAY) params.set("stay", String(stay));
  return url;
}

export function shortName(garage: Garage) {
  if (garage.lot === "20" && garage.name === "Lot 20 Ramp") return "University Avenue Ramp";
  if (garage.lot === "130" && /^Lot 130$/i.test(garage.name)) return "Picnic Point";
  return garage.name.replace(/\s*\(Lot \d+\)$/i, "");
}

export function planParking(rows: ParkingRow[], destination: Coordinates | null, routes: Map<string, number>,
  now: number, { arrival, stay }: Visit) {
  const start = arrivalTime(arrival, now);
  const date = madisonInput(start).slice(0, 10);
  const lastMinute = (Math.floor(start / MINUTE) + stay - 1) * MINUTE;
  const overnight = date !== madisonInput(lastMinute).slice(0, 10);
  return rows.map(row => {
    const { garage, stale, source } = row;
    const forecast = !stale && "after" in arrival && arrival.after > 0 ?
      garage.outlook?.forecasts.find(f => f.minutes === arrival.after && Math.abs(f.at - start) < 5 * MINUTE) : undefined;
    const current = stale ? null : garage.available;
    const expected = forecast && forecast.sampleDays >= MIN_SAMPLE_DAYS && !forecast.restricted && current !== null ?
      forecast.available : null;
    const reading = isLater(arrival) ? expected : current;
    const estimate = estimateStay(garage, source, start, stay);
    const advisory = accessAdvisory(garage.lot, date);
    const noOvernight = garage.lot === "29" && overnight;
    const status = advisory === "picnicClosed" || noOvernight || estimate.closed || forecast?.restricted ? "restricted" :
      availabilityStatus({ ...row, garage: { ...garage, available: reading } }, start);
    const walk = routes.get(garage.id);
    const distance = destination ? walk ?? Math.round(distanceMeters(garage.coordinates, destination) * 1.3) : null;
    const minutes = distance === null ? null : Math.max(1, Math.round(distance / 80));
    return {
      ...row, estimate, distance, minutes, walk, forecast, current, advisory, noOvernight, charging: hasCharging(garage),
      count: status === "restricted" ? null : reading,
      status: stale && garage.available !== null && status !== "restricted" ? "old" as const : status,
      recommended: hasSpaces(status),
    };
  });
}
export type PlannedRow = ReturnType<typeof planParking>[number];

// Suspended sources must still be findable when an availability filter was active.
export function countOptions(rows: PlannedRow[], filters: Filters) {
  const candidates = rows.filter(row => (filters.source === "all" || row.source === filters.source) &&
    (!filters.charging || row.charging));
  const hasCounts = candidates.some(row => row.count !== null);
  const hasCurrent = candidates.some(row => row.current !== null && row.status !== "restricted");
  return { hasCounts, hasCurrent, applied: !hasCounts && filters.spaces ? { ...filters, spaces: 0 as const } : filters };
}

export function filterParking(rows: PlannedRow[], filters: Filters, sort: Sort) {
  const selected = rows.filter(({ count, recommended, source, minutes, estimate, status, charging }) => {
    if (filters.charging && !charging) return false;
    if (filters.spaces && (!recommended || (count ?? 0) < filters.spaces)) return false;
    if (filters.source !== "all" && source !== filters.source) return false;
    if (filters.maxWalk !== null && (minutes === null || minutes > filters.maxWalk)) return false;
    if (filters.maxCost !== null && (status === "restricted" || estimate.cents === null || estimate.cents > filters.maxCost)) return false;
    return true;
  });
  if (sort === "closest") return recommendedOrder(selected);
  if (sort === "lot") return selected.sort((a, b) => Number(a.garage.lot ?? Infinity) - Number(b.garage.lot ?? Infinity));
  function priority(row: PlannedRow) {
    if (row.status === "restricted" || row.status === "full") return 2;
    return sort === "spaces" && !row.recommended ? 1 : 0;
  }
  return selected.sort((a, b) => priority(a) - priority(b) ||
    (sort === "price" ? (a.estimate.cents ?? Infinity) - (b.estimate.cents ?? Infinity) : (b.count ?? -1) - (a.count ?? -1)) ||
    Number(b.recommended) - Number(a.recommended) || (a.distance ?? 0) - (b.distance ?? 0) ||
    (b.count ?? -1) - (a.count ?? -1) || a.garage.name.localeCompare(b.garage.name, "en"));
}
