import { writeFile } from "node:fs/promises";
import type { Building } from "../src/buildings.ts";

const url = "https://www.map.wisc.edu/api/v1/buildings";
const response = await fetch(url, { signal: AbortSignal.timeout(30_000) });
if (!response.ok) throw new Error(`UW campus map returned ${response.status}`);

type MapObject = {
  object_type: string; building_number: string; name: string; street_address: string | null;
  lnglat: [number, number]; departments: { name: string }[];
};

const rows: MapObject[] = await response.json();
const buildings: Building[] = rows.filter(row => ["building", "building_partial"].includes(row.object_type))
  .map(row => {
    if (!row.building_number || !row.name || !Array.isArray(row.lnglat) || row.lnglat.length !== 2 ||
      !row.lnglat.every(Number.isFinite) || Math.abs(row.lnglat[0]) > 180 || Math.abs(row.lnglat[1]) > 90) {
      throw new Error("The UW directory includes a building without a valid identifier, name or location");
    }
    return { id: row.building_number, name: row.name, address: row.street_address ?? "",
      point: row.lnglat, departments: (row.departments ?? []).map(dept => dept.name).filter(Boolean) };
  }).sort((a, b) => a.name.localeCompare(b.name, "en"));
if (buildings.length < 150 || new Set(buildings.map(row => row.id)).size !== buildings.length) {
  throw new Error("Incomplete UW building directory");
}
await writeFile(new URL("../src/data/buildings.json", import.meta.url), JSON.stringify(buildings, null, 2) + "\n");
console.log(`Loaded ${buildings.length} buildings from UW–Madison.`);
