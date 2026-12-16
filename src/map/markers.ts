import { project, type Point } from "./geometry.ts";
import { inBounds, overlaps, placePins, screen, type Box, type Pin, type Size, type View } from "./layout.ts";
import type { Building } from "../buildings.ts";
import { formatCost } from "../visitor-rates.ts";
import type { Language } from "../language.ts";
import type { PlannedRow } from "../planner.ts";

export type Metric = "spaces" | "price";
export const tones = {
  available: "open", limited: "warning", full: "full", restricted: "restricted", old: "unknown", unknown: "unknown",
};

const landmarks = [
  ["0008", "Memorial Union", "building"],
  ["0022", "Camp Randall\nStadium", "stadium"],
  ["1400", "UW Hospital", "hospital"],
  ["0050", "Bascom Hall", "building"],
  ["0225", "Kohl Center", "stadium"],
  ["0088", "Union South", "building"],
  ["0081", "Bakke Center", "stadium"],
  ["0018", "College Library", "library"],
  ["0408", "Engineering Hall", "building"],
  ["0155", "Computer Sciences", "building"],
  ["0524", "Chazen Museum", "building"],
  ["0038", "Nielsen Tennis\nStadium", "stadium"],
  ["0079", "Steenbock Library", "library"],
  ["0215", "Morgridge Hall", "building"],
  ["1480", "Health Sciences\nLearning Center", "building"],
  ["0510", "Washburn\nObservatory", "building"],
  ["0015", "Memorial Library", "library"],
  ["0026", "The Nick", "stadium"],
  ["0140", "Grainger Hall", "building"],
  ["0106", "Babcock Hall", "building"],
  ["0459", "Waisman Center", "building"],
  ["0450", "Medical Sciences", "building"],
  ["0047", "Chemistry", "building"],
  ["0020", "Red Gym", "building"],
] as const;

export function markerText(row: PlannedRow, metric: Metric, language: Language, predicted: boolean) {
  if (row.status === "restricted") return "×";
  if (metric === "price") return formatCost(row.estimate.cents, language);
  if (row.count === null) return "–";
  return (predicted ? "~" : "") + row.count.toLocaleString(language);
}

// At phone scale a few adjacent garages would cover one another. Merge only
// neighbours that are close on screen, keeping an active route's endpoint visible.
function groupNearby(markers: Pin[], separate: Set<string | undefined>) {
  const groups: Pin[][] = [];
  for (const item of [...markers].sort((a, b) => a.point[0] - b.point[0] || a.id.localeCompare(b.id))) {
    const group = separate.has(item.id) ? null : groups.find(list => list.every(other =>
      !separate.has(other.id) && Math.hypot((item.point[0] - other.point[0]) / 1.3, item.point[1] - other.point[1]) < 37));
    if (group) group.push(item);
    else groups.push([item]);
  }
  return groups;
}

export function mapLayout(size: Size, view: View, rows: PlannedRow[], destination: Building | null, buildings: Building[],
  language: Language, metric: Metric, predicted: boolean, active?: string, parked?: string, returning = false) {
  const { width, height } = size;
  const small = width < 570 || height < 415;
  const controls: Box[] = [
    { x: 10, y: 10, width: small ? 160 : 211, height: small ? 45 : 64 },
    { x: width - (small ? 54 : 78), y: 10, width: 59, height: small ? 47 : 64 },
    { x: width - 68, y: height - (small ? 143 : 236), width: 68, height: small ? 143 : 236 },
    { x: 0, y: height - (small ? 20 : 97), width: small ? width : 365, height: 97 },
  ];
  const toScreen = (point: Point) => screen(point, view, size);
  const target = destination ? toScreen(project(destination.point)) : null;
  if (target) controls.push({ x: target[0] - 20, y: target[1] - 46, width: 40, height: 50 });

  const markers = rows.map(row => {
    const text = markerText(row, metric, language, predicted);
    return { id: row.garage.id, point: toScreen(project(row.garage.coordinates)),
      width: returning ? (small ? 37 : 46) :
        Math.max(small ? 32 : 46, (small ? 16 : 24) + text.length * (small ? 7 : 9) + (metric === "price" ? 6 : 0)) +
          (parked === row.garage.id ? 18 : 0),
      height: small ? 26 : 34 };
  });
  const grouped = small && view.scale < .22 ? groupNearby(markers, new Set([active, parked])) : markers.map(pin => [pin]);
  const groups = new Map<string, string[]>();
  const items = grouped.map<Pin>(group => {
    if (group.length === 1) return group[0];
    const id = group.map(m => m.id).join("+");
    groups.set(id, group.map(m => m.id));
    return { id, width: 51, height: 28, point: [
      group.reduce((n, m) => n + m.point[0], 0) / group.length,
      group.reduce((n, m) => n + m.point[1], 0) / group.length,
    ] };
  });
  const pins = placePins(items, size, controls);
  const occupied: Box[] = [...controls, ...pins];
  const labels = [];
  for (const [index, [id, name, type]] of landmarks.entries()) {
    if (id === destination?.id || (view.scale < .18 && index >= 5) ||
        (view.scale < .32 && index >= 12) || (view.scale < .55 && index >= 17)) continue;
    const building = buildings.find(place => place.id === id);
    if (!building) continue;
    const [x, y] = toScreen(project(building.point));
    const lines = name.split("\n");
    const w = Math.max(...lines.map(line => line.length)) * (small ? 6 : 7) + 8;
    const h = (small ? 12 : 15) * lines.length + (small ? 6 : 26);
    const gap = small ? 5 : 7;
    for (const [dx, dy] of [[0, 0], [0, -h * .65], [0, h * .53], [w * .5, 0], [-w * .5, 0],
      [0, h * .95], [0, -h * 1.48], [-w * .48, -h * 1.12], [w * .45, h * .68]]) {
      const box = { x: x - w / 2 + dx, y: y - h / 2 + dy, width: w, height: h };
      if (!inBounds(box, size, 12) || occupied.some(other => overlaps(box, other, gap))) continue;
      labels.push({ building, name, type, box });
      occupied.push(box);
      break;
    }
  }

  return { pins, groups, occupied, labels, target, small };
}
