/**
 * Derive a compact distance table from an offline pedestrian path export.
 * © OpenStreetMap contributors, ODbL 1.0. See README for the query.
 */
import { readFileSync, writeFileSync } from "node:fs";
import type { Building } from "../src/buildings.ts";
import { CITY_GARAGE, type Coordinates, type Garage } from "../src/parking.ts";

type Way = {
  type: string;
  tags: Record<string, string>;
  nodes: number[];
  geometry: { lat: number; lon: number }[];
};
type Vertex = { x: number; y: number; links: Set<Vertex> };
type Access = { node: Vertex; distance: number };

if (!process.argv[2]) throw new Error("Supply an Overpass JSON export as the first argument.");
const input: { elements: Way[]; osm3s: { timestamp_osm_base: string } } = JSON.parse(readFileSync(process.argv[2], "utf8"));
const garages: Garage[] = JSON.parse(readFileSync(new URL("../src/data/garages.json", import.meta.url), "utf8"));
garages.push(CITY_GARAGE);
const buildings: Building[] = JSON.parse(readFileSync(new URL("../src/data/buildings.json", import.meta.url), "utf8"));

// Local distances in metres near UW–Madison.
function point([lon, lat]: Coordinates) {
  return { x: (lon + 89.415) * 81_224, y: (lat - 43.075) * 111_195 };
}
function length(a: ReturnType<typeof point>, b: ReturnType<typeof point>) {
  return Math.hypot(a.x - b.x, a.y - b.y);
}

const vertices = new Map<number, Vertex>();
for (const way of input.elements) {
  if (way.type !== "way" || !way.tags) continue;
  const { foot, area, indoor, access, highway, construction } = way.tags;
  if (!["path", "footway", "cycleway", "steps", "pedestrian"].includes(highway) ||
      area === "yes" || indoor === "yes" || construction || ["private", "no", "customers"].includes(access) ||
      ["no", "private"].includes(foot) || (highway === "cycleway" && !["yes", "designated", "permissive"].includes(foot))) continue;
  let previous: Vertex | undefined;
  for (const [i, id] of way.nodes.entries()) {
    if (!vertices.has(id)) {
      const { lon, lat } = way.geometry[i];
      vertices.set(id, { ...point([lon, lat]), links: new Set() });
    }
    const node = vertices.get(id)!;
    if (previous) {
      previous.links.add(node);
      node.links.add(previous);
    }
    previous = node;
  }
}

// Use the main connected network so isolated sidewalks cannot strand an entrance.
const seen = new Set<Vertex>();
let network = new Set<Vertex>();
for (const vertex of vertices.values()) {
  if (seen.has(vertex)) continue;
  const component = new Set([vertex]);
  for (const node of component) {
    seen.add(node);
    for (const next of node.links) component.add(next);
  }
  if (component.size > network.size) network = component;
}
if (network.size < 6000) throw new Error("Incomplete campus pedestrian network");

// Directory coordinates can be inside a building. Allow nearby paths on several sides.
function entrances(coordinates: Coordinates) {
  const target = point(coordinates);
  const matches: Access[] = [];
  let nearest = 110;
  for (const node of network) {
    if (Math.abs(node.x - target.x) > nearest + 12 || Math.abs(node.y - target.y) > nearest + 12) continue;
    const distance = length(node, target);
    if (distance <= nearest + 12) {
      nearest = Math.min(nearest, distance);
      matches.push({ node, distance });
    }
  }
  return matches.filter(match => match.distance <= Math.min(nearest + 12, 110));
}

// The network is undirected, so one shortest-path pass per garage covers every building.
const destinations = buildings.map(building => entrances(building.point));
const metres = Object.fromEntries(buildings.map(building => [building.id, [] as (number | null)[]]));
for (const garage of garages) {
  const costs = new Map<Vertex, number>();
  const pending = new Set<Vertex>();
  function relax(node: Vertex, cost: number) {
    if (cost >= (costs.get(node) ?? Infinity)) return;
    costs.set(node, cost);
    pending.add(node);
  }
  for (const { node, distance } of entrances(garage.coordinates)) relax(node, distance);
  for (const node of pending) {
    pending.delete(node);
    for (const next of node.links) relax(next, costs.get(node)! + length(node, next));
  }
  buildings.forEach((building, i) => {
    const direct = length(point(garage.coordinates), point(building.point));
    const best = Math.min(...destinations[i].map(({ node, distance }) => (costs.get(node) ?? Infinity) + distance));
    // Leave uncertain connections blank so the UI labels the fallback estimate.
    metres[building.id].push(direct < 35 || best > direct * 2.5 + 120 ? null : Math.round(best));
  });
}
const data = { date: input.osm3s.timestamp_osm_base.slice(0, 10), garageIds: garages.map(garage => garage.id), metres };
writeFileSync(new URL("../src/data/walk-distances.json", import.meta.url), JSON.stringify(data) + "\n");
console.log(buildings.length, "buildings ×", garages.length, "garages,", JSON.stringify(data).length, "bytes");
