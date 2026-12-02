import { isStale, type Feed } from "../src/parking.ts";

export function checkFreshness(snapshot: Record<string, Feed | null>, now: number) {
  const problems: string[] = [];
  for (const source of ["campus", "city"] as const) {
    const feed = snapshot[source];
    if (!feed || !Array.isArray(feed.garages) || !feed.garages.length) {
      problems.push(`${source} has no garage data`);
    } else if (isStale(source, feed, false, now)) {
      problems.push(`${source} has an old or invalid timestamp (checked ${feed.checkedAt}, published ${feed.publishedAt ?? "unknown"})`);
    }
  }
  return problems;
}

if (import.meta.main) {
  const endpoint = process.env.PARKING_API_URL || "https://zhongxu1027.github.io/uw-madison-parking/parking.json";
  const response = await fetch(endpoint, { cache: "no-store", signal: AbortSignal.timeout(30_000) });
  if (!response.ok) throw new Error(`Parking endpoint returned HTTP ${response.status}`);
  const problems = checkFreshness(await response.json(), Date.now());
  if (problems.length) throw new Error(problems.join("\n"));
  console.log("Both sources have current parking data.");
}
