import type { Feed, ParkingResponse, Source } from "./parking.ts";

export type Snapshot = ParkingResponse & { failed?: Source[] };

async function readSnapshot(url: string, signal: AbortSignal) {
  const response = await fetch(url, { cache: "no-store", signal });
  if (!response.ok) throw new Error(`Parking data returned ${response.status}`);
  const data: Snapshot = await response.json();
  if (!data || !("campus" in data) || !("city" in data)) throw new Error("Invalid parking data");
  return data;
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
