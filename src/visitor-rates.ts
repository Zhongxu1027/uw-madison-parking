import { CITY_GARAGE, CITY_GARAGE_URL, MADISON_TIME_ZONE, picnicPointClosed, type Garage, type Source } from "./parking.ts";
import type { Language } from "./language.ts";

export const UW_RATES_URL = "https://transportation.wisc.edu/rates/#visitor-rates";
export const HOSPITAL_PARKING_URL = "https://www.uwhealth.org/locations/university-hospital-170";

type Schedule = "daily" | "weekdays" | "throughSaturday" | "hospital" | "picnic" | "city" | "unlisted";

// UW Transportation Services, Visitor parking rates and Locations and hours, checked 2026-12-01.
const campusSchedules: Record<string, Schedule> = {
  "6": "daily", "15": "daily", "27": "daily", "29": "daily", "46": "daily", "67": "daily", "80": "daily", "83": "daily",
  "17": "weekdays", "20": "weekdays", "36": "weekdays", "76": "weekdays",
  "7": "throughSaturday", "63": "hospital", "75": "hospital", "130": "picnic",
};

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
  const schedule = source === "campus" ? campusSchedules[garage.lot ?? ""] ?? "unlisted"
    : garage.id === CITY_GARAGE.id ? "city" : "unlisted";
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
