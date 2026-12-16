import { useState } from "react";
import {
  ArrowLeft, ArrowUpRight, Bookmark, CarFront, ChevronDown, ChevronRight,
  CircleAlert, Clock3, Footprints, MapPin, Navigation, Share2, Zap,
} from "lucide-react";
import { countEvent } from "./analytics";
import { walkingUrl, type Building } from "./buildings";
import { CHARGING_URL, CLEARANCE_URL, CONSTRUCTION_URL, clearances } from "./facilities";
import GarageOutlook from "./GarageOutlook";
import { copy, formatHours, type Language } from "./language";
import { tones } from "./map/markers";
import { CAMPUS_HOURS_URL, CITY_GARAGE_URL, hasLateEntryRestriction, navigationUrl, returnDirections } from "./parking";
import { clock, durationLabel, isLater, madisonInput, MINUTE, shortName, type PlannedRow, type Visit } from "./planner";
import { statusText, ui } from "./ui";
import { formatCost, HOSPITAL_PARKING_URL, madisonRateTime, visitorRate } from "./visitor-rates";

type ItemProps = {
  row: PlannedRow;
  language: Language;
  visit: Visit;
  saved: boolean;
  parked: boolean;
  onSave: () => void;
};

function BookmarkButton({ row, language, saved, onSave }: ItemProps) {
  const u = ui[language];
  const title = (saved ? u.remove : u.saving) + " · " + row.garage.name;
  return <button type="button" className="icon-button bookmark" aria-label={title}
    title={title} aria-pressed={saved} onClick={onSave}>
    <Bookmark size={19} fill={saved ? "currentColor" : "none"} />
  </button>;
}

function DriveLink({ row, language, primary }: { row: PlannedRow; language: Language; primary?: boolean }) {
  return <a className={"drive-link button " + (primary ? "primary" : "outline")} target="_blank" rel="noreferrer"
    href={navigationUrl(row.garage)} onClick={() => countEvent("route-drive")}
    aria-label={ui[language].drive + " · " + copy[language].driveLabel(row.garage.name)}>
    <Navigation size={15} strokeWidth={2.25} aria-hidden="true" />{ui[language].drive}
  </a>;
}

function Status({ row, language, visit }: Pick<ItemProps, "row" | "language" | "visit">) {
  const { count, status, current } = row;
  const u = ui[language], t = copy[language];
  const later = isLater(visit.arrival);
  const text = statusText(row, language, later);
  const number = count === null ? "" : (later ? "~" : "") + count.toLocaleString(language);
  return <div className={"count-block " + tones[status]}>
    <strong>
      <i aria-hidden="true" />
      {count !== null && count > 0 ? number : text}
    </strong>
    {count !== null && count > 0 ? <small>{later ? t.forecastTitle : t.spaceUnit(count)}</small> :
      later && current !== null && status !== "restricted" && <small>{u.availabilityNow(current.toLocaleString(language))}</small>}
  </div>;
}

function LotBadge({ row, language }: Pick<ItemProps, "row" | "language">) {
  const t = copy[language], { lot } = row.garage;
  return <span className={"lot-tag " + row.source}>{lot ? t.lot(lot) : t.cityLot}</span>;
}

export function ParkingCard(props: ItemProps & {
  onSelect: () => void; highlighted: boolean; onHover: (id: string | null) => void;
}) {
  const { row, language, visit, onSelect, onHover, highlighted, parked } = props;
  const { garage, estimate, minutes } = row;
  const u = ui[language];
  const name = shortName(garage);
  const price = row.status === "restricted" ? "—" : formatCost(estimate.cents, language);
  return <li className={"parking-card" + (highlighted ? " highlighted" : "")} data-id={garage.id}
    onMouseEnter={() => onHover(garage.id)} onMouseLeave={() => onHover(null)}
    onFocus={() => onHover(garage.id)} onBlur={() => onHover(null)}>
    <div className="card-line">
      <h3><button type="button" className="card-trigger" onClick={onSelect} aria-label={name + " · " + u.details}>
        {name}<ChevronRight size={16} aria-hidden="true" />
      </button></h3>
      <BookmarkButton {...props} />
    </div>
    <div className="card-address">
      <LotBadge row={row} language={language} />
      <span>{garage.address || copy[language].addressFallback}</span>
      {row.charging && <span role="img" className="ev-icon" aria-label={u.charging} title={u.charging}><Zap size={15} /></span>}
      {parked && <CarFront size={16} aria-label={u.myCar} />}
    </div>
    <div className="card-facts">
      <Status {...props} />
      <div className="cost-block" title={u.priceFor(durationLabel(visit.stay, language))}>
        <strong>{price}</strong><small>{u.estimate}</small>
      </div>
      {minutes !== null && <div className="walk-block" title={u.minuteWalk(minutes)}>
        <strong><Footprints size={14} />{u.walkMinutes(minutes)}</strong><small>{u.walk}</small>
      </div>}
      {row.status === "restricted" ? <span className="access-link">{u.details}<ChevronRight size={15} /></span> :
        <DriveLink row={row} language={language} />}
    </div>
  </li>;
}

