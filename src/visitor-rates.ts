import { CITY_GARAGE, CITY_GARAGE_URL, MADISON_TIME_ZONE, picnicPointClosed, type Garage, type Source } from "./parking.ts";
import type { Language } from "./language.ts";
import directory from "./data/garages.json" with { type: "json" };

export const UW_RATES_URL = "https://transportation.wisc.edu/rates/#visitor-rates";
export const HOSPITAL_PARKING_URL = "https://www.uwhealth.org/locations/university-hospital-170";

type Schedule = "daily" | "weekdays" | "throughSaturday" | "hospital" | "picnic" | "city" | "unlisted";

// UW Transportation Services, Visitor parking rates and Locations and hours, checked 2026-12-15.
const campusSchedules = new Map(directory.map(garage => [garage.lot, garage.visitorRate as Schedule]));
// Lot 63 shares the hospital tariff if it returns to the campus feed.
campusSchedules.set("63", "hospital");

const clock = new Intl.DateTimeFormat("en-US", {
  timeZone: MADISON_TIME_ZONE, weekday: "short", hour: "2-digit", minute: "2-digit", hourCycle: "h23",
});

export function madisonRateTime(now: number) {
  const parts = Object.fromEntries(clock.formatToParts(now).map(part => [part.type, part.value]));
  return { day: parts.weekday, minute: Number(parts.hour) * 60 + Number(parts.minute) };
}

function scheduleFor(garage: Garage, source: Source): Schedule {
  if (source === "campus") return campusSchedules.get(garage.lot ?? "") ?? "unlisted";
  return garage.id === CITY_GARAGE.id ? "city" : "unlisted";
}

function currentBand(schedule: Schedule, { day, minute }: ReturnType<typeof madisonRateTime>) {
  const weekend = day === "Sat" || day === "Sun";
  const dayStarts = 7 * 60;
  const eveningStarts = 16 * 60 + 30;
  if (schedule === "unlisted") return "unlisted";
  if (schedule === "city") return weekend || minute < 5 * 60 || minute >= 18 * 60 ? "cityCapped" : "cityHourly";
  if (schedule === "picnic") {
    if (picnicPointClosed(minute / 60)) return "closed";
    return !weekend && minute >= dayStarts && minute < eveningStarts ? "picnicDay" : "free";
  }
  if (schedule === "hospital") return minute < dayStarts ? "evening" : "daytime";
  if (minute < dayStarts || (schedule === "weekdays" && weekend) || (schedule === "throughSaturday" && day === "Sun")) return "free";
  return minute < eveningStarts ? "daytime" : "evening";
}

const en = {
  halfHour: "$1 / 30 min", hour: "$1 / hour", cityHour: "$1.80 / hour", free: "Free", closed: "Closed", unlisted: "Check posted rate",
  daytime: "Daytime", evening: "Evening", paidHours: "Paid hours",
  dayDetail: "First 3 hours, then $1/hour. $15 maximum for the daytime session.",
  picnicDetail: "First 3 hours, then $1/hour. $13 maximum.",
  eveningDetail: "$5 maximum for this rate period.",
  cityDetail: "Billed in 30-minute increments.",
  capDetail: "Billed in 30-minute increments, up to $8 per evening or weekend session.",
  event: "Pay $15 on entry during designated events.",
  hospitalValidation: "Patients can validate their ticket at the information desk for free parking.",
  schedules: {
    daily: "Daytime 7 a.m.–4:30 p.m., evening 4:30 p.m.–midnight. Free midnight–7 a.m.",
    weekdays: "Weekday daytime rates apply 7 a.m.–4:30 p.m. and evening rates apply 4:30 p.m.–midnight. Free midnight–7 a.m. and all weekend.",
    throughSaturday: "Monday through Saturday, daytime rates apply 7 a.m.–4:30 p.m. and evening rates apply 4:30 p.m.–midnight. Free midnight–7 a.m. and all Sunday.",
    hospital: "Daytime pricing applies daily from 7 a.m.–midnight. The lower rate applies midnight–7 a.m.",
    picnic: "Paid Mon–Fri 7 a.m.–4:30 p.m. Closed daily 10 p.m.–4 a.m. Other open hours are free.",
    city: "The $8 cap applies weekdays 6 p.m.–5 a.m. and on weekends from 5 a.m. to 5 a.m. the next day. Time outside each period is billed separately. During a city-declared snow emergency, gated sections are free 9 p.m.–7 a.m.",
    unlisted: "See the operator’s posted visitor rates.",
  },
};

