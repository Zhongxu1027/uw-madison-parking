import { useCallback, useEffect, useRef, useState } from "react";
import { ArrowUpRight, CarFront, Clock3, MapPin, RefreshCw } from "lucide-react";
import {
  CAMPUS_HOURS_URL, CAMPUS_MAP_URL, CITY_AVAILABILITY_URL, CITY_GARAGE,
  CITY_GARAGE_URL, formatMadisonTime, hasLateEntryRestriction,
  isStale, navigationUrl, needsEntryCheck, rankGarages,
} from "./parking";
import type { Feed, Garage, ParkingResponse, Source } from "./parking";

import BuildingSearch from "./BuildingSearch";
import { walkingUrl, type Building } from "./buildings";
import campusDirectory from "./data/garages.json";

const knownCampus: Garage[] = campusDirectory.map(row => ({ ...row, coordinates: [row.coordinates[0], row.coordinates[1]] }));

const SOURCES = ["campus", "city"] as const;
const REFRESH_INTERVAL = 60_000;
const sourceDetails = {
  campus: { label: "UW 校园停车", link: CAMPUS_MAP_URL, timeLabel: "本站获取" },
  city: { label: "市营备用车库", link: CITY_AVAILABILITY_URL, timeLabel: "市府发布" },
};

type FeedState = { feed: Feed | null; failed: boolean };
const initialFeed: FeedState = { feed: null, failed: false };

function formatHours(garage: Garage) {
  const { hours } = garage;
  if (!hours) return "开放时间以官方说明和入口标牌为准。";

  return hours
    .replace(/^Controlled at all times, 24\/7\./, "全天实施停车管理。")
    .replace(/^Controlled at all times, Monday–Friday\./, "周一至周五全天实施停车管理。")
    .replace(/^Controlled at all times, Monday–Saturday\./, "周一至周六全天实施停车管理。")
    .replace(/^Controlled at all times$/, "全天实施停车管理。")
    .replace("Display the necessary UW annual permit for the lot or pay at the gated exit.", "持对应的 UW 年度停车许可，访客可在闸机出口付费。")
    .replace("Display the necessary UW annual base lot permit for the lot or pay at the gated exit.", "持对应的 UW 年度停车许可，访客可在闸机出口付费。")
    .replace("No visitor parking access allowed after 9 p.m.", "晚上 9 点后访客不能入场。");
}

function SourceStatus({ source, state, now }: { source: Source; state: FeedState; now: number }) {
  const info = sourceDetails[source];
  const { feed, failed } = state;
  const stale = feed && isStale(source, feed, failed, now);
  const time = source === "campus" ? feed?.checkedAt : feed?.publishedAt;
  const status = failed ? (feed ? "更新失败" : "暂时无法获取") : stale ? "数据较旧" : feed ? "已更新" : "正在读取";

  return (
    <div className="source-row">
      <div>
        <a className="source-name" href={info.link} target="_blank" rel="noreferrer">
          {info.label}<ArrowUpRight size={13} aria-hidden="true" />
        </a>
        <div className="source-time">{time ? `${info.timeLabel} · ${formatMadisonTime.format(new Date(time))}` : feed ? "市府未提供发布时间" : "等待官方数据"}</div>
      </div>
      <span className={`connection ${failed || stale ? "warning" : feed ? "connected" : ""}`}>{status}</span>
    </div>
  );
}

function formatDistance(distance: number) {
  return distance >= 1000 ? `${(distance / 1000).toFixed(1)} 公里` : `${Math.round(distance / 10) * 10} 米`;
}

