import { useState, type ReactNode } from "react";
import { ArrowDownUp, ChevronDown, Clock3, SlidersHorizontal, Timer, Zap, type LucideIcon } from "lucide-react";
import { copy, type Language } from "./language";
import { ui } from "./ui";
import {
  ARRIVALS, DEFAULT_FILTERS, DURATIONS, MINUTE, activeFilterCount, clock, countOptions, durationLabel, filterParking,
  madisonInput, parseMadisonInput, shortDate, type Filters, type PlannedRow, type Sort, type Visit,
} from "./planner";
import Modal, { type ModalProps } from "./Modal";

function Picker({ icon: Icon, label, value, text, children, onPick }: {
  icon: LucideIcon; label: string; value: string; text: string; children: ReactNode; onPick: (value: string) => void;
}) {
  return <label className="picker" title={label + " · " + text}>
    <Icon size={16} aria-hidden="true" /><span>{text}</span><ChevronDown size={14} aria-hidden="true" />
    <select aria-label={label} value={value} onChange={event => onPick(event.target.value)}>{children}</select>
  </label>;
}

export function SortPicker({ language, sort, setSort, hasPlace, hasCounts }: {
  language: Language; sort: Sort; setSort: (sort: Sort) => void; hasPlace: boolean; hasCounts: boolean;
}) {
  const u = ui[language];
  return <Picker icon={ArrowDownUp} value={sort} text={u.sorts[sort]} label={u.sortBy} onPick={key => setSort(key as Sort)}>
    {(Object.keys(u.sorts) as Sort[]).map(key => (key === "closest" && !hasPlace || key === "spaces" && !hasCounts) ? null :
      <option key={key} value={key}>{u.sorts[key]}</option>)}
  </Picker>;
}

function ScheduleDialog({ language, now, initial, onSet, onClose }: ModalProps & {
  initial: number; now: number; onSet: (at: number) => void;
}) {
  const u = ui[language];
  const [date, setDate] = useState(madisonInput(initial).slice(0, 10));
  const [time, setTime] = useState(madisonInput(initial).slice(11));
  const [error, setError] = useState(false);
  return <Modal title={u.customTime} language={language} onClose={onClose}>
    <form onSubmit={event => {
      event.preventDefault();
      const at = parseMadisonInput(date + "T" + time, Date.now());
      if (at) onSet(at);
      else setError(true);
    }}>
      <p className="help-text">{u.withinWeek}</p>
      <div className="time-fields">
        <label>{u.date}<input type="date" required min={madisonInput(now).slice(0, 10)}
          max={madisonInput(now + 7 * 1440 * MINUTE).slice(0, 10)} value={date}
          onChange={e => { setDate(e.target.value); setError(false); }} /></label>
        <label>{u.time}<input type="time" required value={time}
          onChange={e => { setTime(e.target.value); setError(false); }} /></label>
      </div>
      {error && <p className="help-text warning" role="alert">{u.invalidTime}</p>}
      <p className="help-text">{u.planNote}</p>
      <div className="modal-actions">
        <button type="button" className="button outline" onClick={onClose}>{u.cancel}</button>
        <button type="submit" className="button primary">{u.pickTime}</button>
      </div>
    </form>
  </Modal>;
}

