import { FORECAST_MINUTES, MIN_SAMPLE_DAYS, QUALITY_VERSION, withhold, type Feed, type Garage, type Outlook, type ParkingResponse, type Source } from "./parking.ts";

export type UpstreamStatus = {
  status: number | null;
  failures: number;
  error?: string;
  retryAt?: string;
  lastFailure?: { at: string; status: number | null; error: string };
};

export type Snapshot = ParkingResponse & {
  failed?: Source[];
  qualityVersion?: number;
  upstream?: Partial<Record<Source, UpstreamStatus>>;
};

function count(value: unknown): value is number {
  return typeof value === "number" && Number.isSafeInteger(value) && value >= 0;
}

function timestamp(value: number) {
  return Number.isSafeInteger(value) && Number.isFinite(new Date(value).getTime());
}

function validOutlook(outlook?: Outlook): outlook is Outlook {
  return !!outlook && timestamp(outlook.asOf) && typeof outlook.weekend === "boolean" &&
    Array.isArray(outlook.history) && outlook.history.length <= 150 &&
    outlook.history.every(p => p && timestamp(p.at) && count(p.available)) &&
    Array.isArray(outlook.forecasts) && outlook.forecasts.length === FORECAST_MINUTES.length &&
    outlook.forecasts.every((f, i) => f && f.minutes === FORECAST_MINUTES[i] && timestamp(f.at) &&
      typeof f.restricted === "boolean" && count(f.sampleDays) && (f.available === null ||
        (!f.restricted && f.sampleDays >= MIN_SAMPLE_DAYS && count(f.available))));
}

// A bad trend should not hide current counts. A malformed campus response
// must not prevent the independent city feed from loading (or vice versa).
function normalizeFeed(feed: Feed | null, source: Source): Feed | null {
  if (!feed || !Array.isArray(feed.garages) || typeof feed.checkedAt !== "string" ||
      !Number.isFinite(Date.parse(feed.checkedAt))) return null;
  const garages = new Map<string, Garage>();
  for (const g of feed.garages) {
    if (!g || typeof g.id !== "string" || !g.id.startsWith(source + "-") ||
        typeof g.name !== "string" || !g.name.trim() || !Array.isArray(g.coordinates) ||
        !Number.isFinite(g.coordinates[0]) || Math.abs(g.coordinates[0]) > 180 ||
        !Number.isFinite(g.coordinates[1]) || Math.abs(g.coordinates[1]) > 90) continue;
    const { outlook, ...garage } = g;
    garages.set(g.id, {
      ...garage,
      lot: typeof g.lot === "string" ? g.lot : null,
      address: typeof g.address === "string" ? g.address : "",
      hours: typeof g.hours === "string" ? g.hours : "",
      available: count(g.available) ? g.available : null,
      ...(validOutlook(outlook) ? { outlook } : {}),
    });
  }
  if (feed.garages.length && !garages.size) return null;
  const normalized = { ...feed, publishedAt: typeof feed.publishedAt === "string" ? feed.publishedAt : null, garages: [...garages.values()] };
  if (feed.issue) {
    const reason = ["frozen", "confirming", "jump", "delayed", "missing"].includes(feed.issue.reason)
      ? feed.issue.reason : "unverified";
    const since = feed.issue.since;
    return withhold(normalized, { reason, ...(since && Number.isFinite(Date.parse(since)) ? { since } : {}) });
  }
  return normalized;
}

export async function readSnapshot(url: string, signal: AbortSignal) {
  const response = await fetch(url, { cache: "no-store", signal });
  if (!response.ok) throw new Error(`Parking data returned ${response.status}`);
  const data: Snapshot = await response.json();
  if (!data || typeof data !== "object" || !("campus" in data || "city" in data)) throw new Error("Invalid parking data");
  function checked(source: Source) {
    const feed = normalizeFeed(data[source], source);
    if (feed?.garages.length && data.qualityVersion !== QUALITY_VERSION) {
      return withhold(feed, { reason: "unverified" });
    }
    return feed;
  }
  const campus = checked("campus");
  const city = checked("city");
  if (!campus && !city) throw new Error("Both sources are unavailable");
  const failed = Array.isArray(data.failed) ? data.failed.filter(value => value === "campus" || value === "city") : [];
  return { campus, city, ...(data.qualityVersion === QUALITY_VERSION ? { qualityVersion: QUALITY_VERSION } : {}),
    ...(failed.length ? { failed } : {}) };
}

export async function readParking(liveUrl: string | undefined, signal: AbortSignal): Promise<Snapshot> {
  const staticUrl = `./parking.json?t=${Math.floor(Date.now() / 60_000)}`;
  if (liveUrl) {
    try {
      return await readSnapshot(liveUrl, AbortSignal.any([signal, AbortSignal.timeout(25_000)]));
    } catch (error) {
      if (signal.aborted) throw error;
    }
  }
  const backup = await readSnapshot(staticUrl, AbortSignal.any([signal, AbortSignal.timeout(8000)]));
  return liveUrl ? { ...backup, failed: ["campus", "city"] } : backup;
}

export function newestFeed(current: Feed | null, incoming: Feed | null | undefined) {
  if (!current) return incoming ?? null;
  if (!incoming || Date.parse(current.checkedAt) > Date.parse(incoming.checkedAt)) return current;
  return incoming;
}
