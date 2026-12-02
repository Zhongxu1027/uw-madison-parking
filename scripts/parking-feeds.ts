import { CITY_GARAGE, MADISON_TIME_ZONE } from "../src/parking.ts";
import type { Feed, Garage, ParkingResponse } from "../src/parking.ts";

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

async function fetchJson(url: string, fetcher: typeof fetch) {
  const response = await fetcher(url, {
    headers: { accept: "application/json" },
    cache: "no-store",
    signal: AbortSignal.timeout(20_000),
  });
  if (!response.ok) throw new Error(`Parking feed returned ${response.status}`);
  return await response.json() as unknown;
}

export async function loadParking(fetcher: typeof fetch = fetch): Promise<ParkingResponse> {
  const [campus, city] = await Promise.allSettled([
    fetchJson(CAMPUS_FEED, fetcher).then(payload => ({
      checkedAt: new Date().toISOString(), publishedAt: null, garages: parseCampus(payload),
    })),
    fetchJson(CITY_FEED, fetcher).then(payload => parseCity(payload, new Date().toISOString())),
  ]);
  return {
    campus: campus.status === "fulfilled" ? campus.value : null,
    city: city.status === "fulfilled" ? city.value : null,
  };
}