function StayCost({ row, language, start, visit }: Pick<ItemProps, "row" | "language" | "visit"> & { start: number }) {
  const u = ui[language];
  const { estimate } = row;
  const [expanded, setExpanded] = useState(estimate.periods.length > 1);
  const format = (at: number) => clock(at, language) + (madisonInput(start).slice(0, 10) === madisonInput(at).slice(0, 10) ? "" : " +1");
  if (row.status === "restricted") return <p className="notice"><CircleAlert size={16} />
    {row.noOvernight ? u.overnight : estimate.closed ? u.closesDuring : u.garageClosed}
  </p>;
  return <div className="stay-cost">
    <button type="button" aria-expanded={expanded} onClick={() => setExpanded(!expanded)}>
      <span><strong>{u.priceFor(durationLabel(visit.stay, language))}</strong>
        <small>{format(start)} – {format(start + visit.stay * MINUTE)}</small></span>
      <b>{estimate.cents === null ? u.posted : formatCost(estimate.cents, language)}</b>
      <ChevronDown size={17} />
    </button>
    {expanded && <div className="cost-breakdown">
      <strong>{u.feeDetails}</strong>
      {estimate.periods.map(p => <div key={p.start}>
        <span>{format(p.start)} – {format(p.end)}</span><strong>{formatCost(p.cents, language)}</strong>
      </div>)}
      <p>{u.feeNote}</p>
    </div>}
  </div>;
}

function FacilityInfo({ row, language }: Pick<ItemProps, "row" | "language">) {
  const u = ui[language];
  const sections = clearances(row.garage, language);
  const city = row.source === "city";
  return <>
    {city && <p>{u.elevator}</p>}
    {row.charging && <div className="charging-info">
      <div><Zap size={16} /><strong>{u.charging}</strong>
        <a href={CHARGING_URL} target="_blank" rel="noreferrer">{u.chargingSource}<ArrowUpRight size={13} /></a>
      </div>
      <p>{u.chargeInfo} <a href="https://na.chargepoint.com/charge_point" target="_blank" rel="noreferrer">
        {u.checkCharger}<ArrowUpRight size={13} />
      </a></p>
    </div>}
    {!!sections.length && <details>
      <summary>{u.clearance}<ChevronDown size={16} /></summary>
      <dl className="clearances">{sections.map(({ label, limits }) => <div key={label}>
        <dt>{label}</dt><dd>{limits}</dd>
      </div>)}</dl>
      <p>{u.checkSigns}</p>
      <a href={city ? CITY_GARAGE_URL : CLEARANCE_URL} target="_blank" rel="noreferrer">
        {u.clearanceSource} <ArrowUpRight size={13} />
      </a>
    </details>}
  </>;
}

type DetailsProps = ItemProps & {
  destination: Building | null;
  start: number;
  onBack: () => void;
  onPark: () => void;
  onShare: () => void;
  carNote: string;
};

export function ParkingDetails(props: DetailsProps) {
  const { language, row, visit, parked, destination, onBack, onPark, onShare } = props;
  const u = ui[language], t = copy[language];
  const { garage, status, minutes, distance } = row;
  const returning = parked && destination !== null && !destination.id;
  const later = isLater(visit.arrival);
  return <article className="parking-details" aria-label={garage.name}>
    <div className="details-nav">
      <button type="button" className="back" onClick={onBack}><ArrowLeft size={17} />{u.back}</button>
      <button type="button" className="icon-button" aria-label={u.copy} title={u.copy} onClick={onShare}><Share2 size={18} /></button>
      <BookmarkButton {...props} />
    </div>
    <div className="details-top">
      <LotBadge row={row} language={language} />
      {returning ? <span className="open">{u.returnHeading}</span> :
        <span className={tones[status]}>{statusText(row, language, later)}</span>}
    </div>
    <h2>{shortName(garage)}</h2>
    <p className="details-address"><MapPin size={15} />{garage.address || t.addressFallback}</p>
    {returning && props.carNote && <p className="car-note">{props.carNote}</p>}
    {(status !== "restricted" || minutes !== null) && <div className="details-facts">
      {!returning && status !== "restricted" && <Status {...props} />}
      {minutes !== null && distance !== null && <span><Footprints size={16} />{u.minuteWalk(minutes)} · {distance.toLocaleString(language)} m</span>}
    </div>}
    {returning ? <>
      <div className="detail-actions">
        <a className="button primary" href={returnDirections(garage)} target="_blank" rel="noreferrer"
          onClick={() => countEvent("route-walk")}><Footprints size={16} />{u.returnCar}</a>
        <button type="button" className="button outline park-here parked" onClick={onPark}>
          <CarFront size={17} />{u.myCar}
        </button>
      </div>
      <p className="help-text">{row.walk ? u.walkEstimate : u.straightLine}</p>
    </> : <VisitorDetails {...props} />}
  </article>;
}

