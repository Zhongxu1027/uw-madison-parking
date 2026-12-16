import type { Language } from "./language.ts";
import { CITY_GARAGE, type Garage } from "./parking.ts";

// UW Transportation Services and City of Madison facility directories, reviewed
// Dec 15, 2026. Counts in the parking feeds do not represent available chargers.
export const CONSTRUCTION_URL = "https://transportation.wisc.edu/construction/";
export const CLEARANCE_URL = "https://transportation.wisc.edu/parking-lots/lot-clearance-info/";
export const CHARGING_URL = "https://transportation.wisc.edu/parking-lots/#evcharge";
const visitorCharging = new Set(["7", "17", "20", "29", "36", "46", "67", "76", "83"]);

export function hasCharging(garage: Garage) {
  return visitorCharging.has(garage.lot ?? "");
}

export function accessAdvisory(lot: string | null, arrivalDate: string):
  "picnicClosed" | "engineeringDetour" | "graingerDetour" | null {
  if (lot === "130") return "picnicClosed";
  if (lot === "17" && arrivalDate <= "2026-12-31") return "engineeringDetour";
  if (lot === "7" && arrivalDate <= "2027-12-31") return "graingerDetour";
  return null;
}

// Heights in inches. Some entrances and floors have more than one posted limit.
// Keep individual restrictions visible instead of inferring a garage-wide maximum.
type Section = [english: string, chinese: string, ...inches: number[]];
const entrance = (inches: number): Section => ["Entrance", "入口", inches];
const heights: Record<string, Section[]> = {
  "6": [["Upper level", "上层", 98, 80, 71], ["Lower level", "下层", 80, 71]],
  "7": [["Brooks St entry", "Brooks St 入口", 114], ["Lower level", "下层", 84]],
  "15": [entrance(100)],
  "17": [["North entrance", "北入口", 84], ["East entrance", "东入口", 98]],
  "20": [entrance(84)],
  "27": [entrance(105)],
  "29": [["Street level", "街道层", 108], ["Levels 2–4", "2–4 层", 96]],
  "36": [entrance(98), ["Inside ramp", "车库内", 84]],
  "46": [entrance(84)],
  "67": [["Entry & level 1", "入口及 1 层", 100], ["Levels 2–4", "2–4 层", 88]],
  "75": [entrance(80)],
  "76": [entrance(98)],
  "80": [entrance(98)],
  "83": [["Level 1", "1 层", 98], ["Level 2", "2 层", 84]],
  [CITY_GARAGE.id]: [
    ["Lake St entry", "Lake St 入口", 98], ["Level P3", "P3 层", 84],
    ["Frances St & crossover", "Frances St 及连接通道", 81], ["Six P6 spaces", "P6 层的 6 个车位", 79],
  ],
};

export function clearances(garage: Garage, language: Language) {
  const sections = heights[garage.lot ?? garage.id] ?? [];
  return sections.map(([en, zh, ...limits]) => ({
    label: language === "en" ? en : zh,
    limits: limits.map(value => Math.floor(value / 12) + "′ " + value % 12 + "″").join(" · "),
  }));
}
