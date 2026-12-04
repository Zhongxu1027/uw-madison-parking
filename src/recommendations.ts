import { needsEntryCheck, type Garage, type rankGarages } from "./parking.ts";
import type { Language } from "./language.ts";
import type { Trip } from "./drive-times.ts";
import { visitorRate, madisonRateTime, type UnitRate } from "./visitor-rates.ts";

type RankedRow = ReturnType<typeof rankGarages>[number];
type RateTime = ReturnType<typeof madisonRateTime>;
export type ParkingRecommendation = {
  garage: Garage;
  distance: number;
  spaces: number;
  price: string;
  driveMillis?: number;
  arrivalAt?: number;
  unitRate: UnitRate | null;
};

export function compareUnitRates(a: UnitRate, b: UnitRate) {
  return a.cents * b.minutes - b.cents * a.minutes;
}

export function recommendParking(rows: readonly RankedRow[], rateTime: RateTime, language: Language, trip?: Trip) {
  // Start with the common tie-break order. Only a strictly better metric displaces a winner.
  const eligible = rows.flatMap(({ garage, source, recommended, distance }) => {
    if (!recommended || distance === null) return [];
    const driveMillis = trip?.durations.get(garage.id);
    if (trip && driveMillis === undefined) return [];
    const arrivalAt = trip && driveMillis !== undefined ? trip.departedAt + driveMillis : undefined;
    if (arrivalAt !== undefined && needsEntryCheck(garage, arrivalAt)) return [];
    const local = arrivalAt === undefined ? rateTime : madisonRateTime(arrivalAt);
    const { price, confirmedRate } = visitorRate(garage, source, local, language);
    return [{ garage, distance, driveMillis, arrivalAt, spaces: garage.available!, price, unitRate: confirmedRate }];
  }).sort((a, b) => a.distance - b.distance || a.garage.id.localeCompare(b.garage.id, "en"));

  const closest = eligible.at(0);
  let mostSpaces: typeof closest;
  let lowestRate: (ParkingRecommendation & { unitRate: UnitRate }) | undefined;
  for (const row of eligible) {
    if (!mostSpaces || row.spaces > mostSpaces.spaces) mostSpaces = row;
    if (row.unitRate && (!lowestRate || compareUnitRates(row.unitRate, lowestRate.unitRate) < 0)) {
      lowestRate = { ...row, unitRate: row.unitRate };
    }
  }
  return { closest, mostSpaces, lowestRate };
}
