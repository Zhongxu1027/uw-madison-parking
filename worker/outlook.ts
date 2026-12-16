import {
  FORECAST_MINUTES, isStale, MADISON_TIME_ZONE, MIN_SAMPLE_DAYS, needsEntryCheck, withhold,
  type Feed, type Forecast, type Garage, type Reading, type Source,
} from "../src/parking.ts";
import { checkQuality, excluded, initializeQuality, type Counts, type Review } from "./quality.ts";

// A small subset of DurableObjectStorage.sql, also used with node:sqlite in tests.
export type HistorySql = {
  exec(query: string, ...bindings: (number | string)[]): Iterable<Record<string, unknown>>;
};

const MINUTE = 60_000;
const DAY = 1440;
const STEP = 5;
const HISTORY_DAYS = 56;
const WINDOW = HISTORY_DAYS * DAY;
const clock = new Intl.DateTimeFormat("en-US", {
  timeZone: MADISON_TIME_ZONE, year: "numeric", month: "numeric", day: "numeric",
  hour: "numeric", minute: "numeric", hourCycle: "h23",
});

// Use local calendar minutes for comparing days, real elapsed time for horizons and retention.
function wallMinute(at: number) {
  const parts = Object.fromEntries(clock.formatToParts(at).map(part => [part.type, Number(part.value)]));
  return Date.UTC(parts.year, parts.month - 1, parts.day, parts.hour, parts.minute) / MINUTE;
}

function weekend(wall: number) {
  const day = (Math.floor(wall / DAY) + 4) % 7;
  return day === 0 || day === 6;
}

function bucket(minute: number) {
  return Math.floor(minute / STEP) * STEP;
}

export function initializeHistory(sql: HistorySql) {
  // One compact row per source and five minutes, independent of the number of garages.
  sql.exec(`CREATE TABLE IF NOT EXISTS parking_history (
    source TEXT NOT NULL, bucket INTEGER NOT NULL, slot INTEGER NOT NULL,
    offset INTEGER NOT NULL, latest INTEGER NOT NULL, readings TEXT NOT NULL,
    PRIMARY KEY (source, bucket)
  )`);
  sql.exec("CREATE INDEX IF NOT EXISTS history_time ON parking_history(source, slot, bucket)");
  initializeQuality(sql);
  sql.exec(`CREATE TABLE IF NOT EXISTS provisional_scores (
    source TEXT NOT NULL, observed INTEGER NOT NULL, minutes INTEGER NOT NULL,
    samples INTEGER NOT NULL, error INTEGER NOT NULL, baseline INTEGER NOT NULL,
    PRIMARY KEY (source, observed, minutes)
  )`);
  sql.exec(`CREATE TABLE IF NOT EXISTS pending_forecasts (
    source TEXT NOT NULL, due INTEGER NOT NULL, minutes INTEGER NOT NULL, estimates TEXT NOT NULL,
    PRIMARY KEY (source, due, minutes)
  )`);
  sql.exec(`CREATE TABLE IF NOT EXISTS forecast_errors (
    source TEXT NOT NULL, day INTEGER NOT NULL, minutes INTEGER NOT NULL,
    samples INTEGER NOT NULL, error INTEGER NOT NULL, baseline INTEGER NOT NULL,
    PRIMARY KEY (source, day, minutes)
  )`);
}

type Sample = Reading & { wall: number };
type Anchor = { at: number; wall: number };

function anchor(at: number): Anchor {
  return { at, wall: wallMinute(at) };
}

function nearestByDay(samples: Sample[], reference: Anchor) {
  const matches = new Map<number, Sample>();
  for (const sample of samples) {
    const days = Math.round((reference.wall - sample.wall) / DAY);
    if (days < 1 || days > HISTORY_DAYS) continue;
    const desired = reference.wall - days * DAY;
    const distance = Math.abs(sample.wall - desired);
    if (distance > STEP || Math.floor(sample.wall / DAY) !== Math.floor(desired / DAY) ||
        weekend(desired) !== weekend(reference.wall)) continue;
    const existing = matches.get(days);
    if (!existing || distance < Math.abs(existing.wall - desired) ||
        (distance === Math.abs(existing.wall - desired) && sample.at < existing.at)) {
      matches.set(days, sample);
    }
  }
  return matches;
}

