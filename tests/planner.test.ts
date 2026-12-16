import assert from "node:assert/strict";
import test from "node:test";
import { clearances } from "../src/facilities.ts";
import { CITY_GARAGE, isStale, type ParkingRow } from "../src/parking.ts";
import { parseIds, parseCar } from "../src/personal.ts";
import {
  DEFAULT_FILTERS, DEFAULT_STAY, MINUTE, activeFilterCount, filterParking, madisonInput,
  parseMadisonInput, planParking, readVisit, updatePlanUrl, type Visit,
} from "../src/planner.ts";

const now = Date.parse("2026-12-01T14:00:00-06:00");
const visit: Visit = { arrival: { after: 0 }, stay: 120 };
function lot(id: string, available: number | null): ParkingRow {
  const garage = id === "city" ? CITY_GARAGE : { ...CITY_GARAGE, name: "Lot " + id, lot: id, id: "campus-" + id };
  return { garage: { ...garage, available }, source: id === "city" ? "city" : "campus", stale: false };
}

test("Madison scheduling round-trips gaps, repeated hours, invalid days and the seven-day boundary", () => {
  const before = Date.parse("2026-03-08T01:00:00-06:00");
  assert.equal(parseMadisonInput("2026-03-08T02:15", before), null);
  assert.equal(parseMadisonInput("2026-03-08T03:00", before), before + 60 * MINUTE);
  const fall = Date.parse("2026-11-01T01:10:00-05:00");
  assert.equal(parseMadisonInput("2026-11-01T01:20", fall), fall + 10 * MINUTE);
  assert.equal(parseMadisonInput("2026-11-01T01:20", fall + 15 * MINUTE), fall + 70 * MINUTE);
  assert.equal(parseMadisonInput("2026-11-01T01:20", fall + 15 * MINUTE, "parked"), fall + 10 * MINUTE);
  assert.equal(parseMadisonInput("2026-11-01T01:20", fall + 85 * MINUTE, "parked"), fall + 70 * MINUTE);
  assert.equal(parseMadisonInput(madisonInput(now + MINUTE), now, "parked"), null);
  assert.equal(parseMadisonInput("2026-02-29T08:00", Date.parse("2026-02-28")), null);
  assert.equal(parseMadisonInput(madisonInput(now), now), null);
  const week = now + 7 * 1440 * MINUTE;
  assert.equal(parseMadisonInput(madisonInput(week), now), week);
  assert.equal(parseMadisonInput(madisonInput(week + MINUTE), now), null);
});

test("links preserve the base directory and valid plan, with safe defaults for invalid or expired times", () => {
  const url = new URL("https://example.org/parking/?b=0050&in=30&stay=60&other=value");
  const at = now + 15 * MINUTE;
  updatePlanUrl(url, "0155", "campus-7", { arrival: { at }, stay: 240 });
  assert.equal(url.search, "?other=value&b=0155&lot=campus-7&at=" + at + "&stay=240");
  assert.deepEqual(readVisit(url.searchParams, now), { arrival: { at }, stay: 240 });
  assert.deepEqual(readVisit(url.searchParams, at), { arrival: { after: 0 }, stay: 240 });
  updatePlanUrl(url, null, null, visit);
  assert.equal(url.href, "https://example.org/parking/?other=value");
  for (const q of ["stay=0&in=3", "stay=9999&at=Infinity", "in=120&at=-12", "stay=NaN"]) {
    assert.deepEqual(readVisit(new URLSearchParams(q), now), { arrival: { after: 0 }, stay: DEFAULT_STAY });
  }
});

test("future visits distinguish eligible forecasts from current, missing, misaligned and stale readings", () => {
  const row = lot("17", 21);
  const forecast = { at: now + 30 * MINUTE, minutes: 30 as const, restricted: false, sampleDays: 3, available: 7 };
  row.garage.outlook = { asOf: now, weekend: false, history: [], forecasts: [forecast] };
  const plan = (arrival: Visit["arrival"]) => planParking([row], null, new Map(), now, { ...visit, arrival })[0];
  assert.equal(plan({ after: 0 }).count, 21);
  assert.equal(plan({ after: 30 }).count, 7);
  assert.equal(plan({ after: 30 }).status, "limited");
  assert.equal(plan({ at: forecast.at }).count, null);
  assert.equal(plan({ after: 15 }).current, 21);
  assert.equal(plan({ after: 15 }).count, null);
  forecast.sampleDays = 2;
  assert.equal(plan({ after: 30 }).count, null);
  forecast.sampleDays = 3;
  forecast.at += 5 * MINUTE;
  assert.equal(plan({ after: 30 }).count, null);
  forecast.at -= 5 * MINUTE;
  forecast.restricted = true;
  assert.equal(plan({ after: 30 }).status, "restricted");
  row.stale = true;
  assert.equal(plan({ after: 30 }).status, "old");
  assert.equal(plan({ after: 0 }).current, null);
  assert.equal(plan({ after: 0 }).recommended, false);
});

