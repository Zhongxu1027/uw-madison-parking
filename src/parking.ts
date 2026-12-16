export const MADISON_TIME_ZONE = "America/Chicago";

export const CAMPUS_MAP_URL = "https://www.map.wisc.edu/";
export const CAMPUS_HOURS_URL = "https://transportation.wisc.edu/parking-lots/locations-and-hours/";
export const CITY_GARAGE_URL = "https://www.cityofmadison.com/parking/garages-lots/state-street-campus-garage";
export const CITY_AVAILABILITY_URL = "https://www.cityofmadison.com/parking/garages-lots/current-hourly-parking-availability";

export type Coordinates = readonly [longitude: number, latitude: number];

export const FORECAST_MINUTES = [15, 30, 60] as const;
export const MIN_SAMPLE_DAYS = 3;

// Times in an outlook are Unix milliseconds, including across a clock change.
export type Reading = { at: number; available: number };
export type Forecast = {
  minutes: typeof FORECAST_MINUTES[number];
  at: number;
  available: number | null;
  sampleDays: number;
  restricted: boolean;
};
export type Outlook = {
  asOf: number;
  weekend: boolean;
  history: Reading[];
  forecasts: Forecast[];
};

export type Garage = {
  id: string;
  lot: string | null;
  name: string;
  address: string;
  hours: string;
  coordinates: Coordinates;
  available: number | null;
  outlook?: Outlook;
};

export const QUALITY_VERSION = 1;

export type FeedIssue = {
  reason: "frozen" | "confirming" | "jump" | "missing" | "unverified" | "delayed";
  since?: string;
};

export type Feed = {
  issue?: FeedIssue;
  checkedAt: string;
  publishedAt: string | null;
  garages: Garage[];
  accuracy?: { minutes: number; samples: number; mae: number; baselineMae: number }[];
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

const madisonHour = new Intl.DateTimeFormat("en-US", {
  timeZone: MADISON_TIME_ZONE,
  hour: "numeric",
  hourCycle: "h23",
});

export function hasLateEntryRestriction(garage: Garage) {
  return garage.lot === "46" && /after 9\s*p\.?m\.?/i.test(garage.hours);
}

export function picnicPointClosed(hour: number) {
  return hour < 4 || hour >= 22;
}

export function needsEntryCheck(garage: Garage, now: number) {
  const hour = Number(madisonHour.format(now));
  if (garage.lot === "130") return picnicPointClosed(hour);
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
  issue?: FeedIssue;
  source: Source;
  stale: boolean;
};

export type AvailabilityStatus = "restricted" | "unknown" | "old" | "full" | "limited" | "available";

export function availabilityStatus({ garage, stale }: ParkingRow, now: number): AvailabilityStatus {
  if (needsEntryCheck(garage, now)) return "restricted";
  if (garage.available === null) return "unknown";
  if (stale) return "old";
  if (garage.available === 0) return "full";
  return garage.available < 20 ? "limited" : "available";
}

export function hasSpaces(status: AvailabilityStatus) {
  return status === "available" || status === "limited";
}

export function isRecommended(row: ParkingRow, now: number) {
  return hasSpaces(availabilityStatus(row, now));
}

export function rankGarages(rows: ParkingRow[], destination: Coordinates | null, now: number) {
  const ranked = rows.map(row => {
    const status = availabilityStatus(row, now);
    return { ...row, status, recommended: hasSpaces(status), count: row.garage.available,
      distance: destination ? distanceMeters(row.garage.coordinates, destination) : null };
  });
  return recommendedOrder(ranked);
}

type Ranked = ParkingRow & {
  status: AvailabilityStatus; count: number | null; recommended: boolean; distance: number | null;
};

export function recommendedOrder<T extends Ranked>(ranked: T[]) {
  const nearestOpen = Math.min(...ranked.filter(row => row.recommended).map(row => row.distance ?? Infinity));
  function group(row: T) {
    if (row.distance === null) return row.recommended ? 0 : 1;
    if (row.status === "restricted" || row.status === "full") return 3;
    if (row.recommended) return 1;
    return row.distance < nearestOpen ? 0 : 2;
  }
  return ranked.sort((a, b) => {
    const priority = group(a) - group(b);
    if (priority) return priority;
    if (a.distance !== null && b.distance !== null) return a.distance - b.distance;
    if (a.recommended && b.recommended) return b.count! - a.count!;
    return a.garage.name.localeCompare(b.garage.name, "en");
  });
}

export function isStale(source: Source, feed: Feed, failed: boolean, now: number) {
  const checked = Date.parse(feed.checkedAt);
  const timestamps = [checked];
  if (source === "city") timestamps.push(Date.parse(feed.publishedAt ?? ""));
  return failed || !!feed.issue || timestamps.some(at => !Number.isFinite(at) || now - at >= 15 * 60_000 || at - now > 2 * 60_000);
}

// Never publish a held value through a legacy client, forecast, or static fallback.
export function withhold(feed: Feed, issue: FeedIssue): Feed {
  return {
    checkedAt: feed.checkedAt, publishedAt: feed.publishedAt, issue,
    garages: feed.garages.map(({ outlook, ...garage }) => ({ ...garage, available: null })),
  };
}

export function safeFeed(source: Source, feed: Feed, now: number): Feed {
  if (feed.issue) return withhold(feed, feed.issue);
  if (source === "city" && !Number.isFinite(Date.parse(feed.publishedAt ?? ""))) {
    return withhold(feed, { reason: "unverified" });
  }
  if (isStale(source, feed, false, now)) return withhold(feed, { reason: "delayed" });
  if (!feed.garages.some(g => g.available !== null)) return withhold(feed, { reason: "missing" });
  return feed;
}

export function navigationUrl(garage: Garage) {
  const [longitude, latitude] = garage.coordinates;
  const destination = garage.id === CITY_GARAGE.id ? "415 N Lake St, Madison, WI" : `${latitude},${longitude}`;
  const query = new URLSearchParams({ api: "1", destination, travelmode: "driving" });
  return `https://www.google.com/maps/dir/?${query}`;
}

export function returnDirections(garage: Garage) {
  const [lon, lat] = garage.coordinates;
  const params = new URLSearchParams({ api: "1", destination: lat + "," + lon, travelmode: "walking" });
  return "https://www.google.com/maps/dir/?" + params;
}