function VisitorDetails({ row, language, destination, onPark, parked, visit, start }: DetailsProps) {
  const u = ui[language], t = copy[language];
  const { garage, estimate, source, status, stale } = row;
  const rate = visitorRate(garage, source, madisonRateTime(start), language);
  const later = isLater(visit.arrival);
  const advisory = row.advisory && <div className="notice advisory"><CircleAlert size={16} /><div>
    {u[row.advisory]}
    <small><a href={CONSTRUCTION_URL} target="_blank" rel="noreferrer">{u.roadwork}<ArrowUpRight size={13} /></a> · {u.worksDate}</small>
  </div></div>;
  if (row.advisory === "picnicClosed") return advisory;
  return <>
    {row.current === null && <p className="help-text">{t.noLive}
      {!stale && garage.available === null && garage.lot === "75" && " " + t.feedOmission}
    </p>}
    {hasLateEntryRestriction(garage) && <p className="late-rule"><Clock3 size={15} />{t.restriction}</p>}
    {garage.lot === "29" && !row.noOvernight && <p className="late-rule"><Clock3 size={15} />{u.overnight}</p>}
    {advisory}
    {status === "restricted" && <StayCost row={row} language={language} visit={visit} start={start} />}
    <div className="detail-actions">
      {status !== "restricted" && <DriveLink row={row} language={language} primary />}
      {destination && <a className="button outline" target="_blank" rel="noreferrer"
        href={walkingUrl(garage.coordinates, destination.point)} onClick={() => countEvent("route-walk")}
        aria-label={u.walkTo + " · " + t.walkLabel(garage.name, destination.name)}>
        <Footprints size={16} />{u.walkTo}
      </a>}
      <button type="button" className={"button outline park-here" + (parked ? " parked" : "")} onClick={onPark}>
        <CarFront size={17} />{parked ? u.saveHere : u.saveCar}
      </button>
    </div>
    {destination && <p className="help-text">{row.walk ? u.walkEstimate : u.straightLine}</p>}
    {status !== "restricted" && <StayCost row={row} language={language} visit={visit} start={start} />}
    {!stale && row.current !== null && garage.outlook && <GarageOutlook language={language} outlook={garage.outlook} />}
    <div className="rate-detail">
      <div className="rate-heading">
        <span>{later ? u.visitorRate : t.currentRate}</span>
        <a href={rate.url} target="_blank" rel="noreferrer">{t.rateSource}<ArrowUpRight size={13} /></a>
      </div>
      <strong>{rate.price}</strong>
      <p>{rate.detail}</p>
      {rate.eventNote && <p>{rate.eventNote}</p>}
      {rate.validation && <p><a href={HOSPITAL_PARKING_URL} target="_blank" rel="noreferrer">{rate.validation}</a></p>}
      <details>
        <summary>{t.rules}<ChevronDown size={16} /></summary>
        {rate.scheduleNote && <p>{rate.scheduleNote}</p>}
        {rate.otherRates.map(([label, price, detail]) => <p key={label}><strong>{label} · {price}</strong><br />{detail}</p>)}
        {rate.showMapHours && <p>{formatHours(garage, language)}</p>}
        <a href={source === "campus" ? CAMPUS_HOURS_URL : CITY_GARAGE_URL} target="_blank" rel="noreferrer">
          {t.official} <ArrowUpRight size={13} />
        </a>
      </details>
      <FacilityInfo row={row} language={language} />
    </div>
    {status !== "restricted" && estimate.cents !== null && <p className="fine-print">{u.feeNote}</p>}
  </>;
}
