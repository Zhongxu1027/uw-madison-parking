import type { Coordinates } from "../parking.ts";

// Local tangent plane in metres. North is up, and SVG/canvas y increases south.
export type Point = [x: number, y: number];
export function project([lon, lat]: Coordinates): Point {
  return [(lon + 89.415) * 81_224, (43.075 - lat) * 111_195];
}

export const mapBounds = { left: -3150, top: -2390, right: 3100, bottom: 2490 };
export type Layer = "water" | "green" | "wood" | "pitch" | "parking" | "buildings" |
  "houses" | "rail" | "service" | "street" | "avenue" | "highway" | "trail";
export type WalkNode = [x: number, y: number, ...links: number[]];
export type StreetLabel = [name: string, x: number, y: number, angle: number, rank: number];
export interface CampusMapData {
  date: string;
  layers: Record<Layer, string>;
  labels: StreetLabel[];
  // Each undirected edge is stored once, referencing the other node by its array index.
  walk: WalkNode[];
}

export function distance(a: readonly number[], b: readonly number[]) {
  return Math.hypot(a[0] - b[0], a[1] - b[1]);
}