function GarageCard({ row, now, destination }: { destination: Building | null; row: ReturnType<typeof rankGarages>[number]; now: number }) {
  const { garage, source, stale, distance } = row;
  const count = garage.available;
  const checkEntry = needsEntryCheck(garage, now);
  const status = count === null ? "暂无数据" : stale ? "旧数据" : count === 0 ? "已满" : checkEntry ? "入场受限" : "有空位";
  const tone = count === null ? "unknown" : stale || checkEntry ? "warning" : count === 0 ? "full" : "open";

  return (
    <li className={`garage-card ${source === "city" ? "municipal" : ""}`}>
      <div className="card-header">
        <span className={`lot-label ${source === "city" ? "city-label" : ""}`}>{garage.lot ? `LOT ${garage.lot}` : "市营备选"}</span>
        <span className={`garage-state ${tone}`}><span className="state-dot" aria-hidden="true" />{status}</span>
      </div>
      <div className="card-main">
        <div className="garage-info">
          <h3>{garage.name}</h3>
          <p className="address"><MapPin size={14} aria-hidden="true" />{garage.address || "查看导航获取位置"}</p>
        </div>
        <div className={`vacancy ${tone}`} aria-label={count === null ? undefined : `${count} 个空位`}>
          <span>{count === null ? "—" : count.toLocaleString("zh-CN")}</span>
          {count !== null && <small>空位</small>}
        </div>
      </div>
      {hasLateEntryRestriction(garage) && <p className="restriction"><Clock3 size={14} aria-hidden="true" />晚 9 点后访客不能入场</p>}
      {distance !== null && <div className="distance">距目的地约 {formatDistance(distance)} <span>直线距离</span></div>}
      <div className="card-footer">
        <details>
          <summary>停车规则</summary>
          <p>{formatHours(garage)}</p>
          <a href={source === "campus" ? CAMPUS_HOURS_URL : CITY_GARAGE_URL} target="_blank" rel="noreferrer">官方详情<ArrowUpRight size={12} aria-hidden="true" /></a>
        </details>
        <div className="route-links">
          {destination && <a className="directions" href={walkingUrl(garage.coordinates, destination.point)}
            aria-label={`从 ${garage.name} 步行至 ${destination.name}`} target="_blank" rel="noreferrer">步行到楼<ArrowUpRight size={14} aria-hidden="true" /></a>}
          <a className="directions" href={navigationUrl(garage)} aria-label={`导航到 ${garage.name}`} target="_blank" rel="noreferrer">
          驾车到库<ArrowUpRight size={15} aria-hidden="true" />
          </a>
        </div>
      </div>
    </li>
  );
}

