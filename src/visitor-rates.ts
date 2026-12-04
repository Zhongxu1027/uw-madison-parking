import { CITY_GARAGE, CITY_GARAGE_URL, MADISON_TIME_ZONE, picnicPointClosed, type Garage, type Source } from "./parking.ts";
import type { Language } from "./language.ts";
import directory from "./data/garages.json" with { type: "json" };

export const UW_RATES_URL = "https://transportation.wisc.edu/rates/#visitor-rates";
export const HOSPITAL_PARKING_URL = "https://www.uwhealth.org/locations/university-hospital-170";

type Schedule = "daily" | "weekdays" | "throughSaturday" | "hospital" | "picnic" | "city" | "unlisted";

// UW Transportation Services, Visitor parking rates and Locations and hours, checked 2026-12-01.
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
  halfHour: "30 min", hour: "hour", free: "Free", closed: "Closed", unlisted: "Check posted rate",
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
  halfHour: "半小时", hour: "小时", free: "免费", closed: "已关闭", unlisted: "以现场标价为准",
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

export type UnitRate = { cents: number; minutes: number };

function billed(cents: number, minutes: 30 | 60, t: typeof en) {
  const dollars = cents % 100 === 0 ? cents / 100 : (cents / 100).toFixed(2);
  return { price: `$${dollars} / ${minutes === 30 ? t.halfHour : t.hour}`, unitRate: { cents, minutes } };
}

export function visitorRate(garage: Garage, source: Source, local: ReturnType<typeof madisonRateTime>, language: Language) {
  const t = language === "en" ? en : zh;
  const schedule = source === "campus" ? campusSchedules.get(garage.lot ?? "") ?? "unlisted"
    : garage.id === CITY_GARAGE.id ? "city" : "unlisted";
  const band = currentBand(schedule, local);
  const terms = t.schedules[schedule];
  const halfHour = billed(100, 30, t);
  const cityHour = billed(180, 60, t);
  const rates = {
    daytime: [halfHour, t.dayDetail], picnicDay: [halfHour, t.picnicDetail],
    evening: [billed(100, 60, t), t.eveningDetail],
    free: [{ price: t.free, unitRate: { cents: 0, minutes: 60 } }, terms],
    closed: [{ price: t.closed, unitRate: null }, terms], unlisted: [{ price: t.unlisted, unitRate: null }, terms],
    cityHourly: [cityHour, t.cityDetail], cityCapped: [cityHour, t.capDetail],
  } as const;
  const [rate, detail] = rates[band];
  const otherRates: string[][] = [];
  function addOther(label: string, other: keyof typeof rates) {
    const [rate, detail] = rates[other];
    otherRates.push([label, rate.price, detail]);
  }
  if (schedule === "picnic" && band !== "picnicDay") {
    addOther(t.paidHours, "picnicDay");
  }
  if (schedule !== "picnic" && schedule !== "unlisted" && schedule !== "city") {
    if (band !== "daytime") addOther(t.daytime, "daytime");
    if (band !== "evening") addOther(t.evening, "evening");
  }
  return {
    price: rate.price, detail, otherRates, scheduleNote: detail === terms ? null : terms,
    // The city feed does not say whether its designated-event entry fee applies.
    confirmedRate: schedule === "city" ? null : rate.unitRate,
    eventNote: schedule === "city" ? t.event : null,
    validation: source === "campus" && garage.lot === "75" ? t.hospitalValidation : null,
    url: source === "campus" ? UW_RATES_URL : CITY_GARAGE_URL,
    // UW's lot-hours page supersedes the earlier start time in the Lot 130 map feed.
    showMapHours: schedule !== "picnic",
  };
}
