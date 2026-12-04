import assert from "node:assert/strict";
import test from "node:test";
import { CITY_GARAGE, navigationUrl, rankGarages, type Coordinates, type ParkingRow } from "../src/parking.ts";
import { formatWalkEstimate } from "../src/language.ts";
import { compareUnitRates, recommendParking } from "../src/recommendations.ts";
import { madisonRateTime, visitorRate } from "../src/visitor-rates.ts";

const saturdayNoon = Date.parse("2026-12-05T12:00:00-06:00");
const destination: Coordinates = [-89.4, 43.07];
function campus(id: string, lot: string, offset: number, available: number | null): ParkingRow {
  return {
    source: "campus", stale: false,
    garage: { id, lot, available, name: id, address: "", hours: "", coordinates: [destination[0] + offset, destination[1]] },
  };
}
const a = campus("A", "6", 0.001, 12);
const b = campus("B", "80", 0.01, 68);
const c = campus("C", "20", 0.003, 5);

function select(rows: ParkingRow[], point = destination, now = saturdayNoon) {
  const ranked = rankGarages(rows, point, now);
  return recommendParking(Object.freeze(ranked), madisonRateTime(now), "en");
}
function winners(result: ReturnType<typeof recommendParking>) {
  return [result.closest?.garage.id, result.mostSpaces?.garage.id, result.lowestRate?.garage.id];
}

test("distance, current count and current rate select independently; a moved destination changes proximity", () => {
  assert.deepEqual(winners(select([c, b, a])), ["A", "B", "C"]);
  assert.deepEqual(winners(select([c, b, a], b.garage.coordinates)), ["B", "B", "C"]);
  assert.equal(select([a, b, c]).lowestRate?.price, "Free");
});

test("a full garage drops out on the next snapshot without affecting the previous snapshot", () => {
  const nextB = { ...b, garage: { ...b.garage, available: 0 } };
  assert.deepEqual(winners(select([a, nextB, c], b.garage.coordinates)), ["C", "A", "C"]);
  assert.deepEqual(winners(select([a, b, c], b.garage.coordinates)), ["B", "B", "C"]);
});

test("compare prices per unit, including equally priced units and confirmed free parking", () => {
  const halfHour = visitorRate(a.garage, a.source, madisonRateTime(saturdayNoon), "en").confirmedRate!;
  assert.deepEqual(halfHour, { cents: 100, minutes: 30 });
  const hourly = { cents: 180, minutes: 60 };
  assert.ok(compareUnitRates(hourly, halfHour) < 0);
  assert.ok(compareUnitRates(halfHour, hourly) > 0);
  assert.equal(compareUnitRates(halfHour, { cents: 200, minutes: 60 }), 0);
  assert.ok(compareUnitRates(select([c]).lowestRate!.unitRate, hourly) < 0);
});

test("unknown tariffs and unconfirmed city event prices only exclude the price recommendation", () => {
  const unlisted = campus("U", "999", 0, 22);
  const city: ParkingRow = { garage: { ...CITY_GARAGE, available: 90 }, source: "city", stale: false };
  assert.deepEqual(winners(select([unlisted, city])), ["U", "city-5", undefined]);
  assert.deepEqual(winners(select([unlisted, city, a])), ["U", "city-5", "A"]);
  assert.deepEqual(winners(select([city])), ["city-5", "city-5", undefined]);
});

test("exclude stale, unknown, full and entry-restricted garages even if closer or cheaper", () => {
  const night = Date.parse("2026-12-05T22:00:00-06:00");
  const restricted = campus("R", "46", 0, 99);
  restricted.garage.hours = "No visitor parking access allowed after 9 p.m.";
  const invalid = [{ ...c, stale: true }, campus("U", "17", 0, null), campus("F", "76", 0, 0),
    restricted, campus("Closed", "130", 0, 200)];
  assert.deepEqual(winners(select(invalid, destination, night)), [undefined, undefined, undefined]);
  assert.deepEqual(winners(select([...invalid, a], destination, night)), ["A", "A", "A"]);
  assert.deepEqual(winners(select([])), [undefined, undefined, undefined]);
});

