import assert from "node:assert/strict";
import test from "node:test";
import { CITY_GARAGE, type Garage } from "../src/parking.ts";
import { estimateStay, formatCost } from "../src/visitor-rates.ts";

function quote(lot: string, at: string, minutes: number) {
  const garage: Garage = lot === "city" ? CITY_GARAGE : { ...CITY_GARAGE, id: "campus-" + lot, lot };
  return estimateStay(garage, lot === "city" ? "city" : "campus", Date.parse(at), minutes);
}

test("estimates round up by billing increment, with separate daytime, evening and free sessions", () => {
  const morning = "2026-12-01T07:00:00-06:00";
  for (const [minutes, cents] of [[1, 100], [30, 100], [31, 200], [180, 600], [181, 700], [240, 700], [241, 800], [570, 1300]]) {
    assert.equal(quote("6", morning, minutes).cents, cents);
  }
  const evening = quote("6", "2026-12-01T16:20:00-06:00", 720);
  assert.deepEqual(evening.periods.map(p => [p.band, p.cents]), [["daytime", 100], ["evening", 500], ["free", 0]]);
  assert.equal(evening.cents, 600);
  assert.equal(quote("6", "2026-12-01T06:30:00-06:00", 30).cents, 0);
  assert.equal(quote("6", "2026-12-01T06:30:00-06:00", 31).cents, 100);
  assert.equal(quote("6", "2026-12-01T16:30:00-06:00", 60).cents, 100);
  assert.equal(quote("6", "2026-12-01T16:30:00-06:00", 61).cents, 200);
});

test("weekday, Saturday, hospital and Picnic Point stays use independent access rules", () => {
  const sat = "2026-12-05T07:00:00-06:00";
  assert.equal(quote("7", sat, 120).cents, 400);
  assert.equal(quote("17", sat, 1440).cents, 0);
  assert.equal(quote("75", sat, 1440).cents, 2000);
  assert.equal(quote("130", sat, 15 * 60).cents, 0);
  assert.equal(quote("130", sat, 15 * 60 + 1).closed, true);
  assert.equal(quote("130", sat, 15 * 60 + 1).cents, null);
  assert.equal(quote("130", "2026-12-01T07:00:00-06:00", 600).cents, 1300);
  assert.equal(quote("999", sat, 60).cents, null);
});

test("Madison city sessions reset at 5 AM on weekends and do not reset at midnight", () => {
  assert.equal(quote("city", "2026-12-01T11:15:00-06:00", 31).cents, 180);
  assert.equal(quote("city", "2026-12-01T11:15:00-06:00", 300).cents, 900);
  assert.equal(quote("city", "2026-12-04T17:30:00-06:00", 6 * 60).cents, 890);
  assert.equal(quote("city", "2026-12-04T18:00:00-06:00", 11 * 60).cents, 800);
  assert.equal(quote("city", "2026-12-05T00:00:00-06:00", 10 * 60).cents, 1600);
  assert.equal(quote("city", "2026-12-06T21:00:00-06:00", 9 * 60).cents, 980);
  assert.equal(formatCost(180, "en"), "$1.80");
  assert.equal(formatCost(0, "zh-CN"), "免费");
});

test("elapsed time is preserved across Chicago clock changes and bad durations do not loop", () => {
  assert.equal(quote("75", "2026-03-08T01:30:00-06:00", 120).cents, 200);
  assert.equal(quote("75", "2026-11-01T01:30:00-05:00", 90).cents, 200);
  for (const bad of [-1, 0, Infinity, 1.5, NaN, 125000]) assert.equal(quote("6", "2026-12-01", bad).cents, null);
});
