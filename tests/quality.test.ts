import assert from "node:assert/strict";
import { DatabaseSync } from "node:sqlite";
import test from "node:test";
import { CITY_GARAGE, safeFeed, type Feed, type Garage } from "../src/parking.ts";
import { initializeHistory, recordAndForecast, type HistorySql } from "../worker/outlook.ts";

const minute = 60_000;
const day = 1440 * minute;
const start = Date.parse("2026-12-11T09:00:00-06:00");
const iso = (at: number) => new Date(at).toISOString();
const lotIds = ["6", "7", "17", "20", "27", "76"];
function campusFeed(at: number, delta = 0): Feed {
  const garages = lotIds.map((lot, i): Garage => ({
    ...CITY_GARAGE, id: "campus-" + lot, lot, hours: "", available: i ? 100 + i : 57 + delta,
  }));
  return { checkedAt: iso(at), publishedAt: null, garages };
}
function store() {
  const db = new DatabaseSync(":memory:");
  const sql: HistorySql = { exec: (query, ...args) => db.prepare(query).all(...args) };
  initializeHistory(sql);
  function campus(at: number, delta = 0, feed = campusFeed(at, delta)) {
    return safeFeed("campus", recordAndForecast(sql, "campus", feed, at)!, at);
  }
  function city(at: number, available: number | null, published = at) {
    const feed = { checkedAt: iso(at), publishedAt: iso(published), garages: [{ ...CITY_GARAGE, available }] };
    return safeFeed("city", recordAndForecast(sql, "city", feed, at)!, at);
  }
  return { db, sql, campus, city };
}

test("a sustained campus-wide freeze pauses public values, forecasts and trends but preserves raw data", () => {
  const { db, sql, campus, city } = store();
  for (let i = 0; i < 90; i += 5) {
    const at = start + i * minute;
    const data = campusFeed(at);
    if (i % 2) data.garages.reverse();
    if (i === 40) data.garages.pop();
    assert.equal(campus(at, 0, data).issue, undefined);
  }
  const held = campus(start + 90 * minute);
  assert.deepEqual(held.issue, { reason: "frozen", since: iso(start) });
  assert.ok(held.garages.every(g => g.available === null && !g.outlook));
  assert.equal(city(start + 90 * minute, 723).garages[0].available, 723);
  const raw = [...sql.exec("SELECT readings FROM parking_history WHERE source = 'campus' ORDER BY bucket")];
  assert.equal(raw.length, 19);
  assert.ok(raw.every(r => JSON.parse(String(r.readings))["campus-6"][1] === 57));

  const at = start + 91 * minute;
  assert.equal(campus(at, 1).issue?.reason, "confirming");
  assert.equal(campus(at, 1).issue?.reason, "confirming");
  initializeHistory(sql);
  assert.equal(campus(at + minute).issue?.reason, "frozen");
  const partial = campusFeed(at + 2 * minute, 4);
  partial.garages.length = 2;
  assert.equal(campus(at + 2 * minute, 0, partial).issue?.reason, "frozen");
  assert.equal(campus(at + 3 * minute, 2).issue?.reason, "confirming");
  initializeHistory(sql);
  const restored = campus(at + 4 * minute, 2);
  assert.equal(restored.issue, undefined);
  assert.equal(restored.garages[0].available, 59);
  assert.deepEqual(restored.garages[0].outlook?.history, [{ at: at + 4 * minute, available: 59 }]);
  db.close();
});

test("replay identifies existing holds without rewriting observations or treating a time gap as a freeze", () => {
  const { db, sql, campus, city } = store();
  for (let i = 0; i <= 180; i += 5) campus(start + i * minute);
  city(start, 630);
  city(start + 8 * minute, 0);
  city(start + 13 * minute, 629);
  const rows = () => [...sql.exec("SELECT * FROM parking_history ORDER BY source, bucket")];
  const before = rows();
  // Recreate a database from the version without quality metadata.
  sql.exec("DROP TABLE parking_quality");
  initializeHistory(sql);
  assert.deepEqual(rows(), before);
  assert.equal(campus(start + 181 * minute).issue?.since, iso(start));
  const history = city(start + 15 * minute, 628).garages[0].outlook?.history;
  assert.deepEqual(history?.map(h => h.available), [630, 629, 628]);
  const separate = store();
  separate.campus(start);
  assert.equal(separate.campus(start + day).issue, undefined);
  separate.db.close();
  db.close();
});

test("one moving garage prevents a group freeze, ordinary full garages remain valid", () => {
  const { campus, db } = store();
  for (let i = 0; i < 180; i += 5) {
    const reading = campus(start + i * minute, i % 2 === 0 ? -57 : -56);
    assert.equal(reading.issue, undefined);
    assert.equal(reading.garages[0].available, i % 2);
    assert.equal(reading.garages[1].available, 101);
  }
  db.close();
});

