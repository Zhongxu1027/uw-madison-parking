import { ArrowUpRight, Bookmark, CarFront, Globe2, RefreshCw, WifiOff } from "lucide-react";
import {
  CAMPUS_HOURS_URL, CAMPUS_MAP_URL, CITY_AVAILABILITY_URL, CITY_GARAGE_URL, isStale,
} from "./parking";
import { copy, formatMadisonTime, type Language } from "./language";
import { ui } from "./ui";
import { clock } from "./planner";
import { liveUrl, sources, type SourceStates } from "./site-data";
import Modal from "./Modal";

type StatusProps = {
  states: SourceStates;
  language: Language;
  now: number;
  busy: boolean;
  offline: boolean;
  pending: boolean;
  onRefresh: () => void;
};

export function feedHealth({ states, now, offline, pending, language }: Omit<StatusProps, "busy" | "onRefresh">) {
  const u = ui[language], t = copy[language];
  const fresh = sources.flatMap(source => {
    const { feed, failed } = states[source];
    if (offline || !feed?.garages.some(g => g.available !== null) || isStale(source, feed, failed, now)) return [];
    return [{ source, time: Date.parse(feed.checkedAt) }];
  });
  const current = fresh.length === sources.length;
  const delayed = fresh.length === 1 ? sources.find(source => source !== fresh[0].source) : undefined;
  const paused = delayed && !states[delayed].failed && states[delayed].feed?.issue;
  const text = offline ? u.offline : pending ? u.counting : current ? t.asOf(clock(Math.min(...fresh.map(r => r.time)), language)) :
    paused ? (delayed === "city" ? u.cityPaused : u.uwPaused) :
    delayed === "city" ? u.cityDelayed : delayed === "campus" ? u.campusDelayed : u.staleData;
  return { current, delayed, text, fresh };
}

export function DataStatus(props: StatusProps & { open: boolean; setOpen: (open: boolean) => void }) {
  const { states, language, now, offline, busy, pending, onRefresh } = props;
  const { open, setOpen } = props;
  const u = ui[language], t = copy[language], health = feedHealth(props);
  const refresh = <button type="button" className="icon-button refresh" aria-label={busy ? t.refreshing : t.refresh}
    title={offline ? u.offline : t.refresh} disabled={busy || offline} onClick={onRefresh}><RefreshCw size={16} className={busy ? "spinning" : ""} /></button>;

  return <>
    <div className={"freshness " + (pending ? "waiting" : health.current ? "connected" : "delayed")}>
      <button className="source-link" type="button" onClick={() => setOpen(true)} title={u.updateInfo}
        aria-label={health.text + " · " + u.updateInfo}>
        {offline ? <WifiOff size={16} /> : <i aria-hidden="true" />}<span>{health.text}</span>
      </button>
      {refresh}
    </div>
    {open && <Modal title={u.updateInfo} language={language} onClose={() => setOpen(false)}>
      <div className="status-heading">{u.madisonTime} · {clock(now, language)} {refresh}</div>
      {sources.map(source => {
        const { feed, failed } = states[source];
        const time = source === "campus" ? feed?.checkedAt : feed?.publishedAt;
        const stale = feed && (isStale(source, feed, failed, now) || !feed.garages.some(g => g.available !== null));
        const issue = !offline && !failed ? feed?.issue : undefined;
        const status = offline ? u.offline : failed ? (feed ? t.updateFailed : t.unavailable) :
          issue ? u.issueLabel[issue.reason] : stale ? t.stale : feed ? t.updated : t.loading;
        return <div className="source-row" key={source}>
          <div>
            <a href={source === "campus" ? CAMPUS_MAP_URL : CITY_AVAILABILITY_URL} target="_blank" rel="noreferrer">
              {t[source]} <ArrowUpRight size={14} />
            </a>
            {source === "city" && feed && <p>{t.checked} · {formatMadisonTime(feed.checkedAt, language)}</p>}
            <p>{time ? (source === "campus" ? t.checked : t.published) + " · " + formatMadisonTime(time, language) :
              feed ? t.noTime : t.waiting}</p>
            {issue?.reason === "frozen" && issue.since && <p>{u.unchanged} · {formatMadisonTime(issue.since, language)}</p>}
          </div>
          <strong className={failed || offline || stale ? "warning" : "open"}>{status}</strong>
          {issue && <p className="issue-reason">{u.issueHelp[issue.reason]}</p>}
        </div>;
      })}
      <p className="help-text">{u.checkOnly}</p>
      <p className="help-text">{t.unofficial}</p>
      <p className="help-text">{liveUrl ? t.minuteFooter : t.footer}</p>
      <p className="help-text">{u.aboutWalk}</p>
      <div className="external-links">
        <a href={CAMPUS_HOURS_URL} target="_blank" rel="noreferrer">{t.campusHours}<ArrowUpRight size={14} /></a>
        <a href={CITY_GARAGE_URL} target="_blank" rel="noreferrer">{t.cityDetails}<ArrowUpRight size={14} /></a>
      </div>
    </Modal>}
  </>;
}

type Props = {
  language: Language;
  savedOnly: boolean;
  savedCount: number;
  parked: boolean;
  onSaved: () => void;
  onLanguage: () => void;
  onCar: () => void;
  onHome: () => void;
  children: React.ReactNode;
};

export default function Header({ language, savedOnly, savedCount, parked, onSaved, onLanguage, onCar, onHome, children }: Props) {
  const t = copy[language], u = ui[language];
  return <header className="topbar">
    <button type="button" className="brand" title={u.showAll} onClick={onHome}>
      <img alt="" src="./favicon.svg" width="38" height="40" />
      <span>{u.name}</span><span className="school">{u.campus}</span>
    </button>
    <div className="header-actions">
      {children}
      <span className="separator" />
      <button type="button" className="nav-button" onClick={onSaved} aria-pressed={savedOnly} title={u.saved} aria-label={u.saved}>
        <Bookmark size={19} fill={savedOnly ? "currentColor" : "none"} /><span>{u.saved}</span>
        {!!savedCount && <b>{savedCount}</b>}
      </button>
      <button type="button" className={"nav-button" + (parked ? " has-car" : "")} onClick={onCar}
        aria-label={u.myCar} title={u.myCar}><CarFront size={20} /><span>{u.myCar}</span></button>
      <span className="separator" />
      <button type="button" className="nav-button language" onClick={onLanguage} title={t.language}>
        <Globe2 size={18} /><span lang={language === "en" ? "zh-CN" : "en"}>{language === "en" ? "中文" : "English"}</span>
      </button>
    </div>
  </header>;
}
