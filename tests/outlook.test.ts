import assert from "node:assert/strict";
import { DatabaseSync } from "node:sqlite";
import test from "node:test";
import { CITY_GARAGE, type Feed, type Garage } from "../src/parking.ts";
import { initializeHistory, recordAndForecast, type HistorySql } from "../worker/outlook.ts";

const minute = 60_000;
const day = 1440 * minute;
const friday = Date.parse("2026-12-11T09:00:00-06:00");
const lot: Garage = { ...CITY_GARAGE, id: "campus-17", lot: "17", hours: "" };

function setup(db = new DatabaseSync(":memory:")) {
  const sql: HistorySql = { exec: (query, ...args) => db.prepare(query).all(...args) };
  initializeHistory(sql);
  function campus(at: number, available: number | null, garage = lot, extra: Garage[] = []) {
    const feed = { checkedAt: new Date(at).toISOString(), publishedAt: null, garages: [{ ...garage, available }, ...extra] };
    return recordAndForecast(sql, "campus", feed, at)!;
  }
  function city(checked: number, published: number | null, available: number | null) {
    const feed: Feed = { checkedAt: new Date(checked).toISOString(),
      publishedAt: published === null ? null : new Date(published).toISOString(), garages: [{ ...CITY_GARAGE, available }] };
    return recordAndForecast(sql, "city", feed, checked)!;
  }
  return { sql, db, campus, city };
}

test("five-minute buckets survive restart, retain zeros and skip null, failed and stale observations", () => {
  const { db, sql, campus } = setup();
  const other = { ...lot, id: "campus-75", available: 8 };
  campus(friday, 25, lot, [other]);
  campus(friday + minute, 0, lot, [{ ...other, available: null }]);
  campus(friday + 2 * minute, null);
  recordAndForecast(sql, "campus", null, friday + 5 * minute);
  const stale = { checkedAt: new Date(friday).toISOString(), publishedAt: null, garages: [{ ...lot, available: 4 }] };
  assert.equal(recordAndForecast(sql, "campus", stale, friday + 15 * minute), stale);
  const resumed = setup(db).campus(friday + 20 * minute, 10, lot, [other]);
  assert.deepEqual(resumed.garages[0].outlook!.history, [
    { at: friday + minute, available: 0 }, { at: friday + 20 * minute, available: 10 },
  ]);
  assert.deepEqual(resumed.garages[1].outlook!.history.map(p => p.available), [8, 8]);
  assert.equal([...sql.exec("SELECT * FROM parking_history")].length, 2);
  campus(friday + 57 * day, 3);
  assert.equal([...sql.exec("SELECT * FROM parking_history")].length, 1);
  db.close();
});

test("city polling preserves publication time, including a delayed reading, without creating duplicates", () => {
  const { sql, city } = setup();
  city(friday, friday, 4);
  const fresh = city(friday + 10 * minute, friday, 4).garages[0].outlook!;
  assert.deepEqual(fresh.history, [{ at: friday, available: 4 }]);
  assert.equal(fresh.forecasts[0].at, friday + 25 * minute);
  assert.equal(city(friday + 15 * minute, friday, 4).garages[0].outlook, undefined);
  assert.equal(city(friday, friday + minute, 4).garages[0].outlook, undefined);
  assert.equal(city(friday, null, 4).garages[0].outlook, undefined);
  assert.equal([...sql.exec("SELECT * FROM parking_history")].length, 1);
});

test("three distinct matched days are required independently for every garage and horizon", () => {
  const { campus } = setup();
  const other = { ...lot, id: "campus-75", available: 88 };
  for (const d of [6, 5, 3, 2, 1]) {
    const base = friday - d * day;
    campus(base, 100, lot, [other]);
    campus(base + 5 * minute, 50);
    campus(base + 15 * minute, d > 3 ? 2 : 100 - d * 5);
    campus(base + 20 * minute, 10);
    if (d !== 2) campus(base + 30 * minute, 70);
    campus(base + 60 * minute, 0);
  }
  const [first, second] = campus(friday, 42, lot, [other]).garages;
  assert.deepEqual(first.outlook!.forecasts.map(f => [f.minutes, f.sampleDays, f.available]),
    [[15, 3, 32], [30, 2, null], [60, 3, 0]]);
  assert.ok(second.outlook!.forecasts.every(f => !f.sampleDays && f.available === null));
  assert.deepEqual(first.outlook!.history, [{ at: friday, available: 42 }]);
});