const zh: typeof en = {
  halfHour: "$1 / 半小时", hour: "$1 / 小时", cityHour: "$1.80 / 小时", free: "免费", closed: "已关闭", unlisted: "以现场标价为准",
  daytime: "日间", evening: "夜间", paidHours: "收费时段",
  dayDetail: "前 3 小时按半小时计费，之后每小时 $1，日间时段最高 $15。",
  picnicDetail: "前 3 小时按半小时计费，之后每小时 $1，最高 $13。",
  eveningDetail: "本优惠时段最高 $5。",
  cityDetail: "每半小时计费一次。",
  capDetail: "每半小时计费一次，当前夜间或周末时段内单次停车最高 $8。",
  event: "指定活动期间入场时收取 $15。",
  hospitalValidation: "就诊患者可到服务台验证停车票，享受免费停车。",
  schedules: {
    daily: "每天 7:00–16:30 为日间费率，16:30–24:00 为晚间费率，0:00–7:00 免费。",
    weekdays: "周一至周五 7:00–16:30 为日间费率，16:30–24:00 为晚间费率。0:00–7:00 及周末全天免费。",
    throughSaturday: "周一至周六 7:00–16:30 为日间费率，16:30–24:00 为晚间费率。0:00–7:00 及周日全天免费。",
    hospital: "每天 7:00–24:00 为日间费率，0:00–7:00 为夜间优惠费率。",
    picnic: "周一至周五 7:00–16:30 收费。每天 22:00 至次日 4:00 关闭，其余开放时段免费。",
    city: "周一至周五 18:00 至次日 5:00 封顶 $8。周六、周日各从 5:00 至次日 5:00 封顶 $8。跨时段另计。市府宣布暴雪紧急状态时，有闸机的区域内 21:00 至次日 7:00 免费。",
    unlisted: "请查看运营方公布的访客费率。",
  },
};

export function visitorRate(garage: Garage, source: Source, local: ReturnType<typeof madisonRateTime>, language: Language) {
  const t = language === "en" ? en : zh;
  const schedule = scheduleFor(garage, source);
  const band = currentBand(schedule, local);
  const terms = t.schedules[schedule];
  const rates = {
    daytime: [t.halfHour, t.dayDetail], picnicDay: [t.halfHour, t.picnicDetail], evening: [t.hour, t.eveningDetail],
    free: [t.free, terms], closed: [t.closed, terms], unlisted: [t.unlisted, terms],
    cityHourly: [t.cityHour, t.cityDetail], cityCapped: [t.cityHour, t.capDetail],
  };
  const [price, detail] = rates[band];
  const otherRates = [];
  if (schedule === "picnic" && band !== "picnicDay") {
    otherRates.push([t.paidHours, ...rates.picnicDay]);
  }
  if (schedule !== "picnic" && schedule !== "unlisted" && schedule !== "city") {
    if (band !== "daytime") otherRates.push([t.daytime, ...rates.daytime]);
    if (band !== "evening") otherRates.push([t.evening, ...rates.evening]);
  }
  return {
    price, detail, otherRates, scheduleNote: detail === terms ? null : terms,
    eventNote: schedule === "city" ? t.event : null,
    validation: source === "campus" && garage.lot === "75" ? t.hospitalValidation : null,
    url: source === "campus" ? UW_RATES_URL : CITY_GARAGE_URL,
    // UW's lot-hours page supersedes the earlier start time in the Lot 130 map feed.
    showMapHours: schedule !== "picnic",
  };
}

type Band = ReturnType<typeof currentBand>;
export type Charge = { band: Band; start: number; end: number; cents: number | null };
export type Estimate = { cents: number | null; periods: Charge[]; closed: boolean };

function charge(band: Band, minutes: number) {
  const halfHours = Math.ceil(minutes / 30);
  if (band === "free") return 0;
  if (band === "daytime" || band === "picnicDay") {
    const units = Math.min(halfHours, 6) + Math.ceil(Math.max(0, minutes - 180) / 60);
    return Math.min(band === "picnicDay" ? 13 : 15, units) * 100;
  }
  if (band === "evening") return Math.min(5, Math.ceil(minutes / 60)) * 100;
  if (band === "cityHourly") return halfHours * 90;
  if (band === "cityCapped") return Math.min(800, halfHours * 90);
  return null;
}

const MINUTE = 60_000;

// All standard rate changes fall on a local half-hour. Advance by real elapsed
// minutes so skipped and repeated Chicago clock hours are billed only as parked.
export function estimateStay(garage: Garage, source: Source, arrival: number, minutes: number): Estimate {
  const schedule = scheduleFor(garage, source);
  const periods: Charge[] = [];
  if (!Number.isFinite(arrival) || !Number.isInteger(minutes) || minutes <= 0 || minutes > 7 * 1440) {
    return { cents: null, periods, closed: false };
  }
  let at = Math.floor(arrival / MINUTE) * MINUTE;
  const departure = at + minutes * MINUTE;
  while (at < departure) {
    const local = madisonRateTime(at);
    const band = currentBand(schedule, local);
    const end = Math.min(departure, at + (30 - local.minute % 30) * MINUTE);
    const last = periods.at(-1);
    // On weekends the city cap resets at 05:00 even though the hourly band is unchanged.
    if (last?.band === band && !(band === "cityCapped" && local.minute === 300)) {
      last.end = end;
    } else {
      periods.push({ band, start: at, end, cents: null });
    }
    at = end;
  }
  let total: number | null = 0;
  for (const period of periods) {
    period.cents = charge(period.band, (period.end - period.start) / MINUTE);
    total = total === null || period.cents === null ? null : total + period.cents;
  }
  return { cents: total, periods, closed: periods.some(period => period.band === "closed") };
}

export function formatCost(cents: number | null, language: Language) {
  if (cents === null) return "—";
  if (cents === 0) return language === "en" ? en.free : zh.free;
  return "$" + (cents / 100).toFixed(cents % 100 ? 2 : 0);
}
