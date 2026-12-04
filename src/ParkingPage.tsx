import { useCallback, useEffect, useRef, useState } from "react";
import { ArrowUpRight, CarFront, Clock3, Map, MapPin, RefreshCw } from "lucide-react";
import {
  CAMPUS_HOURS_URL, CAMPUS_MAP_URL, CITY_AVAILABILITY_URL, CITY_GARAGE,
  CITY_GARAGE_URL, hasLateEntryRestriction,
  isStale, MADISON_TIME_ZONE, navigationUrl, rankGarages,
} from "./parking";
import type { Feed, Garage, Source } from "./parking";

import { copy, formatDistance, formatHours, formatMadisonTime, LANGUAGE_KEY, type Language } from "./language";
import { readParking, newestFeed, type Snapshot } from "./parking-client";
import { HOSPITAL_PARKING_URL, madisonRateTime, visitorRate } from "./visitor-rates";
import { TripControls, useDriveTimes } from "./TripControls";
import RecommendedParking from "./RecommendedParking";
import BuildingSearch, { buildings } from "./BuildingSearch";
import { countEvent } from "./analytics";
import { walkingUrl, type Building } from "./buildings";
import campusDirectory from "./data/garages.json";

const knownCampus: Garage[] = campusDirectory.map(row => ({ ...row, coordinates: [row.coordinates[0], row.coordinates[1]] }));

const SOURCES = ["campus", "city"] as const;
const REFRESH_INTERVAL = 60_000;
const liveUrl: string | undefined = import.meta.env.VITE_PARKING_API_URL;
type FeedState = { feed: Feed | null; failed: boolean };
const initialFeed: FeedState = { feed: null, failed: false };

function mobileUpdate(states: Record<Source, FeedState>, now: number, language: Language) {
  const t = copy[language];
  const problems = SOURCES.filter(source => {
    const { feed, failed } = states[source];
    return !feed || isStale(source, feed, failed, now);
  });
  if (problems.length) {
    return problems.map(source => {
      const { feed, failed } = states[source];
      const label = source === "campus" ? t.campusShort : t.cityShort;
      return `${label} · ${failed ? t.updateFailed : feed ? t.stale : t.loading}`;
    }).join(" / ");
  }
  const campus = states.campus.feed!;
  const city = states.city.feed!;
  const oldest = Math.min(Date.parse(campus.checkedAt), Date.parse(city.publishedAt ?? city.checkedAt));
  const time = new Intl.DateTimeFormat(language, {
    timeZone: MADISON_TIME_ZONE, hour: "2-digit", minute: "2-digit", hourCycle: "h23",
  }).format(oldest);
  return `✓ ${t.asOf(time)}`;
}

function SourceStatus({ source, state, now, language }: { source: Source; state: FeedState; now: number; language: Language }) {
  const t = copy[language];
  const { feed, failed } = state;
  const stale = feed && isStale(source, feed, failed, now);
  const time = source === "campus" ? feed?.checkedAt : feed?.publishedAt;
  const status = failed ? (feed ? t.updateFailed : t.unavailable) : stale ? t.stale : feed ? t.updated : t.loading;

  return (
    <div className="source-row">
      <div>
        <a className="source-name" href={source === "campus" ? CAMPUS_MAP_URL : CITY_AVAILABILITY_URL} target="_blank" rel="noreferrer">
          {t[source]}<ArrowUpRight size={13} aria-hidden="true" />
        </a>
        {liveUrl && source === "city" && feed && <div className="source-time">{t.checked} · {formatMadisonTime(feed.checkedAt, language)}</div>}
        <div className="source-time">{time ? `${source === "campus" ? t.checked : t.published} · ${formatMadisonTime(time, language)}` : feed ? t.noTime : t.waiting}</div>
      </div>
      <span className={`connection ${failed || stale ? "warning" : feed ? "connected" : ""}`}>{status}</span>
    </div>
  );
}