test("closures override positive counts, free rates and overnight trips in Madison", () => {
  const rows = [lot("130", 99), lot("29", 10), lot("46", 9), lot("17", 1)];
  rows[2].garage.hours = "No visitor parking access allowed after 9 p.m.";
  const plan = (time: string) => planParking(rows, null, new Map(), Date.parse(time + "-06:00"), visit);
  const day = plan("2026-12-05T09:00");
  assert.equal(day[0].advisory, "picnicClosed");
  assert.equal(day[0].count, null);
  assert.equal(day[0].recommended, false);
  assert.equal(day[1].noOvernight, false);
  assert.equal(day[2].recommended, true);
  assert.deepEqual(filterParking(day, { ...DEFAULT_FILTERS, maxCost: 0 }, "price").map(r => r.garage.lot), ["17"]);
  assert.equal(plan("2026-12-01T22:00")[1].noOvernight, false);
  assert.equal(plan("2026-12-01T22:01")[1].noOvernight, true);
  assert.equal(plan("2026-12-01T21:00")[2].status, "restricted");
  const night = plan("2026-12-01T23:45");
  assert.ok(night.slice(0, 3).every(r => r.count === null && !r.recommended));
  assert.equal(night[3].advisory, "engineeringDetour");
  assert.equal(plan("2027-01-01T13:30")[3].advisory, null);
});

test("walking, space, price, operator and EV filters compose without changing the source order", () => {
  const rows = [lot("city", 900), lot("17", 20), lot("7", 0), lot("6", 19), lot("15", null)];
  const routes = new Map(rows.map((r, i) => [r.garage.id, { metres: 320 + i * 80, path: [] }]));
  const plans = planParking(rows, CITY_GARAGE.coordinates, routes, now, visit);
  const filters = { ...DEFAULT_FILTERS, maxWalk: 5, maxCost: 400, spaces: 20, source: "campus", charging: true } as const;
  assert.equal(activeFilterCount(filters), 5);
  assert.deepEqual(filterParking(plans, filters, "closest").map(r => r.garage.lot), ["17"]);
  assert.equal(filterParking(plans, { ...filters, maxCost: 399 }, "closest").length, 0);
  assert.equal(filterParking(plans, DEFAULT_FILTERS, "lot")[0].garage.lot, "6");
  assert.equal(filterParking(plans, DEFAULT_FILTERS, "price")[0].garage.id, "city-5");
  assert.equal(filterParking(plans, DEFAULT_FILTERS, "spaces").at(-1)?.status, "full");
  assert.deepEqual(plans.map(r => r.garage.id), rows.map(r => r.garage.id));
  assert.deepEqual(clearances(rows[1].garage, "zh-CN").map(s => s.limits), ["7′ 0″", "8′ 2″"]);
  assert.equal(clearances(rows[0].garage, "en").at(-1)?.limits, "6′ 7″");
});

test("invalid clock readings and corrupted local storage cannot create trusted counts or parked cars", () => {
  const feed = { checkedAt: new Date(now + 3 * MINUTE).toISOString(), publishedAt: null, garages: [] };
  assert.equal(isStale("campus", feed, false, now), true);
  assert.equal(isStale("city", { ...feed, checkedAt: new Date(now).toISOString(), publishedAt: feed.checkedAt }, false, now), true);
  assert.deepEqual(parseIds('["campus-6","campus-6",4,null]'), ["campus-6"]);
  assert.deepEqual(parseIds("{"), []);
  assert.equal(parseCar(null, now), null);
  assert.equal(parseCar(JSON.stringify({ id: "city-5", at: now + 5 * MINUTE, note: "" }), now), null);
  const record = { id: "campus-7", at: now, note: "x".repeat(200) };
  assert.equal(parseCar(JSON.stringify(record), now)?.note.length, 160);
});