export default function ParkingPage() {
  const [states, setStates] = useState({ campus: initialFeed, city: initialFeed });
  const [destination, setDestination] = useState<Building | null>(null);
  const [busy, setBusy] = useState(true);
  const [now, setNow] = useState(0);
  const inFlight = useRef<AbortController | null>(null);
  const lastStarted = useRef<number | null>(null);

  const refresh = useCallback(async () => {
    if (inFlight.current) return;
    const request = new AbortController();
    inFlight.current = request;
    lastStarted.current = performance.now();
    setBusy(true);

    let result: (ParkingResponse & { failed?: Source[] }) | null = null;
    try {
      const response = await fetch(`./parking.json?t=${Math.floor(Date.now() / REFRESH_INTERVAL)}`, {
        cache: "no-store", signal: AbortSignal.any([request.signal, AbortSignal.timeout(10_000)]),
      });
      if (response.ok) result = await response.json() as ParkingResponse;
    } catch {
      // Keep the last successful result visible during a failed refresh.
    } finally {
      if (inFlight.current === request) inFlight.current = null;
    }
    if (request.signal.aborted) return;

    setStates(previous => ({
      campus: { feed: result?.campus ?? previous.campus.feed, failed: !result?.campus || !!result.failed?.includes("campus") },
      city: { feed: result?.city ?? previous.city.feed, failed: !result?.city || !!result.failed?.includes("city") },
    }));
    setNow(Date.now());
    setBusy(false);
  }, []);

  useEffect(() => {
    let timer: number | undefined;
    const scheduleRefresh = () => {
      window.clearTimeout(timer);
      if (document.visibilityState !== "visible") return;
      setNow(Date.now());
      if (lastStarted.current === null || performance.now() - lastStarted.current >= REFRESH_INTERVAL) {
        void refresh();
      }
      const elapsed = lastStarted.current === null ? 0 : performance.now() - lastStarted.current;
      timer = window.setTimeout(scheduleRefresh, Math.max(1, REFRESH_INTERVAL - elapsed));
    };

    scheduleRefresh();
    document.addEventListener("visibilitychange", scheduleRefresh);
    window.addEventListener("online", scheduleRefresh);
    return () => {
      window.clearInterval(timer);
      document.removeEventListener("visibilitychange", scheduleRefresh);
      window.removeEventListener("online", scheduleRefresh);
      inFlight.current?.abort();
      inFlight.current = null;
      lastStarted.current = null;
    };
  }, [refresh]);

  const rows = rankGarages(SOURCES.flatMap(source => {
    const { feed, failed } = states[source];
    const garages = feed?.garages ?? (source === "city" ? [CITY_GARAGE] : knownCampus);
    const stale = feed ? isStale(source, feed, failed, now) : false;
    return garages.map(garage => ({ garage, source, stale }));
  }), destination?.point ?? null, now);

  const available = rows.filter(row => row.recommended);
  const pending = busy && !states.campus.feed && !states.city.feed && !states.campus.failed && !states.city.failed;

  return (
    <>
      <header className="masthead">
        <div className="frame masthead-inner">
          <div className="brand"><span className="brand-mark" aria-hidden="true">P</span><span>UW–Madison<span className="brand-divider" /><span className="brand-caption">停车查询</span></span></div>
          <a className="map-link" href={CAMPUS_MAP_URL} target="_blank" rel="noreferrer">官方校园地图<ArrowUpRight size={15} aria-hidden="true" /></a>
        </div>
      </header>

      <main className="frame">
        <section className="hero" aria-labelledby="title">
          <div className="hero-copy">
            <div className="hero-tag"><CarFront size={16} aria-hidden="true" />访客停车</div>
            <h1 id="title">校园停车查询</h1>
            <p>搜一栋校园楼，找到附近有空位的访客车库。</p>
            <button className="refresh" onClick={() => void refresh()} disabled={busy}>
              <RefreshCw size={16} className={busy ? "spinning" : ""} aria-hidden="true" />{busy ? "正在刷新" : "立即刷新"}
            </button>
            <span className="refresh-note">每分钟检查最新数据<span aria-hidden="true"> · </span>麦迪逊时间</span>
          </div>
          <aside className="source-panel" aria-label="数据来源和更新时间">
            <div className="source-heading"><Clock3 size={15} aria-hidden="true" />最新车位记录</div>
            {SOURCES.map(source => <SourceStatus key={source} source={source} state={states[source]} now={now} />)}
          </aside>
        </section>

        <section className="parking" aria-labelledby="parking-title">
          <BuildingSearch destination={destination} onChange={setDestination} />

          <div className="results-heading">
            <h2 id="parking-title">{destination ? `${destination.name} 附近的车库` : "全部停车场"}</h2>
            <span className="results-count" aria-live="polite">
              {pending ? "正在查询空位" : `${available.length} 处有位 · ${rows.length} 处车库`}
            </span>
          </div>

          {destination && <p className="sort-note">优先显示有空位且可入场的车库，同组按距目的地的直线距离排序。</p>}
          {states.campus.failed && <p className="notice" role="status">校内车位暂时无法更新。可在<a href={CAMPUS_MAP_URL} target="_blank" rel="noreferrer">官方校园地图</a>查看 Public parking 图层。</p>}
          {states.city.failed && <p className="notice" role="status">市营车位暂时无法更新。<a href={CITY_AVAILABILITY_URL} target="_blank" rel="noreferrer">查看市府车位页面</a></p>}
          {pending ? (
            <div className="garage-grid" aria-hidden="true">
              {[0, 1, 2].map(key => <div className="skeleton" key={key}><span /><span /><span /></div>)}
            </div>
          ) : (
            <ul className="garage-grid" aria-label="停车场与空位">
              {rows.map(row => <GarageCard row={row} now={now} destination={destination} key={row.garage.id} />)}
            </ul>
          )}
        </section>
        <footer className="footer">
          <p>网站约每 5 分钟采集一次官方估算空位，实际更新时间见页面上方。临时活动或入口标牌可能限制访客入场。</p>
          <div className="footer-links">
            <a href={CAMPUS_HOURS_URL} target="_blank" rel="noreferrer">校内停车时间<ArrowUpRight size={13} aria-hidden="true" /></a>
            <a href={CITY_GARAGE_URL} target="_blank" rel="noreferrer">市营车库详情<ArrowUpRight size={13} aria-hidden="true" /></a>
          </div>
        </footer>
      </main>
    </>
  );
}
