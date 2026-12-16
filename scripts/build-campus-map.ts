/**
 * Offline, one-off cartography step. See README for the Overpass export query.
 * © OpenStreetMap contributors, ODbL 1.0. No map service is called at runtime.
 */
import { readFileSync, writeFileSync } from "node:fs";
import { distance, project, type CampusMapData, type Layer, type Point, type StreetLabel, type WalkNode } from "../src/map/geometry.ts";

type Geometry = { lat: number; lon: number }[];
type Way = {
  id: number;
  type: "way" | "relation";
  tags: Record<string, string>;
  geometry: Geometry;
  nodes: number[];
  members?: { geometry: Geometry; role: string }[];
};
if (!process.argv[2]) throw new Error("Supply an Overpass JSON export as the first argument.");
type Export = { elements: Way[]; osm3s: { timestamp_osm_base: string } };
const input: Export = JSON.parse(readFileSync(process.argv[2], "utf8"));
// On a portrait screen the full east-west campus view extends well south
// of campus. Include a lightweight overview without changing pedestrian paths.
if (process.argv[3]) {
  const context: Export = JSON.parse(readFileSync(process.argv[3], "utf8"));
  const known = new Set(input.elements.map(item => item.type + item.id));
  for (const item of context.elements) {
    if (!known.has(item.type + item.id)) input.elements.push(item);
  }
}
const layers: CampusMapData["layers"] = {
  green: "", wood: "", pitch: "", water: "", buildings: "", houses: "", parking: "",
  service: "", rail: "", street: "", avenue: "", highway: "", trail: "",
};
const streets = new Map<string, { rank: number; parts: Point[][] }>();
const nodes = new Map<number, { point: Point; links: Set<number> }>();

function position({ lon, lat }: Geometry[number]): Point {
  const [x, y] = project([lon, lat]);
  return [Math.round(x), Math.round(y)];
}

// Join ways that share endpoints, including reversed segments along lake shores.
function join(parts: Point[][]) {
  const result: Point[][] = [];
  while (parts.length) {
    const path = parts.pop()!;
    for (;;) {
      const end = path.at(-1)!;
      const start = path[0];
      if (!distance(start, end)) break;
      const i = parts.findIndex(p => !distance(p[0], end) || !distance(p.at(-1)!, end) ||
        !distance(p[0], start) || !distance(p.at(-1)!, start));
      if (i < 0) break;
      const [next] = parts.splice(i, 1);
      if (!distance(next[0], end)) path.push(...next.slice(1));
      else if (!distance(next.at(-1)!, end)) path.push(...next.reverse().slice(1));
      else if (!distance(next.at(-1)!, start)) path.unshift(...next.slice(0, -1));
      else path.unshift(...next.reverse().slice(0, -1));
    }
    result.push(path);
  }
  return result;
}

// Drop points closer than the map's resolution to their neighbouring segment.
function simplify(path: Point[], tolerance: number): Point[] {
  if (path.length <= 2) return path;
  const [x, y] = path[0];
  const dx = path.at(-1)![0] - x, dy = path.at(-1)![1] - y;
  let farthest = -1, max = tolerance;
  for (let i = 1; i < path.length - 1; i++) {
    const ax = path[i][0] - x, ay = path[i][1] - y;
    const t = Math.max(0, Math.min(1, (ax * dx + ay * dy) / (dx * dx + dy * dy || 1)));
    const d = Math.hypot(ax - t * dx, ay - t * dy);
    if (d > max) { max = d; farthest = i; }
  }
  return farthest < 0 ? [path[0], path.at(-1)!] :
    [...simplify(path.slice(0, farthest + 1), tolerance).slice(0, -1), ...simplify(path.slice(farthest), tolerance)];
}

function polygon(layer: Layer, points: Point[], inner = false) {
  const path = simplify(points, layer === "water" ? 1.2 : 1.6);
  if (path.length < 4 || distance(path[0], path.at(-1)!)) return;
  const area = path.slice(1).reduce((n, [x, y], i) => n + path[i][0] * y - x * path[i][1], 0) / 2;
  if (Math.abs(area) < 80) return;
  if ((area < 0) !== inner) path.reverse();
  layers[layer] += "M" + path.slice(0, -1).join(" ") + "Z";
}

function addPath(way: Way, points: Point[]) {
  const { foot, area, indoor, access, highway, construction } = way.tags;
  if (area === "yes" || indoor === "yes" || construction || ["private", "no", "customers"].includes(access) ||
      ["no", "private"].includes(foot) || (highway === "cycleway" && !["yes", "designated", "permissive"].includes(foot))) return;
  for (let i = 0; i < points.length; i++) {
    const [x, y] = points[i];
    if (x < -2790 || x > 2200 || y > 2050 || y < -1930) continue;
    const id = way.nodes[i], previous = way.nodes[i - 1];
    if (!nodes.has(id)) nodes.set(id, { point: points[i], links: new Set() });
    if (nodes.has(previous)) {
      nodes.get(id)!.links.add(previous);
      nodes.get(previous)!.links.add(id);
    }
  }
}

