import distances from "./data/walk-distances.json" with { type: "json" };

const table: Record<string, (number | null)[]> = distances.metres;

// Join by stable IDs. Live sources may reorder garages or add new ones.
export function walkingDistances(buildingId?: string) {
  const result = new Map<string, number>();
  if (buildingId && Object.hasOwn(table, buildingId)) {
    table[buildingId].forEach((metres, index) => {
      if (metres !== null) result.set(distances.garageIds[index], metres);
    });
  }
  return result;
}
