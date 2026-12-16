import { useLayoutEffect, useMemo, useRef, useState } from "react";
import {
  BookOpen, CarFront, CircleParking, Cross, DollarSign, Expand, GraduationCap, Landmark,
  Footprints, LocateFixed, Maximize2, Minimize2, Minus, Plus, Scan, Trophy, X, type LucideIcon,
} from "lucide-react";
import type { Building } from "../buildings";
import { copy, type Language } from "../language";
import { statusText, ui } from "../ui";
import { shortName, type PlannedRow } from "../planner";
import { project, type CampusMapData, type Point } from "./geometry";
import { MAX_ZOOM, minimumScale, screen } from "./layout";
import { paintMap } from "./drawing";
import { mapLayout, markerText, tones, type Metric } from "./markers";
import { useMapView } from "./useMapView";

type Props = {
  data: CampusMapData | null;
  failed: boolean;
  retry: () => void;
  buildings: Building[];
  rows: PlannedRow[];
  language: Language;
  destination: Building | null;
  selected: string | null;
  hovered: string | null;
  parked: string | null;
  predicted: boolean;
  returning: boolean;
  expanded: boolean;
  onExpand: () => void;
  onHover: (id: string | null) => void;
  onSelect: (id: string) => void;
  onDestination: (place: Building) => void;
  onLocate: () => void;
  locating: boolean;
};

const symbols: Record<string, LucideIcon> = { building: Landmark, hospital: Cross, stadium: Trophy, library: BookOpen };

function viewPoints(rows: PlannedRow[], place: Building | null, selected: string | null) {
  const selection = rows.find(row => row.garage.id === selected);
  const nearby = place && !selection ?
    [...rows].sort((a, b) => a.distance! - b.distance!).slice(0, 4) : rows;
  const points = (selection ? [selection] : nearby).map(row => project(row.garage.coordinates));
  if (place) points.push(project(place.point));
  return points;
}

function scaleBar(scale: number) {
  const metres = [5, 10, 20, 50, 100, 200, 500, 1000].filter(m => m * scale <= 92).at(-1) ?? 5;
  return <div className="scale-bar" style={{ width: metres * scale }} aria-hidden="true">{metres} m</div>;
}

