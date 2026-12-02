import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import { formatDistance, formatHours, formatMadisonTime } from "../src/language.ts";
import { CITY_GARAGE, type Garage } from "../src/parking.ts";

test("both languages describe every parking rule in the bundled garage directory", () => {
  const garages: Garage[] = JSON.parse(readFileSync(new URL("../src/data/garages.json", import.meta.url), "utf8"));
  const han = /\p{Script=Han}/u;
  for (const garage of garages) {
    assert.equal(formatHours(garage, "en"), garage.hours.trim());
    assert.doesNotMatch(formatHours(garage, "zh-CN"), /Controlled|Display|Payment required|Lot closed|No visitor/i);
  }
  assert.doesNotMatch(formatHours(CITY_GARAGE, "en"), han);
  assert.match(formatHours(CITY_GARAGE, "zh-CN"), han);
  const newRule = { ...CITY_GARAGE, hours: "Closed during repairs." };
  assert.equal(formatHours(newRule, "zh-CN"), newRule.hours);
});

test("walking estimates and Madison local time follow the selected language", () => {
  assert.equal(formatDistance(1250, "en"), "About 20 min on foot (estimated)");
  assert.equal(formatDistance(550, "zh-CN"), "步行约 9 分钟（估算）");
  const time = "2026-07-01T23:05:00Z";
  assert.match(formatMadisonTime(time, "en"), /6:05\s*PM/i);
  assert.match(formatMadisonTime(time, "zh-CN"), /18:05/);
});
