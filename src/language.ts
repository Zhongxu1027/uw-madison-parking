import { MADISON_TIME_ZONE, type Garage } from "./parking.ts";

export type Language = "en" | "zh-CN";
export const LANGUAGE_KEY = "uw-madison-parking.language";

const en = {
  pageTitle: "Campus parking · UW–Madison",
  description: "Find visitor parking near UW–Madison buildings, check availability, and get directions.",
  brand: "Parking", campusMap: "Campus map", language: "Language",
  section: "Visitor parking", title: "Campus parking",
  intro: "Find a campus building and see which nearby garages have visitor spaces.",
  refresh: "Refresh", refreshing: "Refreshing", refreshNote: "Checks every minute · Madison local time",
  sources: "Data sources and update times", latest: "Latest parking counts",
  campus: "UW campus parking", city: "City garage", checked: "Checked", published: "Published",
  updateFailed: "Update failed", unavailable: "Unavailable", stale: "Out of date", updated: "Updated", loading: "Loading",
  noTime: "No publication time provided", waiting: "Waiting for data",
  search: "Which building are you visiting?", directory: "Building directory",
  placeholder: "Search by building, address, or number", clear: "Clear search and show all garages",
  matches: (n: number) => `${n} ${n === 1 ? "building" : "buildings"}`,
  noMatches: "No buildings found. Try a building name, street, or building number.",
  buildings: "Campus buildings", shortcuts: "Popular destinations", all: "All garages", mapPlace: "View on campus map",
  inside: (building: string) => `in ${building}`,
  asOf: (time: string) => `Updated ${time}`, campusShort: "UW", cityShort: "City",
  near: (name: string) => `Parking near ${name}`, checking: "Checking availability",
  counts: (available: number, total: number) => `${available} with visitor spaces · ${total} ${total === 1 ? "garage" : "garages"}`,
  sortLabel: "How garages are sorted",
  sort: "Open spaces are listed by walking time. Garages without a current count appear first if closer than the nearest confirmed space. Full and entry-restricted garages appear last.",
  campusError: "Campus parking counts are unavailable. ", campusHelp: "View public parking on the campus map",
  cityError: "City parking counts are unavailable. ", cityHelp: "Check the city’s parking page",
  garageList: "Garages and available spaces", lot: (number: string) => `Lot ${number}`, cityLot: "City garage",
  unknown: "No live count", old: "Out of date", full: "Full", restricted: "Entry restricted", available: "Available", limited: "Few spaces left",
  noLive: "No live count. Check the entrance sign.", feedOmission: "The UW feed lists this lot without a space count.",
  addressFallback: "See directions for location", spaceUnit: (count: number): string => count === 1 ? "space" : "spaces",
  openSpaces: (count: number) => `${count.toLocaleString("en-US")} open ${count === 1 ? "space" : "spaces"}`,
  forecastTitle: "Estimated spaces", showTrend: "View trend", hideTrend: "Hide trend",
  inMinutes: (minutes: number) => `In ${minutes} min`,
  estimated: (count: number) => `~${count.toLocaleString("en-US")}`,
  collecting: (days: number, needed: number, weekend: boolean) =>
    `Collecting data · ${days}/${needed} ${weekend ? "weekend days" : "weekdays"}`,
  sampleProgress: (days: number, needed: number) => `${days}/${needed} days`,
  sampleDays: (days: number) => `${days} ${days === 1 ? "day" : "days"}`,
  sampleLabel: "Days compared", forecastRestricted: "No entry",
  trendActual: "Observed", trendEstimate: "Forecast", trendNow: "Now",
  trendRange: "Past 2 hours and next hour", trendExplore: "Explore spaces by time",
  trendWaiting: "The line will appear as more counts arrive.",
  trendMethod: (needed: number) => `Estimates use changes at the same time on at least ${needed} weekdays or weekend days. Events can affect availability.`,
  restriction: "Visitor entry closes at 9 p.m.",
  walkTime: (minutes: number) => `About ${minutes} min on foot (estimated)`,
  currentRate: "Standard visitor rate now", rateSource: "Official rates",
  rules: "Hours & access", official: "Official details", walk: "Walk to building", drive: "Drive to garage",
  walkLabel: (from: string, to: string) => `Walk from ${from} to ${to}`, driveLabel: (name: string) => `Drive to ${name}`,
  hoursFallback: "Check the official parking rules and signs at the entrance for hours.",
  unofficial: "Unofficial tool. Parking data from UW Transportation Services and the City of Madison.",
  minuteFooter: "Both feeds are checked every minute. The city may publish new counts less often. Posted event rates and access restrictions may apply.",
  footer: "Official space estimates are collected about every 5 minutes. See the update times above. Posted event rates and access restrictions may apply.",
  campusHours: "Campus parking hours", cityDetails: "City garage details",
};

