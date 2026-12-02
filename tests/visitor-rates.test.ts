import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import type { Language } from "../src/language.ts";
import { CITY_GARAGE, CITY_GARAGE_URL, isRecommended, type Garage } from "../src/parking.ts";
import { madisonRateTime, UW_RATES_URL, visitorRate } from "../src/visitor-rates.ts";

const directory: Garage[] = JSON.parse(readFileSync(new URL("../src/data/garages.json", import.meta.url), "utf8"));
const tuesday = "2026-12-01";
const saturday = "2026-12-05";
const sunday = "2026-12-06";
const monday = "2026-12-07";

function rate(lot: string, day: string, time: string, language: Language = "en") {
  const local = madisonRateTime(Date.parse(`${day}T${time}:00-06:00`));
  return lot === "city"
    ? visitorRate(CITY_GARAGE, "city", local, language)
    : visitorRate({ ...CITY_GARAGE, lot, id: `campus-${lot}` }, "campus", local, language);
}

test("each listed campus lot has a weekday paid rate and unlisted lots defer to the operator", () => {
  for (const garage of directory) {
    const daytime = rate(garage.lot!, tuesday, "12:00");
    assert.equal(daytime.price, "$1 / 30 min", garage.name);
    assert.match(daytime.detail, /First 3 hours, then \$1\/hour/);
    assert.match(daytime.detail, garage.lot === "130" ? /\$13/ : /\$15/);
    assert.equal(daytime.url, UW_RATES_URL);
  }
  assert.equal(rate("999", tuesday, "12:00").price, "Check posted rate");
});

test("campus rate changes use Madison's local clock in winter and summer", () => {
  for (const [time, price] of [
    ["00:00", "Free"], ["06:59", "Free"], ["07:00", "$1 / 30 min"],
    ["16:29", "$1 / 30 min"], ["16:30", "$1 / hour"], ["23:59", "$1 / hour"],
  ]) assert.equal(rate("6", tuesday, time).price, price, time);
  assert.match(rate("6", tuesday, "16:30").detail, /\$5/);
  assert.deepEqual(madisonRateTime(Date.parse("2026-07-07T21:30:00Z")), { day: "Tue", minute: 990 });
  assert.deepEqual(madisonRateTime(Date.parse("2026-12-01T22:30:00Z")), { day: "Tue", minute: 990 });
});

test("weekend campus rates distinguish daily, weekday-only and Monday–Saturday lots", () => {
  for (const lot of ["6", "15", "27", "29", "46", "67", "80", "83"]) {
    assert.equal(rate(lot, sunday, "19:00").price, "$1 / hour");
  }
  for (const lot of ["17", "20", "36", "76"]) {
    for (const day of [saturday, sunday]) assert.equal(rate(lot, day, "12:00").price, "Free");
    assert.equal(rate(lot, monday, "07:00").price, "$1 / 30 min");
  }
  assert.equal(rate("7", saturday, "19:00").price, "$1 / hour");
  const sundayRate = rate("7", sunday, "12:00", "zh-CN");
  assert.equal(sundayRate.price, "免费");
  assert.match(sundayRate.detail, /周日全天免费/);
  assert.deepEqual(sundayRate.otherRates.map(row => row[1]), ["$1 / 半小时", "$1 / 小时"]);
});

test("hospital rates switch at midnight and 7 a.m., with patient validation at Lot 75", () => {
  for (const time of ["07:00", "17:00", "23:59"]) assert.equal(rate("75", saturday, time).price, "$1 / 30 min");
  for (const time of ["00:00", "06:59"]) assert.equal(rate("75", sunday, time).price, "$1 / hour");
  assert.match(rate("75", sunday, "01:00", "zh-CN").validation!, /患者.*免费/);
  assert.equal(rate("6", sunday, "01:00").validation, null);
});

test("Picnic Point distinguishes paid, free and closed hours and never recommends a closed lot", () => {
  const garage = { ...CITY_GARAGE, id: "campus-130", lot: "130", available: 8 };
  for (const [time, price] of [
    ["03:59", "Closed"], ["04:00", "Free"], ["06:59", "Free"], ["07:00", "$1 / 30 min"],
    ["16:29", "$1 / 30 min"], ["16:30", "Free"], ["21:59", "Free"], ["22:00", "Closed"],
  ]) {
    assert.equal(rate("130", tuesday, time).price, price, time);
    assert.equal(isRecommended({ garage, source: "campus", stale: false }, Date.parse(`${tuesday}T${time}:00-06:00`)), price !== "Closed");
  }
  const weekend = rate("130", saturday, "08:00");
  assert.equal(weekend.price, "Free");
  assert.match(weekend.otherRates[0][2], /\$13/);
  assert.equal(weekend.showMapHours, false);
});

test("city bills half-hour increments, applies caps within their sessions and identifies event pricing", () => {
  for (const [day, time, capped] of [
    [tuesday, "04:59", true], [tuesday, "05:00", false], [tuesday, "17:59", false], [tuesday, "18:00", true],
    [saturday, "05:00", true], [sunday, "05:00", true], [monday, "04:59", true], [monday, "05:00", false],
  ] as const) {
    const city = rate("city", day, time);
    assert.equal(city.price, "$1.80 / hour");
    assert.match(city.detail, /30-minute/);
    assert.equal(city.detail.includes("$8"), capped, `${day} ${time}`);
    assert.equal(city.url, CITY_GARAGE_URL);
    assert.match(city.eventNote!, /\$15/);
  }
  assert.match(rate("city", saturday, "17:00", "zh-CN").detail, /最高 \$8/);
});
