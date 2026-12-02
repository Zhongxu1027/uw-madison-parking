export const MADISON_TIME_ZONE = "America/Chicago";

export const CAMPUS_MAP_URL = "https://www.map.wisc.edu/";
export const CAMPUS_HOURS_URL = "https://transportation.wisc.edu/parking-lots/locations-and-hours/";
export const CITY_GARAGE_URL = "https://www.cityofmadison.com/parking/garages-lots/state-street-campus-garage";
export const CITY_AVAILABILITY_URL = "https://www.cityofmadison.com/parking/garages-lots/current-hourly-parking-availability";

export type Coordinates = readonly [longitude: number, latitude: number];

export type Garage = {
  id: string;
  lot: string | null;
  name: string;
  address: string;
  hours: string;
  coordinates: Coordinates;
  available: number | null;
};

export type Feed = {
  checkedAt: string;
  publishedAt: string | null;
  garages: Garage[];
};

export type Source = "campus" | "city";
export type ParkingResponse = Record<Source, Feed | null>;

export const CITY_GARAGE: Garage = {
  id: "city-5",
  lot: null,
  name: "State Street Campus Garage",
  address: "415 N. Lake Street",
  hours: "24 小时开放。也可从 400 N. Frances Street 驶入。",
  coordinates: [-89.398105, 43.07431],
  available: null,
};

export const formatMadisonTime = new Intl.DateTimeFormat("zh-CN", {
  timeZone: MADISON_TIME_ZONE,
  month: "numeric",
  day: "numeric",
  hour: "2-digit",
  minute: "2-digit",
  hourCycle: "h23",
});

const madisonHour = new Intl.DateTimeFormat("en-US", {
  timeZone: MADISON_TIME_ZONE,
  hour: "numeric",
  hourCycle: "h23",
});

export function hasLateEntryRestriction(garage: Garage) {
  return garage.lot === "46" && /after 9\s*p\.?m\.?/i.test(garage.hours);
}

export function needsEntryCheck(garage: Garage, now: number) {
  const hour = Number(madisonHour.format(now));
  return hasLateEntryRestriction(garage) && (hour >= 21 || hour < 7);
}

export function distanceMeters(a: Coordinates, b: Coordinates) {
  const radians = Math.PI / 180;
  const dLatitude = (b[1] - a[1]) * radians;
  const dLongitude = (b[0] - a[0]) * radians;
  const haversine = Math.sin(dLatitude / 2) ** 2 +
    Math.cos(a[1] * radians) * Math.cos(b[1] * radians) * Math.sin(dLongitude / 2) ** 2;
  return 12_742_000 * Math.asin(Math.sqrt(haversine));
}

export type ParkingRow = {
  garage: Garage;
  source: Source;
  stale: boolean;
};

export function isRecommended(row: ParkingRow, now: number) {
  return !row.stale && (row.garage.available ?? 0) > 0 && !needsEntryCheck(row.garage, now);
}

export function rankGarages(rows: ParkingRow[], destination: Coordinates | null, now: number) {
  return rows.map(row => ({
    ...row,
    recommended: isRecommended(row, now),
    distance: destination ? distanceMeters(row.garage.coordinates, destination) : null,
  })).sort((a, b) => {
    const priority = Number(b.recommended) - Number(a.recommended);
    if (priority) return priority;
    if (a.distance !== null && b.distance !== null) return a.distance - b.distance;
    if (a.recommended && b.recommended) return b.garage.available! - a.garage.available!;
    return a.garage.name.localeCompare(b.garage.name, "en");
  });
}

export function isStale(source: Source, feed: Feed, failed: boolean, now: number) {
  const timestamp = source === "city" ? feed.publishedAt ?? feed.checkedAt : feed.checkedAt;
  const age = now - Date.parse(timestamp);
  return failed || !Number.isFinite(age) || age >= 15 * 60_000;
}

export function navigationUrl(garage: Garage) {
  const [longitude, latitude] = garage.coordinates;
  const destination = garage.id === CITY_GARAGE.id ? "415 N Lake St, Madison, WI" : `${latitude},${longitude}`;
  const query = new URLSearchParams({ api: "1", destination, travelmode: "driving" });
  return `https://www.google.com/maps/dir/?${query}`;
}
