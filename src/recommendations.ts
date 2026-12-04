import type { Garage, rankGarages } from "./parking.ts";
import type { Language } from "./language.ts";
import { visitorRate, type madisonRateTime, type UnitRate } from "./visitor-rates.ts";

type RankedRow = ReturnType<typeof rankGarages>[number];
type RateTime = ReturnType<typeof madisonRateTime>;

export function compareUnitRates(a: UnitRate, b: UnitRate) {
  return a.cents * b.minutes - b.cents * a.minutes;
}

export function recommendParking(rows: readonly RankedRow[], rateTime: RateTime, language: Language) {
  // Start with the common tie-break order. Only a strictly better metric displaces a winner.
  const eligible = rows.flatMap(({ garage, source, recommended, distance }) =>
    recommended && distance !== null ? [{ garage, source, distance, spaces: garage.available! }] : []
  ).sort((a, b) => a.distance - b.distance || a.garage.id.localeCompare(b.garage.id, "en"));

  const closest = eligible.at(0);
  let mostSpaces: typeof closest;
  let lowestRate: { garage: Garage; price: string; unitRate: UnitRate } | undefined;
  for (const row of eligible) {
    if (!mostSpaces || row.spaces > mostSpaces.spaces) mostSpaces = row;
    const { confirmedRate, price } = visitorRate(row.garage, row.source, rateTime, language);
    if (confirmedRate && (!lowestRate || compareUnitRates(confirmedRate, lowestRate.unitRate) < 0)) {
      lowestRate = { garage: row.garage, price, unitRate: confirmedRate };
    }
  }
  return { closest, mostSpaces, lowestRate };
}
