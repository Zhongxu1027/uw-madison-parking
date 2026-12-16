import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { ArrowUp, ArrowUpRight, Bookmark, CircleAlert, Info, SearchX, Share2, X } from "lucide-react";
import { countEvent } from "./analytics";
import { type Building } from "./buildings";
import BuildingSearch, { buildings } from "./BuildingSearch";
import CarDialog from "./CarDialog";
import Header, { DataStatus, feedHealth } from "./Header";
import { copy } from "./language";
import Modal from "./Modal";
import { ParkingCard, ParkingDetails, WalkCredit } from "./ParkingResults";
import { CAMPUS_MAP_URL, CITY_AVAILABILITY_URL } from "./parking";
import { usePersonal } from "./personal";
import {
  activeFilterCount, arrivalTime, clock, countOptions, DEFAULT_FILTERS, DEFAULT_STAY, filterParking, isLater,
  planParking, readVisit, shortDate, updatePlanUrl, type Filters, type PlannedRow, type Sort, type Visit,
} from "./planner";
import PlannerControls, { SortPicker } from "./PlannerControls";
import { sources, useParking } from "./site-data";
import { ui } from "./ui";
import { walkingDistances } from "./walk-distances";

const initial = new URLSearchParams(window.location.search);

export default function ParkingPage() {
  const person = usePersonal();
  const { language, favorites, car } = person;
  const t = copy[language], u = ui[language];
  const parking = useParking();
  const { now, pending } = parking;
  const [visit, setVisit] = useState<Visit>(() => readVisit(initial, Date.now()));
  const [destination, setDestination] = useState<Building | null>(() => buildings.find(b => b.id === initial.get("b")) ?? null);
  const [sort, setSort] = useState<Sort>(destination ? "closest" : "spaces");
  const [filters, setFilters] = useState<Filters>(DEFAULT_FILTERS);
  const [savedOnly, setSavedOnly] = useState(false);
  const [selectedId, setSelectedId] = useState(() => initial.get("lot"));
  const [dialog, setDialog] = useState<"car" | "share" | null>(null);
  const [parkId, setParkId] = useState<string | null>(null);
  const [sourcesOpen, setSourcesOpen] = useState(false);
  const [message, setMessage] = useState("");
  const toastTimer = useRef<number | undefined>(undefined);
  const hasSelected = useRef(false);
  const list = useRef<HTMLElement>(null);
  const previousScroll = useRef(0);
  const focusDetail = useRef(false);
  const restoreFocus = useRef<string | null>(null);

  const notify = useCallback((text: string) => {
    window.clearTimeout(toastTimer.current);
    setMessage(text);
    toastTimer.current = window.setTimeout(() => setMessage(""), 3400);
  }, []);
  useEffect(() => () => window.clearTimeout(toastTimer.current), []);

  useEffect(() => {
    document.documentElement.lang = language;
    document.title = t.pageTitle;
    document.querySelector('meta[name="description"]')?.setAttribute("content", t.description);
  }, [language, t]);

  const garages = useMemo(() => parking.rows.map(row => row.garage), [parking.rows]);
  const walks = useMemo(() => walkingDistances(destination?.id), [destination?.id]);
  const rows = useMemo(() => planParking(parking.rows, destination?.point ?? null, walks, now, visit),
    [parking.rows, destination, walks, now, visit]);
  const scope = useMemo(() => savedOnly ? rows.filter(row => favorites.includes(row.garage.id)) : rows,
    [rows, favorites, savedOnly]);
  const later = isLater(visit.arrival);
  const { hasCounts, hasCurrent, applied } = useMemo(() => countOptions(scope, filters), [scope, filters]);
  const order = sort === "spaces" && !hasCounts ? "price" : sort;
  const visible = useMemo(() => filterParking(scope, applied, order), [scope, applied, order]);
  const selected = rows.find(row => row.garage.id === selectedId) ?? null;
  const start = arrivalTime(visit.arrival, now);
  const hasFilters = activeFilterCount(applied) > 0;
  const health = feedHealth({ ...parking, language });
  const delayed = health.delayed;
  const affected = sources.filter(source => !health.fresh.some(item => item.source === source) &&
    (selected ? selected.source === source : scope.some(row => row.source === source &&
      (applied.source === "all" || applied.source === source) && (!applied.charging || row.charging))));
  const issues = affected.flatMap(source => {
    const { feed, failed } = parking.states[source];
    return !failed && feed?.issue ? [u.issueShort[source][feed.issue.reason]] : [];
  });

  useEffect(() => {
    if ("at" in visit.arrival && visit.arrival.at <= now) {
      setVisit(previous => ({ ...previous, arrival: { after: 0 } }));
      notify(u.pastTime);
    }
  }, [visit.arrival, now, notify, u]);

  useEffect(() => {
    if (pending && selectedId && !selected) return;
    const url = updatePlanUrl(new URL(window.location.href), destination?.id || null, selected?.garage.id ?? null, visit);
    const state = window.history.state;
    if (url.href !== window.location.href || (!selected && state?.parkingDetail)) {
      window.history.replaceState({ ...state, parkingDetail: !!selected && !!state?.parkingDetail }, "", url);
    }
  }, [destination, selected, visit, pending, selectedId]);

  const shareLink = updatePlanUrl(new URL(location.pathname, location.origin), destination?.id || null, selected?.garage.id ?? null, visit).href;
  async function share() {
    try {
      await navigator.clipboard.writeText(shareLink);
      notify(u.copied);
      setDialog(null);
    } catch {
      setDialog("share");
    }
  }

  function resetScroll() {
    window.scrollTo({ top: 0 });
  }

  function chooseDestination(next: Building | null) {
    setDestination(next);
    setSelectedId(null);
    setSort(next ? "closest" : "spaces");
    if (!next) setFilters(previous => ({ ...previous, maxWalk: null }));
    if (next?.id) {
      person.remember(next.id);
      countEvent(`building-${next.id}`);
      if (!hasSelected.current) {
        hasSelected.current = true;
        countEvent("first-selection");
      }
    }
    resetScroll();
  }

  function showAll() {
    setFilters(DEFAULT_FILTERS);
    setSavedOnly(false);
    setSelectedId(null);
    resetScroll();
  }

  function openDetails(id: string) {
    if (!selected) {
      previousScroll.current = window.scrollY;
      const url = updatePlanUrl(new URL(window.location.href), destination?.id || null, id, visit);
      window.history.pushState({ ...window.history.state, parkingDetail: true }, "", url);
    }
    focusDetail.current = true;
    setSelectedId(id);
    setDialog(null);
  }

  const back = useCallback(() => {
    if (window.history.state?.parkingDetail) {
      window.history.back();
      return;
    }
    restoreFocus.current = selectedId;
    setSelectedId(null);
  }, [selectedId]);

  useEffect(() => {
    const previous = window.history.scrollRestoration;
    window.history.scrollRestoration = "manual";
    return () => { window.history.scrollRestoration = previous; };
  }, []);

  useEffect(() => {
    function onPop() {
      const params = new URLSearchParams(window.location.search);
      const id = params.get("lot");
      // Preserve visit edits when returning from a detail page.
      if (!id && selectedId) {
        restoreFocus.current = selectedId;
      } else {
        if (params.get("b") !== (destination?.id || null)) {
          const building = buildings.find(b => b.id === params.get("b")) ?? null;
          setDestination(building);
          setSort(building ? "closest" : "spaces");
          if (!building) setFilters(previous => ({ ...previous, maxWalk: null }));
        }
        setVisit(readVisit(params, Date.now()));
        focusDetail.current = !!id;
      }
      setSelectedId(id);
      setDialog(null);
    }
    window.addEventListener("popstate", onPop);
    return () => window.removeEventListener("popstate", onPop);
  }, [selectedId, destination]);

  useLayoutEffect(() => {
    const panel = list.current;
    if (!panel) return;
    if (selectedId) {
      if (focusDetail.current) panel.querySelector<HTMLButtonElement>(".back")?.focus({ preventScroll: true });
      focusDetail.current = false;
      window.scrollTo({ top: 0 });
    } else if (restoreFocus.current) {
      const id = restoreFocus.current;
      restoreFocus.current = null;
      window.scrollTo({ top: previousScroll.current });
      const item = Array.from(panel.querySelectorAll<HTMLElement>(".parking-card")).find(el => el.dataset.id === id);
      item?.querySelector("button")?.focus({ preventScroll: true });
    }
  }, [selectedId]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== "Escape" || document.querySelector("dialog[open]")) return;
      if (selectedId) back();
      else if (savedOnly) setSavedOnly(false);
    };
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, [selectedId, savedOnly, back]);

  function itemProps(row: PlannedRow) {
    const id = row.garage.id;
    const saved = favorites.includes(id);
    return {
      row, language, visit, saved, parked: car?.id === id,
      onSave: () => {
        person.toggleFavorite(id);
        notify(saved ? u.favoriteRemoved : u.favoriteAdded);
      },
    };
  }

  const status = <DataStatus {...parking} language={language} open={sourcesOpen} setOpen={setSourcesOpen}
    onRefresh={() => void parking.refresh().then(ok => notify(ok ? u.refreshSuccess : u.refreshedOld))} />;

  return <div className={"parking-app" + (selected ? " showing-detail" : "")}>
    <Header language={language} onLanguage={person.toggleLanguage} savedOnly={savedOnly} savedCount={favorites.length}
      onSaved={() => { setSavedOnly(!savedOnly); setSelectedId(null); resetScroll(); }}
      onHome={() => { showAll(); chooseDestination(null); setVisit({ arrival: { after: 0 }, stay: DEFAULT_STAY }); }}
      parked={!!car} onCar={() => { setParkId(null); setDialog("car"); }}>
      {status}
    </Header>
    <main className="workspace">
      <section className="planner" aria-labelledby="parking-title">
        <div className="planner-heading">
          <h1 id="parking-title">{u.heading}</h1>
          <img className="campus-sketch" alt="" src="./campus.svg" />
        </div>
        <BuildingSearch destination={destination} language={language} garages={garages} recent={person.recent}
          onForget={() => person.remember()} onChange={chooseDestination} onSelect={openDetails} />
        <PlannerControls language={language} visit={visit} now={now} filters={applied} hasPlace={!!destination}
          rows={scope} setVisit={next => { setVisit(next); resetScroll(); }}
          setFilters={next => { setFilters(next); setSelectedId(null); resetScroll(); }} />
        {(destination || later) && <div className="trip-summary">
          <div>
            {destination?.address && <span>{destination.address}</span>}
            {later && <span>{shortDate(start, language)} · {clock(start, language)} · {u.madisonTime}</span>}
          </div>
          {!selected && <button type="button" className="text-action" onClick={share}><Share2 size={14} />{u.copy}</button>}
        </div>}
      </section>
      <section ref={list} className="result-panel" aria-label={u.lots}>
        {person.blocked && <p role="status" className="notice"><CircleAlert size={16} />{u.deviceOnly}</p>}
        {!pending && !parking.offline && issues.length > 0 ? <p role="status" className="notice issue-notice">
          <CircleAlert size={16} />
          <span>{[...issues, u.automatic].join(language === "en" ? " " : "")}{" "}
            <button type="button" onClick={() => setSourcesOpen(true)}>{u.details}</button>
          </span>
        </p> : !pending && affected.length > 0 && <p role="status" className={"notice" + (delayed ? " source-delay" : "")}>
          <CircleAlert size={16} />
          {delayed ? <>
            <span>{u.sourceDelay[delayed]}</span>
            <a href={delayed === "campus" ? CAMPUS_MAP_URL : CITY_AVAILABILITY_URL} target="_blank" rel="noreferrer">
              {u.checkSource}<ArrowUpRight size={13} />
            </a>
          </> : parking.offline ? u.offlineHint : u.noData}
        </p>}
        {selected ? <ParkingDetails {...itemProps(selected)} start={start} destination={destination} onBack={back}
          onPark={() => { setParkId(selected.garage.id); setDialog("car"); }} onShare={share} /> :
        <>
          <div className="result-heading">
            <h2 aria-live="polite">{savedOnly ? u.savedLots : u.lots}<span>{visible.length}</span></h2>
            <SortPicker language={language} sort={order} hasCounts={hasCounts} setSort={value => { setSort(value); resetScroll(); }} hasPlace={!!destination} />
          </div>
          {(savedOnly || hasFilters) && <div className="applied-filters">
            {savedOnly && <button type="button" onClick={() => setSavedOnly(false)}>{u.saved}<X size={13} /></button>}
            {hasFilters && <button type="button" onClick={() => setFilters(DEFAULT_FILTERS)}>{u.resetFilters}<X size={13} /></button>}
          </div>}
          {later && <p className="plan-notice"><Info size={15} /><span>{hasCounts ? u.nextNote : hasCurrent ? u.noPredictions : u.noCountPlan}
            {!hasCounts && hasCurrent && <button type="button" onClick={() => setVisit({ ...visit, arrival: { after: 0 } })}>{u.showCurrent}</button>}
          </span></p>}
          {parking.showSkeleton ? <div aria-label={t.checking} className="loading-cards" role="status">
            {[1, 2, 3].map(i => <div key={i} className="skeleton"><i /><i /><i /></div>)}
          </div> : visible.length ? (
            <ul className="parking-list" aria-label={t.garageList}>
              {visible.map(row => <ParkingCard {...itemProps(row)} key={row.garage.id}
                onSelect={() => openDetails(row.garage.id)} />)}
            </ul>
          ) : <div className="empty-state">
            {savedOnly && !scope.length ? <>
              <Bookmark size={30} /><h3>{u.savedEmpty}</h3><p>{u.savedHint}</p>
            </> : <>
              <SearchX size={30} /><h3>{u.noMatch}</h3><p>{u.changeFilters}</p>
            </>}
            <button type="button" className="button outline" onClick={showAll}>{u.showAll}</button>
          </div>}
          <footer className="list-footer">
            {destination && <p>{u.aboutWalk} <WalkCredit /></p>}
            <p>{t.unofficial}</p>
            <p>{u.feeNote}</p>
            <div>
              <button type="button" onClick={resetScroll}><ArrowUp size={14} />{u.backTop}</button>
            </div>
          </footer>
        </>}
      </section>
    </main>
    {dialog === "car" && <CarDialog language={language} rows={parking.rows} now={now} car={car} initialId={parkId}
      onClose={() => setDialog(null)} onShow={openDetails}
      onPark={value => { person.park(value); setDialog(null); if (value) notify(u.savedCar); }} />}
    {dialog === "share" && <Modal language={language} title={u.sharePlan} onClose={() => setDialog(null)}>
      <p className="help-text">{u.copyHelp}</p>
      <input type="text" aria-label={u.copyUrl} readOnly value={shareLink} onFocus={event => event.target.select()} />
      <p className="help-text">{u.sharePrivate}</p>
    </Modal>}
    <div role="status" className="toast" hidden={!message}>{message}</div>
  </div>;
}