test("break equal prices and counts by distance, then stable garage ID regardless of input order", () => {
  const z = campus("Z", "17", 0.001, 30);
  const y = campus("Y", "20", 0.001, 30);
  const far = campus("A", "36", 0.004, 30);
  for (const order of [[far, z, y], [y, far, z], [z, y, far]]) {
    const ranked = rankGarages(order, destination, saturdayNoon);
    for (const input of [ranked, ranked.toReversed()]) {
      const previous = structuredClone(input);
      const result = recommendParking(Object.freeze(input), madisonRateTime(saturdayNoon), "en");
      assert.deepEqual(winners(result), ["Y", "Y", "Y"]);
      assert.deepEqual(input, previous);
    }
  }
});

test("a Madison rate boundary changes the lowest rate and preserves its original unit in both languages", () => {
  const hospital = campus("Hospital", "75", 0, 3);
  const before = Date.parse("2026-12-01T16:29:00-06:00");
  const after = before + 60_000;
  const rows = [hospital, a];
  assert.equal(select(rows, destination, before).lowestRate?.garage.id, "Hospital");
  assert.equal(select(rows, destination, before).lowestRate?.price, "$1 / 30 min");
  assert.equal(select(rows, destination, after).lowestRate?.garage.id, "A");
  const result = recommendParking(rankGarages(rows, destination, after), madisonRateTime(after), "zh-CN");
  assert.equal(result.lowestRate?.price, "$1 / 小时");
});

test("all three picks carry their own walking estimate, count and rate, including an unconfirmed rate", () => {
  const { closest, mostSpaces, lowestRate } = select([a, b, c]);
  assert.deepEqual([closest, mostSpaces, lowestRate].map(pick => [pick!.spaces, pick!.price]), [
    [12, "$1 / 30 min"], [68, "$1 / 30 min"], [5, "Free"],
  ]);
  assert.ok(closest!.distance < lowestRate!.distance && lowestRate!.distance < mostSpaces!.distance);
  assert.equal(select([campus("U", "999", 0, 6)]).closest!.unitRate, null);
  assert.equal(formatWalkEstimate(94.91, "en"), "2 min · 120 m");
  assert.equal(formatWalkEstimate(883.74, "zh-CN"), "14 分钟 · 1.15 公里");
  assert.equal(formatWalkEstimate(763.50, "en"), "12 min · 990 m");
});

test("each garage uses its own driving ETA for rates with current counts kept intact", () => {
  const departedAt = Date.parse("2026-12-05T16:20:00-06:00");
  const rows = rankGarages([a, b], destination, departedAt);
  const trip = { departedAt, durations: new Map([["A", 5 * 60000], ["B", 17 * 60000]]) };
  const result = recommendParking(rows, madisonRateTime(departedAt), "en", trip);
  assert.deepEqual(winners(result), ["A", "B", "B"]);
  assert.equal(result.closest?.arrivalAt, departedAt + 5 * 60000);
  assert.deepEqual(result.closest?.unitRate, { cents: 100, minutes: 30 });
  assert.deepEqual(result.lowestRate?.unitRate, { cents: 100, minutes: 60 });
  assert.equal(result.mostSpaces?.spaces, 68);
});

test("unroutable garages and entrances closed by arrival are skipped, zero-minute drives are valid", () => {
  const departedAt = Date.parse("2026-12-05T20:55:00-06:00");
  const lot = campus("R", "46", 0, 90);
  lot.garage.hours = "No visitor parking access allowed after 9 p.m.";
  const rows = rankGarages([lot, a, b], destination, departedAt);
  const result = recommendParking(rows, madisonRateTime(departedAt), "en", {
    departedAt, durations: new Map([["R", 6 * 60000], ["A", 0]]),
  });
  assert.deepEqual(winners(result), ["A", "A", "A"]);
  assert.equal(result.closest?.driveMillis, 0);
});

test("driving links include the selected origin only when provided", () => {
  const original = new URL(navigationUrl(a.garage));
  const withLocation = new URL(navigationUrl(a.garage, [-89.5, 43.1]));
  assert.equal(withLocation.searchParams.get("origin"), "43.1,-89.5");
  withLocation.searchParams.delete("origin");
  assert.equal(withLocation.href, original.href);
});