function estimate(garage: Garage, start: Anchor, bases: Map<number, Sample>, samples: Sample[],
  target: Anchor, minutes: Forecast["minutes"]): Forecast {
  const restricted = needsEntryCheck(garage, target.at);
  const changes: number[] = [];
  if (!restricted) {
    for (const [days, end] of nearestByDay(samples, target)) {
      const base = bases.get(days);
      // Skip pairs that jump over a missing or repeated local hour on a DST transition.
      if (!base || Math.abs((end.at - base.at) - (target.at - start.at)) > (2 * STEP + 1) * MINUTE) continue;
      changes.push(end.available - base.available);
    }
  }
  let available = null;
  if (changes.length >= MIN_SAMPLE_DAYS && garage.available !== null) {
    changes.sort((a, b) => a - b);
    const mid = Math.floor(changes.length / 2);
    const delta = changes.length % 2 ? changes[mid] : (changes[mid - 1] + changes[mid]) / 2;
    available = Math.max(0, Math.round(garage.available + delta));
  }
  return { minutes, at: target.at, available, sampleDays: changes.length, restricted };
}

// Freeze the first forecast in each five-minute interval. Score it only once,
// when an independent official observation lands in its target interval.
function measureAccuracy(sql: HistorySql, source: Source, now: number, current: number, garages: Garage[], review: Review) {
  const issue = bucket(now / MINUTE);
  const today = Math.floor(issue / DAY);
  function addScore(observed: number, minutes: number, samples: number, error: number, baseline: number) {
    sql.exec(`INSERT INTO forecast_errors VALUES (?, ?, ?, ?, ?, ?)
      ON CONFLICT(source, day, minutes) DO UPDATE SET samples = samples + excluded.samples,
        error = error + excluded.error, baseline = baseline + excluded.baseline`,
      source, Math.floor(observed / (DAY * MINUTE)), minutes, samples, error, baseline);
  }

  // A frozen run is only recognizable later. Commit scores from a multi-lot
  // campus feed after its counts change, and discard scores touching a hold.
  if (source === "campus") {
    for (const row of sql.exec("SELECT * FROM provisional_scores WHERE source = ? AND observed < ?", source, review.since)) {
      const observed = Number(row.observed), minutes = Number(row.minutes);
      if (!excluded(review, observed - (minutes + STEP) * MINUTE, observed)) {
        addScore(observed, minutes, Number(row.samples), Number(row.error), Number(row.baseline));
      }
    }
    sql.exec("DELETE FROM provisional_scores WHERE source = ? AND observed < ?", source, review.since);
  }
  const due = [...sql.exec("SELECT minutes, estimates FROM pending_forecasts WHERE source = ? AND due = ?",
    source, current)];
  for (const row of due) {
    const minutes = Number(row.minutes);
    if (excluded(review, (current - minutes) * MINUTE, now)) continue;
    const estimates: Record<string, [number, number]> = JSON.parse(String(row.estimates));
    let samples = 0, error = 0, baseline = 0;
    for (const { id, available } of garages) {
      if (!estimates[id] || available === null) continue;
      const [original, predicted] = estimates[id];
      samples++;
      error += Math.abs(predicted - available);
      baseline += Math.abs(original - available);
    }
    if (!samples) continue;
    if (source === "campus" && garages.length >= 5) {
      sql.exec("INSERT OR IGNORE INTO provisional_scores VALUES (?, ?, ?, ?, ?, ?)",
        source, now, minutes, samples, error, baseline);
    } else addScore(now, minutes, samples, error, baseline);
  }
  sql.exec("DELETE FROM pending_forecasts WHERE source = ? AND due <= ?", source, current);
  sql.exec("DELETE FROM forecast_errors WHERE source = ? AND day <= ?", source, today - HISTORY_DAYS);
  for (const minutes of FORECAST_MINUTES) {
    const estimates: Record<string, [number, number]> = {};
    for (const garage of garages) {
      const prediction = garage.outlook?.forecasts.find(f => f.minutes === minutes)?.available;
      if (prediction != null && garage.available !== null) estimates[garage.id] = [garage.available, prediction];
    }
    if (Object.keys(estimates).length) sql.exec(
      "INSERT OR IGNORE INTO pending_forecasts VALUES (?, ?, ?, ?)",
      source, issue + minutes, minutes, JSON.stringify(estimates));
  }
  return [...sql.exec(`SELECT minutes, SUM(samples) AS samples,
    ROUND(1.0 * SUM(error) / SUM(samples), 2) AS mae, ROUND(1.0 * SUM(baseline) / SUM(samples), 2) AS baselineMae
    FROM forecast_errors WHERE source = ? GROUP BY minutes ORDER BY minutes`, source)]
    .map(row => ({ minutes: Number(row.minutes), samples: Number(row.samples),
      mae: Number(row.mae), baselineMae: Number(row.baselineMae) }));
}

