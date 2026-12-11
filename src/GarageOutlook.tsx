import { useId, useState } from "react";
import { ChartNoAxesCombined, ChevronDown } from "lucide-react";
import { copy, type Language } from "./language";
import { MADISON_TIME_ZONE, MIN_SAMPLE_DAYS, type Forecast, type Outlook, type Reading } from "./parking";

const minute = 60_000;
const clock = new Intl.DateTimeFormat("en-GB", {
  timeZone: MADISON_TIME_ZONE, hourCycle: "h23", hour: "2-digit", minute: "2-digit",
});

function tone(n: number) {
  return n === 0 ? "full" : n < 20 ? "warning" : "open";
}

function ForecastValue({ forecast, language }: { forecast: Forecast; language: Language }) {
  const t = copy[language];
  const { restricted, available, sampleDays } = forecast;
  if (restricted) return <span className="forecast-note warning">{t.forecastRestricted}</span>;
  if (available === null) return <span className="forecast-note">{t.sampleProgress(sampleDays, MIN_SAMPLE_DAYS)}</span>;
  return <strong className={tone(available)}>{available === 0 ? t.full : t.estimated(available)}</strong>;
}

type Point = Reading & { predicted: boolean };

function Trend({ outlook, language }: { outlook: Outlook; language: Language }) {
  const t = copy[language];
  const { asOf, history, forecasts } = outlook;
  const [selected, setSelected] = useState<number | null>(null);
  const points: Point[] = history.map(p => ({ ...p, predicted: false }));
  for (const f of forecasts) {
    if (f.available !== null) points.push({ at: f.at, available: f.available, predicted: true });
  }
  if (!points.length) return null;

  const values = points.map(p => p.available);
  const lo = Math.min(...values), hi = Math.max(...values);
  const step = Math.max(1, 10 ** Math.floor(Math.log10(Math.max(hi - lo, 1) / 2)));
  const floor = Math.max(0, Math.floor((lo - 1) / step) * step);
  const top = Math.max(floor + 2, Math.ceil((hi + 1) / step) * step);
  const x = (at: number) => 32 + (at - asOf + 120 * minute) / (180 * minute) * 252;
  const y = (n: number) => 90 - (n - floor) / (top - floor) * 78;
  const xy = (p: Reading) => `${x(p.at)},${y(p.available)}`;
  const measured = history.map((p, i) =>
    (!i || p.at - history[i - 1].at > 11 * minute ? "M" : "L") + xy(p)).join(" ");
  // Missing or restricted horizons leave gaps, even if a later estimate is available.
  let projected = history.length ? "M" + xy(history[history.length - 1]) : "";
  let connect = history.length > 0;
  for (const f of forecasts) {
    if (f.available !== null) projected += (connect ? "L" : "M") + xy({ at: f.at, available: f.available });
    connect = f.available !== null;
  }

  const active = Math.min(selected ?? Math.max(history.length - 1, 0), points.length - 1);
  const point = points[active];
  const label = `${clock.format(point.at)} · ${point.predicted ? t.trendEstimate : t.trendActual} · ${t.openSpaces(point.available)}`;

  return (
    <div className="trend-panel">
      <div className="trend-legend">
        <span>{t.trendActual}</span><span>{t.trendEstimate}</span>
        <span className={point.predicted ? "predicted" : ""}>{clock.format(point.at)} · {point.available.toLocaleString(language)}</span>
      </div>
      <svg className="trend-plot" viewBox="0 0 300 115" role="slider" tabIndex={0}
        aria-label={`${t.trendExplore} · ${t.trendRange}`} aria-valuetext={label}
        aria-valuemin={0} aria-valuemax={points.length - 1} aria-valuenow={active}
        onKeyDown={event => {
          const keys: Record<string, number> = { ArrowLeft: active - 1, ArrowDown: active - 1,
            ArrowRight: active + 1, ArrowUp: active + 1, Home: 0, End: points.length - 1 };
          if (!(event.key in keys)) return;
          event.preventDefault();
          setSelected(Math.max(0, Math.min(points.length - 1, keys[event.key])));
        }}
        onPointerMove={event => {
          const bounds = event.currentTarget.getBoundingClientRect();
          const left = (event.clientX - bounds.left) / bounds.width * 300;
          setSelected(points.reduce((best, p, i) =>
            Math.abs(x(p.at) - left) < Math.abs(x(points[best].at) - left) ? i : best, 0));
        }}
        onPointerLeave={() => setSelected(null)} onBlur={() => setSelected(null)}>
        {[top, Math.round((top + floor) / 2), floor].map(n => (
          <g key={n}>
            <line x1="32" x2="284" y1={y(n)} y2={y(n)} stroke="#d8e5e1" />
            <text x="26" y={y(n) + 3} textAnchor="end">{n}</text>
          </g>
        ))}
        {[-120, -60, 0, 60].map(delta => (
          <text key={delta} x={x(asOf + delta * minute)} y="108" textAnchor="middle">
            {delta === 0 ? t.trendNow : clock.format(asOf + delta * minute)}
          </text>
        ))}
        <line x1={x(asOf)} x2={x(asOf)} y1="7" y2="94" stroke="#84a8a0" strokeDasharray="2 3" />
        <path className="trend-line" d={measured} />
        <path className="trend-line predicted" d={projected} />
        {points.map((p, i) => (
          <circle key={p.at} cx={x(p.at)} cy={y(p.available)}
            r={i === active ? 4 : p.predicted ? 2.8 : 1.6}
            fill={p.predicted ? "#865412" : "var(--accent)"} stroke="white" strokeWidth={i === active ? 1.6 : 0} />
        ))}
      </svg>
      {points.length === 1 && <p>{t.trendWaiting}</p>}
      <div className="sample-days">
        <strong>{t.sampleLabel}</strong>
        {forecasts.map(f => <span key={f.minutes}>{t.inMinutes(f.minutes)}
          <b>{f.restricted ? "—" : t.sampleDays(f.sampleDays)}</b>
        </span>)}
      </div>
      <p>{t.trendMethod(MIN_SAMPLE_DAYS)}</p>
    </div>
  );
}

export default function GarageOutlook({ outlook, language }: { outlook: Outlook; language: Language }) {
  const t = copy[language];
  const [open, setOpen] = useState(false);
  const id = useId();
  const { forecasts, weekend } = outlook;
  const days = forecasts[0]?.sampleDays;
  const collecting = forecasts.every(f => !f.restricted && f.available === null && f.sampleDays === days);

  return (
    <div className="garage-outlook">
      <div className="outlook-heading">
        <strong><ChartNoAxesCombined size={15} aria-hidden="true" />{t.forecastTitle}</strong>
        <button type="button" aria-expanded={open} aria-controls={id} onClick={() => setOpen(!open)}>
          {open ? t.hideTrend : t.showTrend}<ChevronDown size={14} aria-hidden="true" />
        </button>
      </div>
      {collecting ? (
        <div className="outlook-progress">
          <span aria-hidden="true">{Array.from({ length: MIN_SAMPLE_DAYS }, (_, i) =>
            <i key={i} className={i < days ? "recorded" : ""} />)}</span>
          {t.collecting(days, MIN_SAMPLE_DAYS, weekend)}
        </div>
      ) : (
        <div className="forecast-values">
          {forecasts.map(f => (
            <div key={f.minutes}>
              <span>{t.inMinutes(f.minutes)}</span>
              <ForecastValue forecast={f} language={language} />
            </div>
          ))}
        </div>
      )}
      <div id={id} hidden={!open}>{open && <Trend outlook={outlook} language={language} />}</div>
    </div>
  );
}
