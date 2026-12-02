import { writeFile } from "node:fs/promises";
import { loadParking } from "./parking-feeds.ts";
import type { ParkingResponse, Source } from "../src/parking.ts";

const latest = await loadParking();
const sources: Source[] = ["campus", "city"];
const failed = sources.filter(source => !latest[source]);
const previousUrl = process.env.PREVIOUS_PARKING_URL;
if (failed.length && previousUrl) {
  try {
    const previous = await fetch(previousUrl, { signal: AbortSignal.timeout(10_000) });
    if (previous.ok) {
      const snapshot: ParkingResponse = await previous.json();
      for (const source of failed) {
        const feed = snapshot[source];
        if (feed && Array.isArray(feed.garages) && Number.isFinite(Date.parse(feed.checkedAt))) latest[source] = feed;
      }
    }
  } catch {
    console.warn("Previous snapshot unavailable.");
  }
}
for (const source of sources) console.log(`${source}: ${failed.includes(source) ? "update unavailable" : "updated"}`);
await writeFile(new URL("../public/parking.json", import.meta.url), JSON.stringify({ ...latest, failed }) + "\n");
