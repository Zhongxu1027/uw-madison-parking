import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import type { Building } from "../src/buildings.ts";
import { project, type CampusMapData, type Point } from "../src/map/geometry.ts";
import { fit, inBounds, overlaps, screen, zoom } from "../src/map/layout.ts";
import { mapLayout } from "../src/map/markers.ts";
import { walkingRoutes } from "../src/map/walking.ts";
import { CITY_GARAGE, distanceMeters, type Garage, type ParkingRow } from "../src/parking.ts";
import { planParking } from "../src/planner.ts";

function load<T>(file: string): T {
  return JSON.parse(readFileSync(new URL("../src/data/" + file + ".json", import.meta.url), "utf8"));
}
const map = load<CampusMapData>("campus-map");
const buildings = load<Building[]>("buildings");
const garages = [...load<Garage[]>("garages"), CITY_GARAGE];
const sample: ParkingRow[] = garages.map((g, i) => ({
  garage: { ...g, available: i === 1 ? 1055 : i === 7 ? null : i * 45 },
  source: g.lot ? "campus" : "city", stale: false,
}));
const time = Date.parse("2026-12-15T13:00:00-06:00");
const rows = planParking(sample, null, new Map(), time, { arrival: { after: 0 }, stay: 1440 });

test("all garages fit, individually or grouped, without label collisions for mobile, tall and wide displays", () => {
  for (const [width, height] of [
    [320, 184], [320, 245], [375, 247], [390, 280], [390, 844], [422, 1108], [768, 345],
    [800, 245], [800, 375], [640, 816], [872, 728], [998, 810], [1440, 528], [2050, 1020], [2720, 840],
  ]) {
    const size = { width, height };
    const view = fit(garages.map(g => project(g.coordinates)), size);
    for (const metric of ["price", "spaces"] as const) {
      const { pins, groups } = mapLayout(size, view, rows, null, buildings, "en", metric, false);
      const visible = pins.flatMap(pin => groups.get(pin.id) ?? [pin.id]);
      assert.deepEqual(visible.sort(), garages.map(g => g.id).sort(), width + "×" + height + " " + metric);
      for (const [i, pin] of pins.entries()) {
        assert.ok(inBounds(pin, size, 0), pin.id);
        assert.ok(!pins.slice(i + 1).some(other => overlaps(pin, other)), pin.id);
      }
    }
  }
});

test("zoom keeps a cursor anchor fixed and a route endpoint out of mobile clusters", () => {
  const size = { width: 390, height: 280 };
  const view = fit(garages.map(g => project(g.coordinates)), size);
  const point = project(garages.find(g => g.lot === "46")!.coordinates);
  const anchor = screen(point, view, size);
  const changed = screen(point, zoom(view, size, 1.7, anchor), size);
  assert.ok(Math.hypot(changed[0] - anchor[0], changed[1] - anchor[1]) < .001);
  const layout = mapLayout(size, view, rows, null, buildings, "zh-CN", "price", false, "campus-46");
  assert.ok(layout.pins.some(p => p.id === "campus-46"));
  assert.ok(![...layout.groups.values()].flat().includes("campus-46"));
});

test("the bundled network has valid edges and plausible walks from campus and city garages", () => {
  assert.ok(map.walk.length > 10_000);
  for (const [index, [, , ...links]] of map.walk.entries()) {
    assert.ok(links.every(i => Number.isInteger(i) && i > index && i < map.walk.length));
  }
  for (const id of ["0050", "0008", "0022", "1400", "0155"]) {
    const place = buildings.find(b => b.id === id)!;
    const paths = walkingRoutes(map.walk, place.point, garages);
    assert.ok(paths.size >= garages.length - 2, place.name);
    for (const [key, walk] of paths) {
      const garage = garages.find(g => g.id === key)!;
      const direct = distanceMeters(garage.coordinates, place.point);
      assert.ok(walk.path.length && walk.metres >= direct * .98 && walk.metres < direct * 2.6 + 120);
      if (id === "0050" && key === "campus-6") assert.ok(walk.metres > 330 && walk.metres < 450);
    }
  }
});

test("a disconnected destination falls back to a clearly identified distance estimate", () => {
  const origin = CITY_GARAGE.coordinates;
  const point: Point = [origin[0] + .004, origin[1]];
  const routes = walkingRoutes([], point, [CITY_GARAGE]);
  const [row] = planParking([sample.at(-1)!], point, routes, time, { arrival: { after: 0 }, stay: 120 });
  assert.equal(row.walk, undefined);
  assert.equal(row.distance, Math.round(distanceMeters(origin, point) * 1.3));
  assert.equal(row.minutes, 5);
});
