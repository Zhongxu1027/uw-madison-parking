import type { Coordinates } from "./parking.ts";

export type Building = {
  id: string;
  name: string;
  address: string;
  point: Coordinates;
  departments: string[];
};

export type Shortcut = { id: string; en: string; zhParts: string[]; zhLabel?: string; inside?: boolean };
export const popularDestinations: Shortcut[] = [
  { id: "0008", en: "Memorial Union", zhLabel: "Memorial Union (MU)", zhParts: ["纪念联盟"] },
  { id: "0088", en: "Union South", zhParts: ["南联盟"] },
  { id: "0018", en: "College Library", zhParts: ["学院", "图书馆"], inside: true },
  { id: "0050", en: "Bascom Hall", zhParts: ["巴斯科姆", "楼"] },
  { id: "0215", en: "Morgridge Hall", zhParts: ["莫格里奇", "楼"] },
  { id: "0081", en: "Bakke Center", zhParts: ["巴克", "健身中心"] },
  { id: "0022", en: "Camp Randall", zhParts: ["兰德尔", "球场"] },
  { id: "0225", en: "Kohl Center", zhParts: ["科尔中心"] },
];

const aliases: Record<string, string[]> = {
  "0155": ["CS", "计算机楼"],
  "0215": ["CDIS", "计算机与信息科学楼"],
  "0015": ["纪念图书馆"],
  "0008": ["MU"],
  "0026": ["The Nick"],
  "0408": ["工程楼"],
  "0140": ["商学院"],
  "0047": ["化学楼"],
};

for (const place of popularDestinations) {
  aliases[place.id] = [...(aliases[place.id] ?? []), place.en, place.zhLabel ?? place.en, place.zhParts.join("")];
}

function normalize(text: string) {
  return text.normalize("NFKD").toLowerCase().replace(/\p{M}/gu, "")
    .replace(/['’]/g, "").replace(/[^\p{L}\p{N}]+/gu, " ").trim();
}

export function searchBuildings(buildings: Building[], query: string) {
  const term = normalize(query);
  if (!term) return buildings;
  const words = term.split(" ");
  const results = [];
  for (const building of buildings) {
    const name = normalize(building.name);
    const id = building.id.toLowerCase();
    const nicknames = (aliases[building.id] ?? []).map(normalize);
    const index = [name, id, normalize(building.address), ...nicknames, ...building.departments.map(normalize)].join(" ");
    const exact = term === name || term === id || term === id.replace(/^0+/, "") || nicknames.includes(term);
    if (!exact && !words.every(word => index.includes(word))) continue;
    const rank = exact ? 0 : name.startsWith(term) ? 1 : words.every(word => name.includes(word)) ? 2 : 3;
    results.push({ building, rank });
  }
  return results.sort((a, b) => a.rank - b.rank || a.building.name.localeCompare(b.building.name, "en"))
    .map(result => result.building);
}

export function walkingUrl(origin: Coordinates, destination: Coordinates) {
  const query = new URLSearchParams({
    api: "1", origin: `${origin[1]},${origin[0]}`, destination: `${destination[1]},${destination[0]}`, travelmode: "walking",
  });
  return `https://www.google.com/maps/dir/?${query}`;
}