test("city jumps wait for a distinct publication and do not pollute history, including after restart", () => {
  const { city, sql, db } = store();
  city(start, 630);
  const drop = start + 8 * minute;
  assert.equal(city(drop, 0).issue?.reason, "jump");
  initializeHistory(sql);
  assert.equal(city(drop + minute, 0, drop).garages[0].available, null);
  const restored = city(drop + 5 * minute, 629);
  assert.equal(restored.garages[0].available, 629);
  assert.deepEqual(restored.garages[0].outlook?.history.map(p => p.available), [630, 629]);
  assert.equal(city(drop + 6 * minute, 0, drop).issue?.reason, "unverified");
  assert.equal(city(drop + 10 * minute, 0).issue?.reason, "jump");
  assert.equal(city(drop + 15 * minute, 0).garages[0].available, 0);
  assert.equal(city(drop + 20 * minute, 5).garages[0].available, 5);
  assert.equal(city(drop + 25 * minute, 0).garages[0].available, 0);
  assert.equal(city(drop + 30 * minute, 1000).issue?.reason, "unverified");
  assert.equal(city(drop + 35 * minute, null).issue?.reason, "missing");
  assert.equal(city(drop + 60 * minute, 100, drop + 45 * minute).issue?.reason, "delayed");
  db.close();
});

test("a held day cannot supply matches or make a persistence forecast appear accurate", () => {
  const { campus, db, sql } = store();
  const monday = start - 4 * day;
  for (let i = 0; i < 3; i++) {
    const date = monday + i * day;
    for (let j = 0; j <= 60; j += 5) campus(date + j * minute, j);
  }
  const thursday = start - day;
  assert.equal(campus(thursday).garages[0].outlook?.forecasts[0].available, 72);
  for (let j = 5; j <= 90; j += 5) campus(thursday + j * minute);
  assert.equal([...sql.exec("SELECT * FROM forecast_errors")].length, 0);
  assert.equal(campus(thursday + 95 * minute, 1).issue?.reason, "confirming");
  const recovered = campus(thursday + 96 * minute, 1);
  assert.deepEqual(recovered.accuracy, []);
  assert.equal([...sql.exec("SELECT * FROM provisional_scores")].length, 0);
  const friday = campus(start);
  assert.equal(friday.garages[0].outlook?.forecasts[0].sampleDays, 3);
  assert.equal(friday.garages[0].outlook?.forecasts[0].available, 72);
  campus(start + 15 * minute, 12);
  const scored = campus(start + 20 * minute, 13);
  assert.ok(scored.accuracy?.some(r => r.minutes === 15 && r.samples === 6));
  db.close();
});

test("the static backup never republishes unchecked snapshots or bypasses a live hold", async () => {
  const { parkingBackup } = await import("../scripts/update-parking.ts");
  const { campus, city, db } = store();
  const uw = campus(start);
  const municipal = city(start, 705);
  const good = { campus: uw, city: municipal, qualityVersion: 1 };
  const clean = parkingBackup(good, null, start);
  assert.equal(clean.campus?.garages[0].available, 57);
  assert.ok(!("outlook" in clean.campus!.garages[0]));
  assert.ok(!("accuracy" in clean.campus!));
  const legacy = parkingBackup({ ...good, qualityVersion: undefined }, null, start);
  const failed = parkingBackup(null, good, start);
  const outdated = parkingBackup(good, null, start + 15 * minute);
  for (const result of [legacy, failed, outdated]) {
    assert.equal(result.campus?.garages[0].available, null);
    assert.equal(result.city?.garages[0].available, null);
  }
  const held = parkingBackup({ ...good, campus: { ...uw, issue: { reason: "frozen" } } }, null, start);
  assert.equal(held.campus?.garages[0].available, null);
  assert.equal(held.campus?.issue?.reason, "frozen");
  assert.equal(held.city?.garages[0].available, 705);
  db.close();
});

test("a changed number cannot reuse a city release time or backfill a regressive reading", () => {
  const { city, sql, db } = store();
  const at = start + 10 * minute;
  assert.equal(city(at, 615).garages[0].available, 615);
  assert.equal(city(at + minute, 615, at).garages[0].available, 615);
  assert.equal(city(at + 2 * minute, 0, at).issue?.reason, "unverified");
  assert.equal(city(at + 3 * minute, 620, start).issue?.reason, "unverified");
  assert.equal(city(at + 4 * minute, 650, at + 5 * minute).issue?.reason, "unverified");
  assert.equal([...sql.exec("SELECT * FROM parking_history")].length, 1);
  const latest = city(at + 5 * minute, 617);
  assert.deepEqual(latest.garages[0].outlook?.history.map(h => h.available), [615, 617]);
  db.close();
});
