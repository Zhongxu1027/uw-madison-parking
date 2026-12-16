import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import type { Building } from "../src/buildings.ts";
import { CITY_GARAGE, distanceMeters, type Coordinates, type Garage } from "../src/parking.ts";
import { planParking } from "../src/planner.ts";
import { walkingDistances } from "../src/walk-distances.ts";

function load<T>(file: string): T {
  return JSON.parse(readFileSync(new URL("../src/data/" + file + ".json", import.meta.url), "utf8"));
}
const buildings = load<Building[]>("buildings");
const garages = [...load<Garage[]>("garages"), CITY_GARAGE];
const time = Date.parse("2026-12-15T13:00:00-06:00");
const visit = { arrival: { after: 0 }, stay: 120 } as const;

test("offline walking distances cover the directory and have plausible lengths", () => {
  let covered = 0;
  for (const place of buildings) {
    const distances = walkingDistances(place.id);
    covered += distances.size;
    for (const [key, metres] of distances) {
      const garage = garages.find(g => g.id === key)!;
      const direct = distanceMeters(garage.coordinates, place.point);
      assert.ok(Number.isInteger(metres) && metres >= direct * .98 && metres < direct * 2.6 + 120);
    }
  }
  // New directory entries and disconnected endpoints intentionally use the fallback.
  assert.ok(covered / (buildings.length * garages.length) > .98);
});

test("walking estimates match stable garage IDs even when the feed changes order", () => {
  const place = buildings.find(b => b.id === "0050")!;
  const rows = [...garages].reverse().map(garage => ({ garage, source: garage.lot ? "campus" as const : "city" as const, stale: false }));
  const plans = planParking(rows, place.point, walkingDistances(place.id), time, visit);
  const hcWhite = plans.find(row => row.garage.id === "campus-6")!;
  assert.equal(hcWhite.minutes, 5);
  assert.ok(hcWhite.walk && hcWhite.walk > 330 && hcWhite.walk < 450);
  assert.ok(plans[0].walk && plans[0].walk > 500);
});

test("unknown or unconnected destinations use a clearly identified distance estimate", () => {
  const origin = CITY_GARAGE.coordinates;
  const point: Coordinates = [origin[0] + .004, origin[1]];
  for (const id of [undefined, "unknown", "constructor", "__proto__"]) {
    const distances = walkingDistances(id);
    assert.equal(distances.size, 0);
    const [row] = planParking([{ garage: CITY_GARAGE, stale: false, source: "city" }], point, distances, time, visit);
    assert.equal(row.walk, undefined);
    assert.equal(row.distance, Math.round(distanceMeters(origin, point) * 1.3));
    assert.equal(row.minutes, 5);
  }
});
