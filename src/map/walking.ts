import type { Coordinates, Garage } from "../parking.ts";
import { distance, project, type Point, type WalkNode } from "./geometry.ts";

export interface Walk {
  metres: number;
  path: Point[];
}

type Edge = { to: number; length: number };
const cache = new WeakMap<WalkNode[], Edge[][]>();

function network(nodes: WalkNode[]) {
  const stored = cache.get(nodes);
  if (stored) return stored;
  const links: Edge[][] = nodes.map(() => []);
  nodes.forEach((from, i) => {
    for (let j = 2; j < from.length; j++) {
      const to = from[j];
      const length = distance(from, nodes[to]);
      links[i].push({ to, length });
      links[to].push({ to: i, length });
    }
  });
  cache.set(nodes, links);
  return links;
}

// Directory coordinates can be inside a building. Consider several nearby paths
// instead of committing to the wrong side of a large building or parking ramp.
function entrances(point: Point, nodes: WalkNode[]) {
  let nearest = 110;
  const matches: Edge[] = [];
  for (let i = 0; i < nodes.length; i++) {
    const dx = nodes[i][0] - point[0], dy = nodes[i][1] - point[1];
    if (Math.abs(dx) > nearest + 12 || Math.abs(dy) > nearest + 12) continue;
    const length = Math.hypot(dx, dy);
    if (length <= nearest + 12) {
      nearest = Math.min(nearest, length);
      matches.push({ to: i, length });
    }
  }
  return matches.filter(m => m.length <= Math.min(nearest + 12, 110));
}

// One shortest-path tree serves every garage, including after a live count update.
// Revisit a node only when its shortest known distance improves.
export function walkingRoutes(nodes: WalkNode[], target: Coordinates, garages: Garage[]) {
  const routes = new Map<string, Walk>();
  const end = project(target);
  const starts = entrances(end, nodes);
  if (!starts.length) return routes;
  const links = network(nodes);
  const costs = new Float64Array(nodes.length).fill(Infinity);
  const towards = new Int32Array(nodes.length).fill(-1);
  const pending = new Uint8Array(nodes.length);
  const queue: number[] = [];
  function relax(index: number, cost: number, next: number) {
    if (cost >= costs[index]) return;
    costs[index] = cost;
    towards[index] = next;
    if (!pending[index]) {
      queue.push(index);
      pending[index] = 1;
    }
  }
  for (const start of starts) relax(start.to, start.length, -1);
  for (let i = 0; i < queue.length; i++) {
    const current = queue[i];
    pending[current] = 0;
    for (const edge of links[current]) relax(edge.to, costs[current] + edge.length, current);
  }

  for (const garage of garages) {
    const origin = project(garage.coordinates);
    const direct = distance(origin, end);
    if (direct < 35) continue;
    let best = Infinity, via = -1;
    for (const option of entrances(origin, nodes)) {
      const cost = costs[option.to] + option.length;
      if (cost < best) { best = cost; via = option.to; }
    }
    // Avoid giving a misleading route for an isolated or poorly mapped entrance.
    if (via === -1 || best > direct * 2.5 + 120) continue;
    const path: Point[] = [];
    for (let i = via; i !== -1; i = towards[i]) path.push([nodes[i][0], nodes[i][1]]);
    routes.set(garage.id, { metres: Math.round(best), path });
  }
  return routes;
}