function FilterDialog({ language, filters, hasPlace, rows, onApply, onClose }: ModalProps & {
  filters: Filters; hasPlace: boolean; rows: PlannedRow[]; onApply: (filters: Filters) => void;
}) {
  const u = ui[language];
  const [draft, setDraft] = useState(filters);
  function group<K extends keyof Filters>(key: K, title: string, options: [Filters[K], string][], disabled = false) {
    return <fieldset className="filter-group" disabled={disabled}>
      <legend>{title}</legend>
      <div>{options.map(([value, label]) =>
        <button key={String(value)} type="button" aria-pressed={draft[key] === value}
          onClick={() => setDraft({ ...draft, [key]: value })}>{label}</button>)}</div>
      {disabled && <p className="help-text">{u.chooseFirst}</p>}
    </fieldset>;
  }
  const { hasCounts, hasCurrent, applied } = countOptions(rows, draft);
  const n = filterParking(rows, applied, "spaces").length;
  return <Modal title={u.filters} language={language} onClose={onClose}>
    {hasCounts ? group("spaces", u.availability, [[0, u.any], [1, u.openOnly], [20, u.plenty]]) :
      <p className="plan-notice">{hasCurrent ? u.noPredictions : u.noCountFilter}</p>}
    {group("maxCost", u.costs, [[null, u.any], [0, u.free], [200, u.upTo(2)], [500, u.upTo(5)], [1000, u.upTo(10)]])}
    {group("maxWalk", u.maxWalk, [[null, u.any], [5, u.walkMinutes(5)], [10, u.walkMinutes(10)], [15, u.walkMinutes(15)], [20, u.walkMinutes(20)]], !hasPlace)}
    {group("source", u.operator, [["all", u.all], ["campus", u.campusOnly], ["city", u.cityOnly]])}
    <label className="ev-filter">
      <Zap size={17} aria-hidden="true" />{u.charging}
      <input type="checkbox" checked={draft.charging} onChange={e => setDraft({ ...draft, charging: e.target.checked })} />
    </label>
    <p className="help-text">{u.chargingHint}</p>
    <div className="modal-actions">
      <button className="button outline" type="button" onClick={() => setDraft(DEFAULT_FILTERS)}>{u.reset}</button>
      <button className="button primary" type="button" onClick={() => onApply(applied)}>{u.apply(n)}</button>
    </div>
  </Modal>;
}

type Props = {
  language: Language;
  visit: Visit;
  setVisit: (visit: Visit) => void;
  now: number;
  filters: Filters;
  setFilters: (filters: Filters) => void;
  hasPlace: boolean;
  rows: PlannedRow[];
};

export default function PlannerControls({ language, visit, setVisit, now, filters, setFilters, hasPlace, rows }: Props) {
  const [dialog, setDialog] = useState<"date" | "filters" | null>(null);
  const t = copy[language], u = ui[language];
  const { arrival, stay } = visit;
  const count = activeFilterCount(filters);
  const scheduled = "at" in arrival;
  const time = scheduled ? clock(arrival.at, language) : arrival.after ? t.inMinutes(arrival.after) : u.now;

  return <div className="planner-controls">
    <Picker icon={Clock3} label={u.arrival} value={scheduled ? "chosen" : String(arrival.after)} text={time}
      onPick={value => {
        if (value === "custom") { setDialog("date"); return; }
        const after = ARRIVALS.find(m => m === Number(value)) ?? 0;
        setVisit({ ...visit, arrival: { after } });
      }}>
      {scheduled && <option value="chosen" disabled>{shortDate(arrival.at, language)} · {time}</option>}
      {ARRIVALS.map(m => <option key={m} value={m}>{m ? t.inMinutes(m) : u.now} · {clock(now + m * MINUTE, language)}</option>)}
      <option value="custom">{u.customTime}…</option>
    </Picker>
    <Picker icon={Timer} label={u.stay} value={String(stay)} text={durationLabel(stay, language)}
      onPick={value => setVisit({ ...visit, stay: Number(value) })}>
      {DURATIONS.map(m => <option key={m} value={m}>{durationLabel(m, language)}</option>)}
    </Picker>
    <button type="button" className={"filter-trigger" + (count ? " applied" : "")} onClick={() => setDialog("filters")}>
      <SlidersHorizontal size={16} aria-hidden="true" />{u.filters}{!!count && <b>{count}</b>}
    </button>
    {dialog === "date" && <ScheduleDialog now={now} language={language} onClose={() => setDialog(null)}
      initial={scheduled ? arrival.at : Math.ceil((now / MINUTE + 90) / 15) * 15 * MINUTE}
      onSet={at => { setVisit({ ...visit, arrival: { at } }); setDialog(null); }} />}
    {dialog === "filters" && <FilterDialog filters={filters} language={language} rows={rows} hasPlace={hasPlace}
      onClose={() => setDialog(null)} onApply={next => { setFilters(next); setDialog(null); }} />}
  </div>;
}
