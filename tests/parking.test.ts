import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import { popularDestinations, searchBuildings, walkingUrl, type Building } from "../src/buildings.ts";
import { CITY_GARAGE, isStale, rankGarages, type Feed, type Garage } from "../src/parking.ts";
import { parseCampus } from "../scripts/parking-feeds.ts";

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

test("University Hospital shows Lot 75 among the first three even without a live count", () => {
  const [hospital] = searchBuildings(places, "University Hospital");
  const garages: Garage[] = JSON.parse(readFileSync(new URL("../src/data/garages.json", import.meta.url), "utf8"));
  const rows = garages.map(garage => ({ source: "campus" as const, stale: false,
    garage: { ...garage, available: ["75", "130"].includes(garage.lot!) ? null : 22 } }));
  const ranked = rankGarages(rows, hospital.point, Date.parse("2026-12-01T12:00:00-06:00"));
  assert.ok(ranked.slice(0, 3).some(row => row.garage.lot === "75" && row.status === "unknown"));
});

test("only unknowns closer than the nearest open lot move ahead, with full and restricted lots last", () => {
  const now = Date.parse("2026-12-01T23:00:00-06:00");
  function row(id: string, offset: number, available: number | null, stale = false, lot: string | null = null) {
    return { source: "campus" as const, stale, garage: { ...CITY_GARAGE, id, lot, available, coordinates: [offset, 0] as const } };
  }
  const rows = [row("full", 0, 0), row("closed", 1, null, true, "130"), row("outdated", 2, 0, true),
    row("tight", 3, 19), row("missing", 4, null), row("open", 5, 20), row("tie", 3, null)];
  const ranked = rankGarages(rows, [0, 0], now);
  assert.deepEqual(ranked.map(r => r.garage.id), ["outdated", "tight", "open", "tie", "missing", "full", "closed"]);
  assert.deepEqual(ranked.filter(r => r.recommended).map(r => r.status), ["limited", "available"]);
  assert.equal(ranked.at(-1)?.status, "restricted");
  assert.deepEqual(rankGarages(rows.filter(r => r.garage.available !== 19 && r.garage.available !== 20), [0, 0], now)
    .map(r => r.garage.id), ["outdated", "tie", "missing", "full", "closed"]);
});

test("the UW parser preserves null and numeric readings for both lots", () => {
  for (const value of [null, 0, 7]) {
    const features = ["75", "130"].map(lot => ({ properties: { lot, name: `Lot ${lot}`, availability: value },
      geometry: { type: "Point", coordinates: [-89.43, 43.08] } }));
    assert.deepEqual(parseCampus({ type: "FeatureCollection", features }).map(g => [g.lot, g.available]),
      [["75", value], ["130", value]]);
  }
});