const zh: typeof en = {
  pageTitle: "校园停车查询 · UW–Madison",
  description: "搜索 UW–Madison 校园楼宇，查看附近访客车库、空位和导航。",
  brand: "停车查询", campusMap: "校园地图", language: "语言",
  section: "访客停车", title: "校园停车查询", intro: "搜一栋校园楼，找到附近有空位的访客车库。",
  refresh: "立即刷新", refreshing: "正在刷新", refreshNote: "每分钟检查最新数据 · 麦迪逊时间",
  sources: "数据来源和更新时间", latest: "最新车位记录",
  campus: "UW 校园停车", city: "市营车库", checked: "本站获取", published: "市府发布",
  updateFailed: "更新失败", unavailable: "暂时无法获取", stale: "数据较旧", updated: "已更新", loading: "正在读取",
  noTime: "市府未提供发布时间", waiting: "等待官方数据",
  search: "你要去哪栋楼？", directory: "校园楼宇目录",
  placeholder: "搜索楼名、地址或楼号，如 Bascom Hall", clear: "清除搜索并查看全部车库",
  matches: n => `${n} 栋楼`, noMatches: "没有找到匹配的楼宇。试试英文楼名、街道或楼号。",
  buildings: "校园楼宇", shortcuts: "常用目的地", all: "全部车库", mapPlace: "在校园地图查看",
  inside: building => `位于 ${building}`,
  asOf: time => `${time} 更新`, campusShort: "校内", cityShort: "市营",
  near: name => `${name} 附近的车库`, checking: "正在查询空位",
  counts: (available, total) => `${available} 处有位 · ${total} 处车库`,
  sortLabel: "车库排序说明",
  sort: "有空位的车库按步行时间排序。如果空位未知的车库比最近的有位车库更近，会优先显示。已满或限制入场的排在最后。",
  campusError: "校内车位暂时无法更新。", campusHelp: "在官方校园地图查看公共停车图层",
  cityError: "市营车位暂时无法更新。", cityHelp: "查看市府车位页面",
  garageList: "停车场与空位", lot: number => `${number} 号停车场`, cityLot: "市营车库",
  unknown: "暂无实时数据", old: "数据已过期", full: "已满", restricted: "入场受限", available: "有空位", limited: "空位紧张",
  noLive: "暂无实时数据，以入口标牌为准。", feedOmission: "学校本次发布的数据未列出该停车场的空位数。",
  addressFallback: "查看导航获取位置", spaceUnit: () => "空位", openSpaces: count => `${count.toLocaleString("zh-CN")} 个空位`,
  forecastTitle: "预计空位", showTrend: "查看车位趋势", hideTrend: "收起车位趋势",
  inMinutes: minutes => `${minutes} 分钟后`,
  estimated: count => `约 ${count.toLocaleString("zh-CN")}`,
  collecting: (days, needed, weekend) => `正在积累数据 · ${days}/${needed} 个${weekend ? "周末日" : "工作日"}`,
  sampleProgress: (days, needed) => `${days}/${needed} 天`,
  sampleDays: days => `${days} 天`,
  sampleLabel: "参考天数", forecastRestricted: "入场受限",
  trendActual: "实测", trendEstimate: "预测", trendNow: "现在",
  trendRange: "过去 2 小时与未来 1 小时", trendExplore: "按时间查看空位",
  trendWaiting: "收到更多有效记录后会显示曲线。",
  trendMethod: needed => `根据至少 ${needed} 个工作日或周末日同时段的空位变化估算。大型活动可能影响实际余位。`,
  restriction: "晚 9 点后访客不能入场",
  walkTime: minutes => `步行约 ${minutes} 分钟（估算）`,
  currentRate: "当前访客标准费率", rateSource: "官方费率",
  rules: "时段与入场规则", official: "官方详情", walk: "步行到楼", drive: "驾车到库",
  walkLabel: (from, to) => `从 ${from} 步行至 ${to}`, driveLabel: name => `导航到 ${name}`,
  hoursFallback: "开放时间以官方说明和入口标牌为准。",
  unofficial: "非官方工具，数据来自 UW Transportation Services 和 City of Madison。",
  minuteFooter: "网站每分钟向学校和市政府查询一次车位，市府可能间隔几分钟才发布新数字。活动期间的收费和入场限制以现场标牌为准。",
  footer: "网站约每 5 分钟采集一次官方估算空位，实际更新时间见页面上方。活动期间的收费和入场限制以现场标牌为准。",
  campusHours: "校内停车时间", cityDetails: "市营车库详情",
};

export const copy = { en, "zh-CN": zh };

const timeFormats = Object.fromEntries(Object.keys(copy).map(locale => [
  locale, new Intl.DateTimeFormat(locale, {
    timeZone: MADISON_TIME_ZONE, month: locale === "en" ? "short" : "numeric", day: "numeric",
    hour: "numeric", minute: "2-digit", hour12: locale === "en",
  }),
]));

export function formatMadisonTime(value: string, language: Language) {
  const time = Date.parse(value);
  return Number.isFinite(time) ? timeFormats[language].format(time) : copy[language].unavailable;
}

export function formatDistance(distance: number, language: Language) {
  return copy[language].walkTime(Math.max(1, Math.round(distance * 1.3 / 80)));
}

const cityHoursEn = "Open 24 hours. You can also enter from 400 N. Frances Street.";
const cityHoursZh = "24 小时开放。也可从 400 N. Frances Street 驶入。";

export function formatHours(garage: Garage, language: Language) {
  const hours = garage.hours.trim();
  if (!hours) return copy[language].hoursFallback;
  // Accept the city description in either language so older snapshots still display correctly.
  if (hours === cityHoursZh || hours === cityHoursEn) return language === "en" ? cityHoursEn : cityHoursZh;
  if (language === "en") return hours;
  return hours
    .replace("Payment required Monday-Friday, 6 a.m.-4:30 p.m.", "周一至周五 6:00 至 16:30 须付费。")
    .replace("Lot closed 10 p.m.-4 a.m.", "停车场于 22:00 至次日 4:00 关闭。")
    .replace(/^Controlled at all times, 24\/7\./, "全天实施停车管理。")
    .replace(/^Controlled at all times, Monday–Friday\./, "周一至周五全天实施停车管理。")
    .replace(/^Controlled at all times, Monday–Saturday\./, "周一至周六全天实施停车管理。")
    .replace(/^Controlled at all times$/, "全天实施停车管理。")
    .replace(/Display the necessary UW annual (?:base lot )?permit for the lot or pay at the gated exit\./, "持对应的 UW 年度停车许可，访客可在闸机出口付费。")
    .replace("No visitor parking access allowed after 9 p.m.", "晚上 9 点后访客不能入场。");
}
