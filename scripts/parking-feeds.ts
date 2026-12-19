import { CITY_GARAGE, MADISON_TIME_ZONE } from "../src/parking.ts";
import type { Feed, Garage, Source } from "../src/parking.ts";

const CAMPUS_FEED = "https://www.map.wisc.edu/api/v1/parking";
const CITY_FEED = "https://www.cityofmadison.com/parking/data/ramp-availability.json";

function record(value: unknown): Record<string, unknown> | null {
  return typeof value === "object" && value !== null && !Array.isArray(value)
    ? value as Record<string, unknown>
    : null;
}

function count(value: unknown) {
  return typeof value === "number" && Number.isSafeInteger(value) && value >= 0 ? value : null;
}

export function parseCampus(payload: unknown): Garage[] {
  const root = record(payload);
  if (root?.type !== "FeatureCollection" || !Array.isArray(root.features)) throw new Error("Invalid campus feed");

  const garages = new Map<string, Garage>();
  for (const entry of root.features) {
    const feature = record(entry);
    const props = record(feature?.properties);
    const geometry = record(feature?.geometry);
    if (typeof props?.lot !== "string" || typeof props.name !== "string" || !props.name.trim()) continue;
    // The campus map includes this municipal garage without its city-supplied vacancy.
    if (props.lot === "00001" || /state street campus garage/i.test(props.name)) continue;
    if (geometry?.type !== "Point" || !Array.isArray(geometry.coordinates)) continue;
    const [longitude, latitude] = geometry.coordinates;
    if (typeof longitude !== "number" || !Number.isFinite(longitude) || Math.abs(longitude) > 180 ||
        typeof latitude !== "number" || !Number.isFinite(latitude) || Math.abs(latitude) > 90) continue;
    garages.set(props.lot, {
      id: `campus-${props.lot}`,
      lot: props.lot,
      name: props.name,
      address: typeof props.street_address === "string" ? props.street_address : "",
      hours: typeof props.hours === "string" ? props.hours.trim() : "",
      coordinates: [longitude, latitude],
      available: count(props.availability),
    });
  }

  if (!garages.size) throw new Error("No campus garages");
  return [...garages.values()];
}

const cityClock = new Intl.DateTimeFormat("en-US", {
  timeZone: MADISON_TIME_ZONE,
  year: "numeric", month: "numeric", day: "numeric",
  hour: "numeric", minute: "numeric", hourCycle: "h23",
});
const months = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"];

function cityTimestamp(value: unknown) {
  if (typeof value !== "string") return null;
  const match = /^([A-Za-z]+) (\d{1,2}), (\d{4})\s*[–—-]\s*(\d{1,2}):(\d{2})\s*(am|pm)$/i.exec(value.trim());
  if (!match) return null;

  const [, monthName, dayText, yearText, hourText, minuteText, meridiem] = match;
  const month = months.findIndex(name => name.toLowerCase() === monthName.toLowerCase());
  const hour = Number(hourText) % 12 + (meridiem.toLowerCase() === "pm" ? 12 : 0);
  const day = Number(dayText);
  const year = Number(yearText);
  const minute = Number(minuteText);
  if (month < 0 || Number(hourText) < 1 || Number(hourText) > 12) return null;

  // Round-trip the two Chicago UTC offsets so DST is respected. Prefer the older occurrence during fall-back.
  const wallClock = Date.UTC(year, month, day, hour, minute);
  for (const offset of [5, 6]) {
    const time = new Date(wallClock + offset * 3_600_000);
    const parts = Object.fromEntries(cityClock.formatToParts(time).map(part => [part.type, Number(part.value)]));
    if (parts.year === year && parts.month === month + 1 && parts.day === day &&
        parts.hour === hour && parts.minute === minute) return time.toISOString();
  }
  return null;
}

export function parseCity(payload: unknown, checkedAt: string): Feed {
  const root = record(payload);
  const vacancies = record(root?.vacancies);
  if (!vacancies) throw new Error("Invalid city feed");

  return {
    checkedAt,
    publishedAt: cityTimestamp(root?.modified),
    garages: [{ ...CITY_GARAGE, available: count(vacancies["5"]) }],
  };
}

export type CampusCache = { etag: string; garages: Garage[] };

export type PollResult =
  | { feed: Feed; status: number; cache: CampusCache | null }
  | { feed: null; status: number | null; error: string; retryAfter: string | null };

export async function pollFeed(source: Source, cache: CampusCache | null, fetcher: typeof fetch = fetch,
    clock = Date.now): Promise<PollResult> {
  const campus = source === "campus";
  const headers = new Headers({ accept: "application/json" });
  if (campus && cache) headers.set("If-None-Match", cache.etag);
  let response: Response | undefined;
  try {
    response = await fetcher(campus ? CAMPUS_FEED : CITY_FEED, {
      headers, cache: "no-store", signal: AbortSignal.timeout(20_000),
    });
    const status = response.status;
    if (status === 304 && campus && cache) {
      // UW confirmed the same values. They must still pass the freeze check.
      return { status, cache, feed: {
        checkedAt: new Date(clock()).toISOString(), publishedAt: null, garages: cache.garages,
      } };
    }
    if (!response.ok) {
      await response.body?.cancel().catch(() => {});
      return { feed: null, status, error: "http", retryAfter: response.headers.get("retry-after") };
    }
    const payload: unknown = await response.json();
    const checkedAt = new Date(clock()).toISOString();
    if (!campus) return { status, cache: null, feed: parseCity(payload, checkedAt) };
    const garages = parseCampus(payload);
    const etag = response.headers.get("etag");
    return { status, cache: etag ? { etag, garages } : null, feed: { checkedAt, publishedAt: null, garages } };
  } catch (error) {
    const timeout = error instanceof Error && ["TimeoutError", "AbortError"].includes(error.name);
    return { feed: null, status: response?.status ?? null, retryAfter: response?.headers.get("retry-after") ?? null,
      error: timeout ? "timeout" : response ? "invalid-data" : "network" };
  }
}