export default function CampusMap(props: Props) {
  const { data, failed, rows, buildings, language, destination, selected, hovered, predicted, expanded, parked, returning } = props;
  const u = ui[language], t = copy[language];
  const noForecast = rows.length > 0 && !rows.some(row => row.count !== null);
  const [choice, setChoice] = useState<Metric | null>(null);
  const metric = choice ?? (noForecast ? "price" : "spaces");
  useLayoutEffect(() => setChoice(null), [predicted, noForecast]);
  const canvas = useRef<HTMLCanvasElement>(null);
  const bounds = useMemo(() => viewPoints(rows, destination, selected), [rows, destination, selected]);
  const focus = [destination?.point, selected, rows.map(row => row.garage.id).sort().join()].join("/");
  const { container, surface, size, view, interactions, reset, zoomBy } = useMapView(bounds, focus, expanded);
  useLayoutEffect(() => {
    if (expanded) surface.current?.focus({ preventScroll: true });
  }, [expanded, surface]);
  const { center: [cx, cy], scale } = view;
  const suggested = destination ? (rows.find(row => row.recommended) ??
    rows.find(row => row.status !== "restricted" && row.status !== "full"))?.garage.id : undefined;
  const separate = selected ?? suggested ?? parked ?? undefined;
  const layout = useMemo(() => mapLayout(size, { center: [cx, cy], scale }, rows, destination, buildings, language, metric, predicted, separate, parked ?? undefined, returning),
    [size, cx, cy, scale, rows, destination, buildings, language, metric, predicted, separate, parked, returning]);
  const { pins, groups, occupied, labels, target, small } = layout;
  useLayoutEffect(() => {
    if (!canvas.current || !data || !size.width) return;
    paintMap(canvas.current, data, { center: [cx, cy], scale }, size, occupied);
  }, [data, cx, cy, scale, size, occupied]);

  const active = hovered ?? selected ?? suggested;
  const route = rows.find(row => row.garage.id === active);
  const path = route?.status === "restricted" && route.garage.id !== parked ? null : route?.walk?.path;
  const pixels = (p: Point) => screen(p, view, size).join(",");
  const line = route && path?.length && target ?
    [pixels(project(route.garage.coordinates)), ...path.map(pixels), target.join(",")].join(" ") : null;
  const rowsById = new Map(rows.map(row => [row.garage.id, row]));
  const tooltip = !small && hovered && pins.find(pin => pin.id === hovered);
  const label = expanded ? u.collapse : u.expand;

  return (
    <section ref={container} aria-label={u.map} className={"campus-map" + (small ? " compact-map" : "")}>
      <div className="map-surface" ref={surface} role="group" aria-label={u.mapHelp} tabIndex={0} {...interactions}>
        <canvas ref={canvas} aria-hidden="true" />
        {data && labels.map(({ building, name, type, box }) => {
          const Icon = symbols[type] ?? GraduationCap;
          return <button type="button" key={building.id} tabIndex={-1} className={"landmark " + type}
            style={{ left: box.x, top: box.y, width: box.width, height: box.height }}
            onClick={() => props.onDestination(building)} title={building.name}>
            {!small && <span><Icon size={13} strokeWidth={2.3} aria-hidden="true" /></span>}{name}
          </button>;
        })}
        <svg className="map-lines" width={size.width} height={size.height} aria-hidden="true">
          {line && <g className="walk-path">
            <polyline points={line} strokeWidth="6" stroke="white" />
            <polyline points={line} strokeWidth="3.5" stroke="var(--accent)" strokeDasharray="3 6" />
          </g>}
          {pins.map(({ id, x, y, width, height, moved, anchor: [px, py] }) => moved &&
            <g key={id} className={"pin-stem " + (groups.has(id) ? "group" : tones[rowsById.get(id)!.status])}>
              <line x1={x + width / 2} y1={y + height / 2} x2={px} y2={py} stroke="white" strokeWidth={4} />
              <line x1={x + width / 2} y1={y + height / 2} x2={px} y2={py} stroke="currentColor" strokeWidth={2} />
              <circle cx={px} cy={py} r="3.4" fill="currentColor" stroke="white" strokeWidth="1.4" />
            </g>)}
        </svg>
        {pins.map(({ id, x, y, width, height, moved }) => {
          const group = groups.get(id);
          if (group) {
            return <button key={id} type="button" className={"map-pin group" + (moved ? " shifted" : "")}
              aria-label={u.zoomIn + " · " + u.locations(group.length)}
              onClick={() => reset(group.map(key => project(rowsById.get(key)!.garage.coordinates)))}
              style={{ left: x, top: y, width, height }}>
              {group.length}{language === "en" ? " lots" : " 处"}
            </button>;
          }
          const row = rowsById.get(id)!;
          const value = markerText(row, metric, language, predicted);
          const text = row.count === null ? statusText(row, language, predicted)
            : (predicted ? t.trendEstimate + " " : "") + t.openSpaces(row.count);
          const title = (parked === id ? u.myCar + " · " : "") + row.garage.name +
            (returning ? "" : " · " + (metric === "price" ? value + " · " : "") + text);
          return (
            <button key={id} type="button" aria-label={title} aria-pressed={id === selected}
              className={["map-pin", tones[row.status], id === active ? "highlight" : "", moved ? "shifted" : ""].join(" ")}
              data-id={id} style={{ left: x, top: y, width, height }}
              onMouseEnter={() => props.onHover(id)} onMouseLeave={() => props.onHover(null)}
              onFocus={() => props.onHover(id)} onBlur={() => props.onHover(null)}
              onClick={() => props.onSelect(id)}>
              {parked === id && <CarFront size={returning ? 18 : 15} aria-hidden="true" />}
              {!returning && value}
            </button>
          );
        })}
        {target && destination && <div className={"target-pin" + (destination.id ? "" : " user-pin")}
          style={{ left: target[0], top: target[1] }} role="img" aria-label={u.locationMarker + " · " + destination.name}>
          <span />
        </div>}
        {!returning && tooltip && route && <div className="map-tooltip" role="tooltip"
          style={{ left: Math.max(123, Math.min(size.width - 123, tooltip.x + tooltip.width / 2)),
            top: tooltip.y > 114 ? tooltip.y - 12 : tooltip.y + tooltip.height + 14 }}
          data-above={tooltip.y > 114}>
          <strong>{shortName(route.garage)}</strong>
          <small>{route.garage.lot ? t.lot(route.garage.lot) : t.cityLot}
            {route.minutes !== null && " · " + u.minuteWalk(route.minutes)} · {statusText(route, language, predicted)}
          </small>
        </div>}
      </div>
      {data && <>
        {returning && rows[0]?.minutes ? <div className="map-toggle map-control car-distance">
          <Footprints size={17} />{u.minuteWalk(rows[0].minutes)}
        </div> : <div className="map-toggle map-control" role="group" aria-label={u.view}>
          <button type="button" onClick={() => setChoice("spaces")} aria-pressed={metric === "spaces"}>
            <CircleParking size={17} aria-hidden="true" />{predicted ? t.trendEstimate : u.spaces}
          </button>
          <button type="button" onClick={() => setChoice("price")} aria-pressed={metric === "price"}>
            <DollarSign size={16} aria-hidden="true" />{u.price}
          </button>
        </div>}
        <button type="button" className="map-control expand-map" onClick={props.onExpand} title={label} aria-label={label}>
          {expanded ? <Minimize2 size={20} /> : <Maximize2 size={20} />}
        </button>
        <div className="map-buttons">
          <button type="button" className="map-control" onClick={() => reset(viewPoints(rows, null, null).concat(destination ? [project(destination.point)] : []))}
            title={u.fit} aria-label={u.fit}><Scan size={21} /></button>
          <button type="button" className="map-control" disabled={props.locating} onClick={props.onLocate} title={u.useLocation} aria-label={u.useLocation}>
            <LocateFixed size={20} className={props.locating ? "spinning" : ""} />
          </button>
          <div className="map-control zoom-controls">
            <button type="button" onClick={() => zoomBy(1.45)} disabled={scale >= MAX_ZOOM} title={u.zoomIn} aria-label={u.zoomIn}><Plus size={20} /></button>
            <button type="button" onClick={() => zoomBy(1 / 1.45)} disabled={scale <= minimumScale(size)} title={u.zoomOut} aria-label={u.zoomOut}><Minus size={20} /></button>
          </div>
        </div>
        {expanded && <button type="button" className="close-map" onClick={props.onExpand}><X size={16} />{u.collapse}</button>}
        {!returning && <div className="legend map-control" aria-label={u.mapKey}>
          <span><i className="open" />{u.available}</span><span><i className="warning" />{u.low}</span>
          <span><i className="full" />{t.full}</span><span><i className="unknown" />{u.noCount}</span>
        </div>}
        {scaleBar(scale)}
        <a className="attribution" href="https://www.openstreetmap.org/copyright" target="_blank" rel="noreferrer">© OpenStreetMap contributors</a>
      </>}
      {!data && <div className="map-placeholder" role="status">
        <Expand size={24} />{failed ? u.mapError : u.mapLoading}
        {failed && <button type="button" className="button outline" onClick={props.retry}>{u.retry}</button>}
      </div>}
    </section>
  );
}
