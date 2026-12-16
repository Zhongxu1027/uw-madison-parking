import type { FeedIssue, Source } from "../src/parking.ts";
import type { HistorySql } from "./outlook.ts";

const MINUTE = 60_000;
const CAMPUS_HOLD = 90 * MINUTE;
const MIN_COMMON = 5;
const CITY_JUMP = 200;
const MAX_GAP = 15 * MINUTE;
type Values = Record<string, number>;
export type Counts = Record<string, [at: number, available: number]>;
type Window = [from: number, to: number];

type State = {
  at: number;
  since: number;
  values: Values;
  frozen?: boolean;
  candidate?: number;
  issue?: FeedIssue;
  excluded: Window[];
};

function initial(): State {
  return { at: 0, since: 0, values: {}, excluded: [] };
}

function exclude(state: State, from: number, to: number, reason: FeedIssue["reason"]) {
  const last = state.excluded.at(-1);
  if (last && last[1] >= from) last[1] = Math.max(to, last[1]);
  else state.excluded.push([from, to]);
  state.issue = { reason, since: new Date(from).toISOString() };
}

function campus(state: State, at: number, values: Values) {
  const ids = Object.keys(values);
  const common = ids.filter(id => state.values[id] !== undefined);
  const changed = common.some(id => state.values[id] !== values[id]);
  const comparable = common.length >= MIN_COMMON;
  const gap = at - state.at > MAX_GAP;
  if (state.frozen) {
    // Only differences in measured counts count as recovery. Directory reordering,
    // omitted lots, transport retries and one transient change must not release a hold.
    const different = comparable && changed;
    const confirmed = different && !gap && state.candidate !== undefined &&
      Math.floor(at / MINUTE) > Math.floor(state.candidate / MINUTE);
    if (!confirmed) {
      state.candidate = different ? at : undefined;
      exclude(state, state.since, at, different ? "confirming" : "frozen");
      return;
    }
    state.frozen = false;
    state.candidate = undefined;
  }
  if (!state.at || changed || gap || !comparable) state.since = at;
  if (comparable && at - state.since >= CAMPUS_HOLD) {
    state.frozen = true;
    exclude(state, state.since, at, "frozen");
    return;
  }
  state.values = values;
}

function city(state: State, at: number, values: Values) {
  const value = values["city-5"], previous = state.values["city-5"];
  // The city lists 926 public stalls. A large jump in a single publication needs
  // a second release near the new level. A normal zero (a full garage) is valid.
  if (value > 926) {
    state.candidate = undefined;
    exclude(state, at, at, "unverified");
    return;
  }
  if (previous !== undefined && at - state.at <= MAX_GAP &&
      Math.abs(value - previous) >= CITY_JUMP &&
      (state.candidate === undefined || Math.abs(value - state.candidate) >= CITY_JUMP)) {
    state.candidate = value;
    exclude(state, at, at, "jump");
    return;
  }
  state.candidate = undefined;
  state.since = at;
  state.values = values;
}

function review(state: State, source: Source, at: number, readings: Counts) {
  // A city release is often served unchanged across several minute polls.
  if (at <= state.at) return;
  const values = Object.fromEntries(Object.entries(readings).map(([id, [, count]]) => [id, count]));
  state.issue = undefined;
  if (source === "campus") campus(state, at, values);
  else city(state, at, values);
  state.at = at;
}

export function initializeQuality(sql: HistorySql) {
  sql.exec("CREATE TABLE IF NOT EXISTS parking_quality (source TEXT PRIMARY KEY, state TEXT NOT NULL)");
  // One-time replay makes old incidents ineligible immediately, including a freeze
  // still in progress at rollout. The original parking_history rows stay untouched.
  for (const source of ["campus", "city"] as const) {
    if ([...sql.exec("SELECT 1 FROM parking_quality WHERE source = ?", source)].length) continue;
    const state = initial();
    for (const row of sql.exec("SELECT latest, readings FROM parking_history WHERE source = ? ORDER BY bucket", source)) {
      review(state, source, Number(row.latest), JSON.parse(String(row.readings)));
    }
    sql.exec("INSERT INTO parking_quality VALUES (?, ?)", source, JSON.stringify(state));
  }
}

export function checkQuality(sql: HistorySql, source: Source, at: number, readings: Counts, oldest: number) {
  const [record] = sql.exec("SELECT state FROM parking_quality WHERE source = ?", source);
  const state: State = JSON.parse(String(record.state));
  const conflict = at === state.at && !state.issue &&
    Object.entries(readings).some(([id, [, value]]) => state.values[id] !== value);
  if (at < state.at || conflict) {
    // Do not let a reissued timestamp with different data replace an earlier measurement.
    return { reject: true, issue: { reason: "unverified" } as FeedIssue, excluded: state.excluded, since: state.since };
  }
  if (at > state.at) {
    state.excluded = state.excluded.filter(([, end]) => end >= oldest);
    review(state, source, at, readings);
    sql.exec("UPDATE parking_quality SET state = ? WHERE source = ?", JSON.stringify(state), source);
  }
  return { reject: false, issue: state.issue, excluded: state.excluded, since: state.since };
}

export type Review = ReturnType<typeof checkQuality>;

export function excluded(review: Review, start: number, end = start) {
  return review.excluded.some(([from, to]) => from <= end && start <= to);
}
