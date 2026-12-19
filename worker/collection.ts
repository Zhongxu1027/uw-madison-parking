import { pollFeed, type CampusCache } from "../scripts/parking-feeds.ts";
import { retryAfter } from "../scripts/retry-after.ts";
import { QUALITY_VERSION, safeFeed, withhold, type Feed, type Source } from "../src/parking.ts";
import type { Snapshot } from "../src/parking-client.ts";

const MINUTE = 60_000;

function retryTime(status: number | null, failures: number, header: string | null, now: number) {
  const base = status === 403 ? 60 : status === 429 ? 15 : 2;
  const limit = status === 403 ? 360 : status === 429 ? 60 : 30;
  const minutes = Math.min(limit, base * 2 ** (failures - 1));
  return new Date(Math.max(now + minutes * MINUTE, retryAfter(header, now))).toISOString();
}

// The snapshot and the private UW validator are saved together. The validator
// holds unfiltered counts, so it must never be part of the public snapshot.
export async function collectParking(previous: Snapshot | undefined, cache: CampusCache | null,
    record: (source: Source, feed: Feed, now: number) => Feed | null,
    fetcher: typeof fetch = fetch, clock = Date.now) {
  const start = clock();
  async function poll(source: Source) {
    const prior = previous?.upstream?.[source];
    if (prior?.retryAt && Date.parse(prior.retryAt) > start) return null;
    return pollFeed(source, cache, fetcher, clock);
  }
  const [campus, city] = await Promise.all([poll("campus"), poll("city")]);
  const now = clock();
  const failed: Source[] = [];
  const upstream: NonNullable<Snapshot["upstream"]> = {};

  function review(source: Source, result: typeof campus) {
    const prior = previous?.upstream?.[source];
    const last = previous?.[source] ?? null;
    if (!result) {
      // Preserve the last hold or error without inventing an observation.
      if (prior) upstream[source] = prior;
      if (prior?.failures) failed.push(source);
      return last;
    }
    const { status } = result;
    if (!result.feed) {
      const failures = (prior?.failures ?? 0) + 1;
      const retryAt = retryTime(status, failures, result.retryAfter, now);
      const lastFailure = { at: new Date(now).toISOString(), status, error: result.error };
      upstream[source] = { status, failures, error: result.error, retryAt, lastFailure };
      console.warn("Parking upstream failure", source, upstream[source]);
      failed.push(source);
      return last ? withhold(last, last.issue ?? { reason: "unverified" }) : null;
    }
    const feed = result.feed;
    let checked: Feed;
    try {
      checked = safeFeed(source, record(source, feed, now) ?? withhold(feed, { reason: "unverified" }), now);
    } catch (error) {
      console.error("Parking history update failed", source, error);
      checked = withhold(feed, { reason: "unverified" });
    }
    // A persistent content outage also deserves fewer requests. Probe again
    // next minute for a tentative recovery or a one-off city jump.
    const reason = checked.issue?.reason;
    const pause = reason && reason !== "confirming" && reason !== "jump";
    const lastFailure = prior?.lastFailure;
    // Keep brief failures visible to the hourly check after the feed recovers.
    upstream[source] = { status, failures: 0,
      ...(lastFailure && now - Date.parse(lastFailure.at) < 1440 * MINUTE && { lastFailure }),
      ...(pause && { retryAt: new Date(now + 5 * MINUTE).toISOString() }) };
    return checked;
  }

  const snapshot = {
    campus: review("campus", campus), city: review("city", city), qualityVersion: QUALITY_VERSION,
    failed, upstream, minute: Math.floor(start / MINUTE), attemptedAt: new Date(now).toISOString(),
  };
  return { snapshot, cache: campus?.feed ? campus.cache : cache };
}