for (const way of input.elements) {
  const t = way.tags;
  if (way.type === "relation") {
    if (t.natural !== "water") continue;
    for (const role of ["outer", "inner"]) {
      const parts = way.members!.filter(m => m.geometry?.length && m.role === role).map(m => m.geometry.map(position));
      for (const path of join(parts)) polygon("water", path, role === "inner");
    }
    continue;
  }
  const points = way.geometry.map(position);
  const draw = (layer: Layer) => { layers[layer] += "M" + simplify(points, 1.3).join(" "); };
  if (t.highway) {
    if (["path", "footway", "cycleway", "steps", "pedestrian"].includes(t.highway)) {
      addPath(way, points);
      if (t.highway === "path" || t.highway === "cycleway" || t.name === "Howard Temin Lakeshore Path") draw("trail");
      continue;
    }
    if (t.highway === "service") {
      if (!["driveway", "parking_aisle"].includes(t.service)) draw("service");
      continue;
    }
    if (!/^(motorway|trunk|primary|secondary|tertiary|unclassified|residential|living_street)/.test(t.highway)) continue;
    const rank = /^(motorway|trunk|primary|secondary)/.test(t.highway) ? 0 : t.highway.startsWith("tertiary") ? 1 : 2;
    draw(rank === 0 ? "highway" : rank === 1 ? "avenue" : "street");
    if (t.name) {
      const line = streets.get(t.name) ?? { rank, parts: [] };
      line.rank = Math.min(line.rank, rank);
      line.parts.push(points);
      streets.set(t.name, line);
    }
  } else if (t.railway === "rail") draw("rail");
  else if (t.building && t.building !== "no") {
    polygon(["house", "garage", "shed", "detached", "residential", "apartments"].includes(t.building) ?
      "houses" : "buildings", points);
  } else if (t.natural === "water") polygon("water", points);
  else if (t.amenity === "parking") polygon("parking", points);
  else if (t.leisure === "pitch") polygon("pitch", points);
  else if (t.natural === "wood" || t.landuse === "forest" || t.leisure === "nature_reserve") polygon("wood", points);
  else if (t.leisure || t.landuse || t.natural) polygon("green", points);
}

// Generate road name anchors on straight sections. The renderer chooses which labels fit.
const labels: StreetLabel[] = [];
for (const [full, { rank, parts }] of streets) {
  const name = full.replace(/^(North|South|East|West) /, x => x[0] + " ")
    .replace("Street", "St").replace("Avenue", "Ave").replace("Drive", "Dr")
    .replace("Boulevard", "Blvd").replace("Road", "Rd").replace("Place", "Pl");
  for (const path of join(parts)) {
    const line = simplify(path, 12);
    for (let i = 1; i < line.length; i++) {
      const [x, y] = line[i - 1], dx = line[i][0] - x, dy = line[i][1] - y;
      const length = Math.hypot(dx, dy);
      if (length < 85) continue;
      const count = Math.ceil(length / 420);
      const angle = Math.round(Math.atan(dy / dx) * 180 / Math.PI);
      for (let j = 0; j < count; j++) {
        const u = (j + .5) / count;
        labels.push([name, Math.round(x + dx * u), Math.round(y + dy * u), angle, rank]);
      }
    }
  }
}
labels.sort((a, b) => a[4] - b[4]);

// Route on the main connected pedestrian network, never across disconnected sidewalks.
const seen = new Set<number>();
let main = new Set<number>();
for (const id of nodes.keys()) {
  if (seen.has(id)) continue;
  const group = new Set([id]);
  for (const n of group) {
    seen.add(n);
    for (const next of nodes.get(n)!.links) group.add(next);
  }
  if (group.size > main.size) main = group;
}

// Collapse degree-two vertices where the path remains straight.
for (const id of main) {
  const { point, links } = nodes.get(id)!;
  if (links.size !== 2) continue;
  const [a, b] = links;
  const start = nodes.get(a)!, end = nodes.get(b)!;
  if (distance(start.point, end.point) > 22 || simplify([start.point, point, end.point], .85).length > 2) continue;
  start.links.delete(id);
  end.links.delete(id);
  start.links.add(b);
  end.links.add(a);
  main.delete(id);
}
const index = new Map(Array.from(main, (id, i) => [id, i]));
const walk: WalkNode[] = Array.from(main, (id, i) => {
  const { point, links } = nodes.get(id)!;
  return [point[0], point[1], ...Array.from(links, next => index.get(next)!).filter(n => n > i)];
});
if (walk.length < 6000 || layers.water.length < 4000 || !labels.length) throw new Error("Incomplete campus extract");
const data: CampusMapData = { date: input.osm3s.timestamp_osm_base.slice(0, 10), layers, labels, walk };
writeFileSync(new URL("../src/data/campus-map.json", import.meta.url), JSON.stringify(data) + "\n");
console.log(walk.length, "pedestrian nodes,", labels.length, "road labels,", JSON.stringify(data).length, "bytes");