function GarageCard({ row, rateTime, destination, language }: {
  row: ReturnType<typeof rankGarages>[number]; rateTime: ReturnType<typeof madisonRateTime>; destination: Building | null; language: Language;
}) {
  const t = copy[language];
  const { garage, source, stale, distance, status } = row;
  const rate = visitorRate(garage, source, rateTime, language);
  const count = stale ? null : garage.available;
  const tone = { available: "open", limited: "warning", restricted: "warning", old: "unknown", unknown: "unknown", full: "full" }[status];

  return (
    <li className={`garage-card ${source === "city" ? "municipal" : ""}`}>
      <div className="card-header">
        <span className={`lot-label ${source === "city" ? "city-label" : ""}`}>{garage.lot ? t.lot(garage.lot) : t.cityLot}</span>
        <span className={`garage-state ${tone}`}><span className="state-dot" aria-hidden="true" />{t[status]}</span>
      </div>
      <div className="card-main">
        <div className="garage-info">
          <h3>{garage.name}</h3>
          <p className="address"><MapPin size={14} aria-hidden="true" />{garage.address || t.addressFallback}</p>
        </div>
        <div className={`vacancy ${tone}`} aria-label={count === null ? undefined : t.openSpaces(count)}>
          <span>{count === null ? "—" : count.toLocaleString(language)}</span>
          {count !== null && <small>{t.spaceUnit(count)}</small>}
        </div>
      </div>
      {count === null && <p className="count-note">{t.noLive}
        {garage.available === null && source === "campus" && (garage.lot === "75" || garage.lot === "130") && ` ${t.feedOmission}`}
      </p>}
      {hasLateEntryRestriction(garage) && <p className="restriction"><Clock3 size={14} aria-hidden="true" />{t.restriction}</p>}
      {distance !== null && <div className="distance">{formatDistance(distance, language)}</div>}
      <div className="visitor-rate">
        <div className="rate-heading">
          <span>{t.currentRate}</span>
          <a href={rate.url} target="_blank" rel="noreferrer">{t.rateSource}<ArrowUpRight size={12} aria-hidden="true" /></a>
        </div>
        <strong className="rate-price">{rate.price}</strong>
        <p>{rate.detail}</p>
        {rate.eventNote && <p>{rate.eventNote}</p>}
        {rate.validation && <p><a href={HOSPITAL_PARKING_URL} target="_blank" rel="noreferrer">{rate.validation}</a></p>}
      </div>
      <div className="card-footer">
        <details>
          <summary>{t.rules}</summary>
          {rate.scheduleNote && <p>{rate.scheduleNote}</p>}
          {rate.otherRates.map(([label, price, detail]) => <p key={label}><strong>{label} · {price}</strong><br />{detail}</p>)}
          {rate.showMapHours && <p>{formatHours(garage, language)}</p>}
          <a href={source === "campus" ? CAMPUS_HOURS_URL : CITY_GARAGE_URL} target="_blank" rel="noreferrer">{t.official}<ArrowUpRight size={12} aria-hidden="true" /></a>
        </details>
        <div className="route-links">
          {destination && <a className="directions" href={walkingUrl(garage.coordinates, destination.point)}
            onClick={() => countEvent("route-walk")}
            aria-label={t.walkLabel(garage.name, destination.name)} target="_blank" rel="noreferrer">{t.walk}<ArrowUpRight size={14} aria-hidden="true" /></a>}
          <a className="directions" href={navigationUrl(garage)} onClick={() => countEvent("route-drive")} aria-label={t.driveLabel(garage.name)} target="_blank" rel="noreferrer">
            {t.drive}<ArrowUpRight size={15} aria-hidden="true" />
          </a>
        </div>
      </div>
    </li>
  );
}

