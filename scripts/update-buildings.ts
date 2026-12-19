import { readFile, writeFile } from "node:fs/promises";
import { retryAfter } from "./retry-after.ts";
import type { Building } from "../src/buildings.ts";

const url = "https://www.map.wisc.edu/api/v1/buildings";
type MapObject = {
  object_type: string; building_number: string; name: string; street_address: string | null;
  lnglat: [number, number]; departments: { name: string }[];
};

function directory(rows: MapObject[]) {
  const buildings: Building[] = rows.filter(row => ["building", "building_partial"].includes(row.object_type))
    .map(row => {
      if (!row.building_number || !row.name || !Array.isArray(row.lnglat) || row.lnglat.length !== 2 ||
        !row.lnglat.every(Number.isFinite) || Math.abs(row.lnglat[0]) > 180 || Math.abs(row.lnglat[1]) > 90) {
        throw new Error("The UW directory includes a building without a valid identifier, name or location");
      }
      return { id: row.building_number, name: row.name, address: row.street_address ?? "",
        point: row.lnglat, departments: (row.departments ?? []).map(dept => dept.name).filter(Boolean) };
    }).sort((a, b) => a.name.localeCompare(b.name, "en"));
  if (buildings.length < 150 || new Set(buildings.map(row => row.id)).size !== buildings.length) {
    throw new Error("Incomplete UW building directory");
  }
  return buildings;
}

type DirectoryCache = { day?: string; etag?: string; buildings?: Building[]; retryAt?: number };

export async function refreshDirectory(previous: DirectoryCache, day: string, fetcher: typeof fetch = fetch, now = Date.now()) {
  if (previous.day === day) return previous;
  // GitHub cache entries are immutable. Mark a skipped day too, so later
  // builds cannot repeat the request after a mid-day Retry-After expires.
  const next: DirectoryCache = { ...previous, day };
  if ((previous.retryAt ?? 0) > now) return next;
  const headers = new Headers({ accept: "application/json" });
  if (previous.etag && previous.buildings) headers.set("If-None-Match", previous.etag);
  try {
    const response = await fetcher(url, { headers, signal: AbortSignal.timeout(30_000) });
    if (response.status === 304 && headers.has("If-None-Match")) {
      console.log("UW building directory unchanged (HTTP 304).");
      return next;
    }
    if (!response.ok) {
      next.retryAt = retryAfter(response.headers.get("retry-after"), now);
      throw new Error("UW campus map returned HTTP " + response.status);
    }
    const buildings = directory(await response.json());
    console.log("Loaded " + buildings.length + " buildings from UW–Madison.");
    return { day, buildings, etag: response.headers.get("etag") ?? undefined };
  } catch (error) {
    // Cache even a failed attempt so the next Pages build does not retry it.
    if (!day) throw error;
    console.warn("::warning::Keeping the previous UW directory.", error);
    return next;
  }
}

if (import.meta.main) {
  const day = process.env.UW_DIRECTORY_DAY ?? "";
  const cacheFile = new URL("../.uw-directory-cache.json", import.meta.url);
  let previous: DirectoryCache = {};
  if (day) {
    try {
      previous = JSON.parse(await readFile(cacheFile, "utf8"));
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code !== "ENOENT") throw error;
    }
  }
  const cache = await refreshDirectory(previous, day);
  if (cache === previous) console.log("Using cached UW directory without contacting UW.");
  if (day && cache !== previous) await writeFile(cacheFile, JSON.stringify(cache));
  if (cache.buildings) {
    await writeFile(new URL("../src/data/buildings.json", import.meta.url), JSON.stringify(cache.buildings, null, 2) + "\n");
  }
}
