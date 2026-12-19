import { FORECAST_MINUTES, isStale, MIN_SAMPLE_DAYS, QUALITY_VERSION } from "../src/parking.ts";
import type { Snapshot } from "../src/parking-client.ts";

export function checkFreshness(snapshot: Snapshot, now: number, checkHistory = false) {
  const problems: string[] = [];
  for (const source of ["campus", "city"] as const) {
    const feed = snapshot[source];
    const poll = snapshot.upstream?.[source];
    if (snapshot.failed?.includes(source) && poll?.failures) {
      const status = poll.status === null ? "no HTTP response" : "HTTP " + poll.status;
      problems.push(source + " collection failed (" + status + ", " + poll.error +
        ", consecutive failures " + poll.failures + ", retry after " + poll.retryAt + ")");
    } else if (!feed || !Array.isArray(feed.garages) || !feed.garages.length) {
      problems.push(`${source} has no garage data`);
    } else if (snapshot.failed?.includes(source)) {
      problems.push(source + " collection failed (previous check " + feed.checkedAt + ")");
    } else if (feed.issue) {
      problems.push(source + " counts withheld: " + feed.issue.reason +
        (feed.issue.since ? " since " + feed.issue.since : "") + " (checked " + feed.checkedAt + ", published " + (feed.publishedAt ?? "unknown") + ")");
    } else if (isStale(source, feed, false, now)) {
      problems.push(`${source} has an old or invalid timestamp (checked ${feed.checkedAt}, published ${feed.publishedAt ?? "unknown"})`);
    } else if (!feed.garages.some(g => Number.isSafeInteger(g.available) && g.available! >= 0)) {
      problems.push(source + " has no numeric vacancy readings");
    } else if (checkHistory) {
      const observedAt = source === "city" ? feed.publishedAt : feed.checkedAt;
      if (!observedAt) continue;
      for (const garage of feed.garages) {
        if (garage.available === null) continue;
        const outlook = garage.outlook;
        if (outlook?.history?.at(-1)?.at !== Date.parse(observedAt)) {
          problems.push(`${garage.id} is missing the latest observation in its history`);
        } else if (FORECAST_MINUTES.some(minutes => {
          const f = outlook.forecasts?.find(item => item.minutes === minutes);
          return !f || (f.restricted || f.sampleDays < MIN_SAMPLE_DAYS
            ? f.available !== null : f.available === null || !Number.isInteger(f.available) || f.available < 0);
        })) {
          problems.push(`${garage.id} has missing or inconsistent forecasts`);
        }
      }
    }
  }
  return problems;
}

if (import.meta.main) {
  const endpoint = process.env.PARKING_API_URL || "https://zhongxu1027.github.io/uw-madison-parking/parking.json";
  const response = await fetch(endpoint, { cache: "no-store", signal: AbortSignal.timeout(30_000) });
  if (!response.ok) throw new Error(`Parking endpoint returned HTTP ${response.status}`);
  const data: Snapshot = await response.json();
  for (const source of ["campus", "city"] as const) {
    const poll = data.upstream?.[source];
    if (poll) console.log(source, "last upstream response", JSON.stringify(poll));
  }
  const problems = checkFreshness(data, Date.now(), Boolean(process.env.PARKING_API_URL));
  if (data.qualityVersion !== QUALITY_VERSION) problems.push("Missing current parking quality checks");
  if (problems.length) throw new Error(problems.join("\n"));
  for (const source of ["campus", "city"] as const) {
    for (const row of data[source]?.accuracy ?? []) {
      console.log(`${source} +${row.minutes}m · ${row.samples} samples · MAE ${row.mae} spaces · unchanged ${row.baselineMae}`);
    }
  }
  console.log("Both sources have current parking data.");
}