test("matches within five minutes, rounds even medians, and limits the chart to the last two hours", () => {
  const { campus } = setup();
  for (const d of [4, 3, 2, 1]) {
    const base = friday - d * day;
    campus(base - 5 * minute, 40);
    campus(base + 20 * minute, 40 + d);
    campus(base + 36 * minute, 50);
  }
  campus(friday - 125 * minute, 5);
  campus(friday - 120 * minute, 8);
  const outlook = campus(friday, 20).garages[0].outlook!;
  assert.deepEqual(outlook.history.map(p => p.available), [8, 20]);
  assert.deepEqual(outlook.forecasts.map(p => p.available), [23, null, null]);
});

test("weekend predictions across midnight use the correct local dates and target entry rules", () => {
  const { campus } = setup();
  const saturday = Date.parse("2026-12-12T23:50:00-06:00");
  for (const d of [21, 14, 7, 1]) {
    const base = saturday - d * day;
    campus(base, 100);
    campus(base + 15 * minute, 106);
  }
  const outlook = campus(saturday, 20).garages[0].outlook!;
  assert.ok(outlook.weekend);
  assert.deepEqual(outlook.forecasts.map(f => f.sampleDays), [3, 0, 0]);
  assert.equal(outlook.forecasts[0].available, 26);
  const restricted = campus(friday + 7 * day + 11 * 60 * minute + 40 * minute, 20,
    { ...lot, lot: "46", hours: "No visitor parking access allowed after 9 p.m." });
  assert.deepEqual(restricted.garages[0].outlook!.forecasts.map(f => f.restricted), [false, true, true]);
});

test("Chicago weekday comparisons survive DST and repeated fall-back hours count at most once", () => {
  const { campus } = setup();
  for (const date of ["2026-10-28", "2026-10-29", "2026-10-30"]) {
    const base = Date.parse(date + "T09:00:00-05:00");
    campus(base, 50);
    campus(base + 30 * minute, 38);
  }
  for (const zone of ["-05:00", "-06:00"]) {
    const base = Date.parse("2026-11-01T01:10:00" + zone);
    campus(base, 50);
    campus(base + 15 * minute, 38);
  }
  const monday = Date.parse("2026-11-02T09:00:00-06:00");
  assert.equal(campus(monday, 15).garages[0].outlook!.forecasts[1].available, 3);
  const sunday = Date.parse("2026-11-08T01:10:00-06:00");
  assert.equal(campus(sunday, 70).garages[0].outlook!.forecasts[0].sampleDays, 1);
});

test("walk-forward scoring freezes forecasts before actuals arrive, comparing each horizon with persistence", () => {
  const { campus } = setup();
  for (const d of [3, 2, 1]) {
    const base = friday - d * day;
    campus(base, 100);
    for (const h of [15, 30, 60]) campus(base + h * minute, 100 - h);
  }
  assert.deepEqual(campus(friday, 80).accuracy, []);
  campus(friday + minute, 77);
  campus(friday + 15 * minute, 66);
  campus(friday + 16 * minute, 63);
  campus(friday + 30 * minute, 48);
  const last = campus(friday + 60 * minute, 20);
  assert.deepEqual(last.accuracy, [
    { minutes: 15, samples: 2, mae: 2, baselineMae: 16 },
    { minutes: 30, samples: 2, mae: 2, baselineMae: 30 },
    { minutes: 60, samples: 1, mae: 0, baselineMae: 60 },
  ]);
});
