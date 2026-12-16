import { writeFile } from "node:fs/promises";
import { QUALITY_VERSION, safeFeed, withhold, type Source } from "../src/parking.ts";
import { readSnapshot, type Snapshot } from "../src/parking-client.ts";

// A one-off build cannot determine how long an untimestamped feed has been
// unchanged. Use the same checks as the site and keep old snapshots directory-only.
export function parkingBackup(latest: Snapshot | null, previous: Snapshot | null, now: number) {
  const failed: Source[] = [];
  function makeFeed(source: Source) {
    const fresh = latest?.[source];
    const trusted = latest?.qualityVersion === QUALITY_VERSION && fresh?.garages.length && !latest.failed?.includes(source);
    if (!trusted) failed.push(source);
    const feed = fresh?.garages.length ? fresh : previous?.[source];
    if (!feed) return null;
    const checked = trusted ? safeFeed(source, feed, now) : withhold(feed, feed.issue ?? { reason: "unverified" });
    const { accuracy, garages, ...rest } = checked;
    return { ...rest, garages: garages.map(({ outlook, ...garage }) => garage) };
  }
  return { qualityVersion: QUALITY_VERSION, campus: makeFeed("campus"), city: makeFeed("city"), failed };
}

if (import.meta.main) {
  const endpoint = process.env.PARKING_API_URL || "https://uw-madison-parking-data.uw-madison-parking-data.workers.dev/parking.json";
  const previousUrl = process.env.PREVIOUS_PARKING_URL;
  const latest = await readSnapshot(endpoint, AbortSignal.timeout(25_000)).catch(() => null);
  const backup = previousUrl && (!latest?.campus || !latest?.city)
    ? await readSnapshot(previousUrl, AbortSignal.timeout(10_000)).catch(() => null) : null;
  const result = parkingBackup(latest, backup, Date.now());
  for (const source of ["campus", "city"] as const) {
    const status = result.failed.includes(source) ? "unavailable" : result[source]?.issue?.reason ?? "updated";
    console.log(source + ": " + status);
  }
  await writeFile(new URL("../public/parking.json", import.meta.url), JSON.stringify(result) + "\n");
}