export default function ParkingPage() {
  const [language, setLanguage] = useState<Language>(() => {
    try {
      return localStorage.getItem(LANGUAGE_KEY) === "zh-CN" ? "zh-CN" : "en";
    } catch {
      return "en";
    }
  });
  const t = copy[language];
  useEffect(() => {
    document.documentElement.lang = language;
    document.title = t.pageTitle;
    document.querySelector('meta[name="description"]')?.setAttribute("content", t.description);
  }, [language, t]);

  function chooseLanguage(next: Language) {
    setLanguage(next);
    try {
      localStorage.setItem(LANGUAGE_KEY, next);
    } catch {
      // The selection still applies to this visit if the browser blocks storage.
    }
  }

  const [states, setStates] = useState({ campus: initialFeed, city: initialFeed });
  const [destination, setDestination] = useState<Building | null>(() => {
    const id = new URL(window.location.href).searchParams.get("b");
    return buildings.find(place => place.id === id) ?? null;
  });
  const drive = useDriveTimes();
  const hasSelected = useRef(false);
  function chooseDestination(place: Building | null) {
    setDestination(place);
    if (!place) drive.clear();
    const url = new URL(window.location.href);
    if (place) {
      url.searchParams.set("b", place.id);
      countEvent(`building-${place.id}`);
      if (!hasSelected.current) {
        hasSelected.current = true;
        countEvent("first-selection");
      }
    } else {
      url.searchParams.delete("b");
    }
    window.history.replaceState(window.history.state, "", url);
  }
  const [busy, setBusy] = useState(true);
  const [now, setNow] = useState(Date.now);
  const inFlight = useRef<AbortController | null>(null);
  const lastStarted = useRef<number | null>(null);

  const refresh = useCallback(async () => {
    if (inFlight.current) return;
    const request = new AbortController();
    inFlight.current = request;
    lastStarted.current = performance.now();
    setBusy(true);

    let result: Snapshot | null = null;
    try {
      result = await readParking(liveUrl, request.signal);
    } catch {
      // Keep the last successful result visible during a failed refresh.
    } finally {
      if (inFlight.current === request) inFlight.current = null;
    }
    if (request.signal.aborted) return;

    setStates(previous => ({
      campus: { feed: newestFeed(previous.campus.feed, result?.campus), failed: !result?.campus || !!result.failed?.includes("campus") },
      city: { feed: newestFeed(previous.city.feed, result?.city), failed: !result?.city || !!result.failed?.includes("city") },
    }));
    setNow(Date.now());
    setBusy(false);
  }, []);

  useEffect(() => {
    let timer: number | undefined;
    const scheduleRefresh = () => {
      window.clearTimeout(timer);
      if (document.visibilityState !== "visible") return;
      const wallTime = Date.now();
      setNow(wallTime);
      if (lastStarted.current === null || performance.now() - lastStarted.current >= REFRESH_INTERVAL) {
        void refresh();
      }
      const elapsed = lastStarted.current === null ? 0 : performance.now() - lastStarted.current;
      const untilMinuteChange = REFRESH_INTERVAL - wallTime % REFRESH_INTERVAL;
      timer = window.setTimeout(scheduleRefresh, Math.max(1, Math.min(untilMinuteChange, REFRESH_INTERVAL - elapsed)));
    };

    scheduleRefresh();
    document.addEventListener("visibilitychange", scheduleRefresh);
    window.addEventListener("online", scheduleRefresh);
    return () => {
      window.clearTimeout(timer);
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

  const rateTime = madisonRateTime(now);
  const available = rows.filter(row => row.recommended);
  const pending = busy && !states.campus.feed && !states.city.feed && !states.campus.failed && !states.city.failed;

  return (
    <>
      <header className="masthead">
        <div className="frame masthead-inner">
          <div className="brand"><span className="brand-mark" aria-hidden="true">P</span><span>UW–Madison<span className="brand-divider" /><span className="brand-caption">{t.brand}</span></span></div>
          <div className="header-actions">
            <a className="map-link" href={CAMPUS_MAP_URL} target="_blank" rel="noreferrer" aria-label={t.campusMap}>
              <Map size={17} aria-hidden="true" /><span>{t.campusMap}</span>
            </a>
            <div className="language-switch" role="group" aria-label={t.language}>
              <button type="button" lang="en" aria-pressed={language === "en"} onClick={() => chooseLanguage("en")}>English</button>
              <button type="button" lang="zh-CN" aria-pressed={language === "zh-CN"} onClick={() => chooseLanguage("zh-CN")}>中文</button>
            </div>
          </div>
        </div>
      </header>

      <main className="frame">
        <section className={destination ? "hero has-destination" : "hero"} aria-labelledby="title">
          <div className="hero-copy">
            <div className="hero-tag"><CarFront size={16} aria-hidden="true" />{t.section}</div>
            <h1 id="title">{t.title}</h1>
            <p>{t.intro}</p>
            <button className="refresh" onClick={() => void refresh()} disabled={busy} aria-label={busy ? t.refreshing : t.refresh}>
              <RefreshCw size={16} className={busy ? "spinning" : ""} aria-hidden="true" /><span>{busy ? t.refreshing : t.refresh}</span>
            </button>
            <span className="refresh-note">{t.refreshNote}</span>
          </div>
          <aside className="source-panel" aria-label={t.sources}>
            <div className="source-heading"><Clock3 size={15} aria-hidden="true" />{t.latest}</div>
            {SOURCES.map(source => <SourceStatus language={language} key={source} source={source} state={states[source]} now={now} />)}
          </aside>
        </section>

        <section className="parking" aria-labelledby="parking-title">
          <BuildingSearch language={language} destination={destination} onChange={chooseDestination}>
            <TripControls language={language} drive={drive} garages={rows.map(row => row.garage)} />
          </BuildingSearch>

          {destination && <RecommendedParking origin={drive.origin} trip={drive.trip} rows={rows} rateTime={rateTime} buildingName={destination.name} language={language} />}

          <div className="results-heading">
            <h2 id="parking-title">{destination ? t.near(destination.name) : t.all}</h2>
            <details className="mobile-sources">
              <summary>{mobileUpdate(states, now, language)}</summary>
              {SOURCES.map(source => <SourceStatus language={language} key={source} source={source} state={states[source]} now={now} />)}
            </details>
            <span className="results-count" aria-live="polite">
              {pending ? t.checking : t.counts(available.length, rows.length)}
            </span>
          </div>

          {destination && <details className="sort-note"><summary>{t.sortLabel}</summary><p>{t.sort}</p></details>}
          {states.campus.failed && <p className="notice" role="status">{t.campusError}<a href={CAMPUS_MAP_URL} target="_blank" rel="noreferrer">{t.campusHelp}</a></p>}
          {states.city.failed && <p className="notice" role="status">{t.cityError}<a href={CITY_AVAILABILITY_URL} target="_blank" rel="noreferrer">{t.cityHelp}</a></p>}
          {pending ? (
            <div className="garage-grid" aria-hidden="true">
              {[0, 1, 2].map(key => <div className="skeleton" key={key}><span /><span /><span /></div>)}
            </div>
          ) : (
            <ul className="garage-grid" aria-label={t.garageList}>
              {rows.map(row => <GarageCard language={language} row={row} rateTime={rateTime} destination={destination} key={row.garage.id} />)}
            </ul>
          )}
        </section>
        <footer className="footer">
          <p><strong>{t.unofficial}</strong></p>
          <p>{liveUrl ? t.minuteFooter : t.footer}</p>
          <div className="footer-links">
            <a href={CAMPUS_HOURS_URL} target="_blank" rel="noreferrer">{t.campusHours}<ArrowUpRight size={13} aria-hidden="true" /></a>
            <a href={CITY_GARAGE_URL} target="_blank" rel="noreferrer">{t.cityDetails}<ArrowUpRight size={13} aria-hidden="true" /></a>
          </div>
        </footer>
      </main>
    </>
  );
}
