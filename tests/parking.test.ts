import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import { popularDestinations, searchBuildings, walkingUrl, type Building } from "../src/buildings.ts";
import { CITY_GARAGE, isStale, rankGarages, type Feed } from "../src/parking.ts";

const places: Building[] = JSON.parse(readFileSync(new URL("../src/data/buildings.json", import.meta.url), "utf8"));
test("every official building can be selected by its exact ID and name", () => {
  assert.ok(places.length > 150);
  for (const place of places) {
    assert.equal(searchBuildings(places, place.id)[0].id, place.id);
    assert.ok(searchBuildings(places, place.name).some(row => row.id === place.id));
  }
});
test("each quick-access label resolves to its campus building in both languages", () => {
  const ids = new Set(popularDestinations.map(place => place.id));
  assert.equal(ids.size, popularDestinations.length);
  assert.ok(ids.size >= 8 && ids.size <= 10);
  for (const spot of popularDestinations) {
    for (const label of [spot.en, spot.zhParts.join("")]) {
      assert.equal(searchBuildings(places, label)[0]?.id, spot.id, label);
    }
  }
});
test("addresses, common names, departments and empty results", () => {
  for (const [query, name] of [
    ["50", "Bascom Hall"], ["0050", "Bascom Hall"], ["bAsCoM", "Bascom Hall"], ["CS", "Computer Sciences"],
    ["计算机楼", "Computer Sciences"], ["College Library", "Helen C. White Hall"],
  ]) assert.equal(searchBuildings(places, query)[0].name, name);
  assert.ok(searchBuildings(places, "600 Park").some(row => row.name === "Helen C. White Hall"));
  assert.ok(searchBuildings(places, "Biostatistics and Medical Informatics").some(row => row.name === "Morgridge Hall"));
  assert.deepEqual(searchBuildings(places, "no-such-uw-building-987654"), []);
});
test("nearby available garages lead, and walking directions start at the garage", () => {
  const dest = places.find(place => place.name === "Bascom Hall")!;
  const rows = [1, 0, 2].map((available, index) => ({
    source: "campus" as const, stale: false,
    garage: { ...CITY_GARAGE, id: String(index), available,
      coordinates: [dest.point[0] + [0.02, 0, 0.002][index], dest.point[1]] as const },
  }));
  assert.deepEqual(rankGarages(rows, dest.point, Date.now()).map(row => row.garage.id), ["2", "0", "1"]);
  const link = new URL(walkingUrl(CITY_GARAGE.coordinates, dest.point));
  assert.equal(link.searchParams.get("travelmode"), "walking");
  assert.equal(link.searchParams.get("destination"), `${dest.point[1]},${dest.point[0]}`);
  assert.equal(link.searchParams.get("origin"), `${CITY_GARAGE.coordinates[1]},${CITY_GARAGE.coordinates[0]}`);
});
test("outdated snapshots and failed refreshes cannot recommend parking", () => {
  const now = Date.now();
  const feed: Feed = { checkedAt: new Date(now - 16 * 60_000).toISOString(), publishedAt: null, garages: [] };
  assert.ok(isStale("campus", feed, false, now));
  assert.ok(isStale("city", feed, false, now));
  feed.checkedAt = new Date(now).toISOString();
  assert.ok(isStale("campus", feed, true, now));
  assert.equal(isStale("campus", feed, false, now), false);
});