function samplesByGarage(rows: Iterable<Record<string, unknown>>, earliest: number, latest: number, review: Review) {
  const groups = new Map<string, Sample[]>();
  for (const row of rows) {
    const counts: Counts = JSON.parse(String(row.readings));
    for (const [id, [at, available]] of Object.entries(counts)) {
      if (at < earliest || at > latest || excluded(review, at)) continue;
      const samples = groups.get(id) ?? [];
      samples.push({ at, available, wall: Math.floor(at / MINUTE) + Number(row.offset) });
      groups.set(id, samples);
    }
  }
  return groups;
}

export function recordAndForecast(sql: HistorySql, source: Source, feed: Feed | null, now: number): Feed | null {
  const oldest = now - WINDOW * MINUTE;
  sql.exec("DELETE FROM parking_history WHERE source = ? AND bucket < ?", source, bucket(oldest / MINUTE));
  if (!feed || isStale(source, feed, false, now)) return feed;
  const at = Date.parse((source === "city" ? feed.publishedAt : feed.checkedAt) ?? "");
  if (!Number.isFinite(at) || at > now || Date.parse(feed.checkedAt) > now || at > Date.parse(feed.checkedAt)) {
    return withhold(feed, { reason: "unverified" });
  }

  const readings: Counts = {};
  for (const { id, available } of feed.garages) {
    if (available !== null && Number.isSafeInteger(available) && available >= 0) readings[id] = [at, available];
  }
  if (!Object.keys(readings).length) return feed;

  const review = checkQuality(sql, source, at, readings, oldest);
  if (review.reject && review.issue) return withhold(feed, review.issue);
  const start = anchor(at);
  const current = bucket(at / MINUTE);
  // A missing count cannot erase a good reading from earlier in the bucket.
  // Re-polling a city publication does not move its observation time.
  sql.exec(`INSERT INTO parking_history(source, bucket, slot, offset, latest, readings)
    VALUES (?, ?, ?, ?, ?, ?)
    ON CONFLICT(source, bucket) DO UPDATE SET latest = excluded.latest,
      readings = json_patch(parking_history.readings, excluded.readings)
    WHERE excluded.latest > parking_history.latest`,
    source, current, bucket(start.wall) % DAY, start.wall - Math.floor(at / MINUTE), at, JSON.stringify(readings));

  if (review.issue) return withhold(feed, review.issue);

  const targets = FORECAST_MINUTES.map(minutes => ({ ...anchor(now + minutes * MINUTE), minutes }));
  const slots = [start, ...targets].flatMap(({ wall }) =>
    [-STEP, 0, STEP].map(shift => (bucket(wall) + DAY + shift) % DAY));
  const recentStart = now - 120 * MINUTE;
  const since = bucket(recentStart / MINUTE);
  const recent = samplesByGarage(sql.exec(
    "SELECT readings, offset FROM parking_history WHERE source = ? AND bucket >= ? ORDER BY bucket",
    source, since), recentStart, at, review);
  // The time-of-day index bounds historical work to at most 12 slots per date.
  const past = samplesByGarage(sql.exec(
    `SELECT readings, offset FROM parking_history WHERE source = ? AND slot IN (${slots.map(() => "?").join(",")})
     AND bucket < ?`, source, ...slots, since), oldest, at, review);

  const garages = feed.garages.map(garage => {
    if (!readings[garage.id]) return garage;
    const samples = past.get(garage.id) ?? [];
    const bases = nearestByDay(samples, start);
    const history = (recent.get(garage.id) ?? []).map(({ at, available }) => ({ at, available }));
    const forecasts = targets.map(target => estimate(garage, start, bases, samples, target, target.minutes));
    return { ...garage, outlook: { asOf: now, weekend: weekend(start.wall), history, forecasts } };
  });
  return { ...feed, garages, accuracy: measureAccuracy(sql, source, now, current, garages, review) };
}
