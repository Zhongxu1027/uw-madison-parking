import { useEffect, useMemo, useRef, useState } from "react";
import { ArrowUpRight, ChevronRight, CircleParking, Clock3, LocateFixed, MapPin, Search, X } from "lucide-react";
import data from "./data/buildings.json";
import { popularDestinations, searchBuildings, type Building } from "./buildings";
import { CAMPUS_MAP_URL, type Garage } from "./parking";
import { copy, type Language } from "./language";
import { shortName } from "./planner";
import { ui } from "./ui";

export const buildings: Building[] = data.map(row => ({
  ...row, point: [row.point[0], row.point[1]],
}));
const shortcuts = popularDestinations.flatMap(labels => {
  const place = buildings.find(building => building.id === labels.id);
  return place ? [{ labels, place }] : [];
});

type Choice =
  | { type: "location" }
  | { type: "garage"; garage: Garage }
  | { type: "popular" | "building" | "recent"; place: Building; label?: string };

function garageMatches(garages: Garage[], term: string) {
  const key = term.toLowerCase().replace(/停车场|号|车库|车场|#/g, " ").replace(/^lot(?=\d)/, "lot ").trim();
  const words = key.split(/\s+/);
  return garages.filter(garage => {
    const text = [garage.name, shortName(garage), garage.address, garage.lot ? "Lot " + garage.lot : "city 市营 400 N. Frances Street"].join(" ").toLowerCase();
    return words.every(word => text.includes(word));
  }).sort((a, b) => Number(b.lot === key) - Number(a.lot === key));
}

interface Props {
  language: Language;
  destination: Building | null;
  garages: Garage[];
  recent: string[];
  onForget: () => void;
  onChange: (place: Building | null) => void;
  onSelect: (id: string) => void;
  onLocate: () => void;
  locating: boolean;
}

export default function BuildingSearch({ language, destination, garages, recent, onForget, onChange, onSelect, onLocate, locating }: Props) {
  const t = copy[language], u = ui[language];
  const [query, setQuery] = useState("");
  const [open, setOpen] = useState(false);
  const [active, setActive] = useState(-1);
  const input = useRef<HTMLInputElement>(null);
  const menu = useRef<HTMLDivElement>(null);
  const term = query.trim();
  const choices = useMemo(() => {
    if (!open) return [];
    const options: Choice[] = [];
    if (!term) {
      options.push({ type: "location" });
      for (const id of recent) {
        const place = buildings.find(item => item.id === id);
        if (place) options.push({ type: "recent", place });
      }
      for (const { labels, place } of shortcuts) options.push({
        type: "popular", place, label: language === "zh-CN" ? labels.zhLabel ?? labels.en : labels.en,
      });
    } else {
      const hits = garageMatches(garages, term);
      const matches = searchBuildings(buildings, term);
      const number = /^\d+$/.test(term) ? term.padStart(4, "0") : null;
      const lotsFirst = /^(lot|parking|garage|ramp|停车场|#)|号|车库/i.test(term) ||
        hits.some(g => g.lot === term || shortName(g).toLowerCase() === term.toLowerCase()) ||
        !matches.some(place => place.id === number || place.name.toLowerCase().includes(term.toLowerCase()));
      const lots = hits.map(garage => ({ type: "garage" as const, garage }));
      const places = matches.map(place => ({ type: "building" as const, place }));
      options.push(...(lotsFirst ? [...lots, ...places] : [...places.slice(0, 5), ...lots, ...places.slice(5)]));
    }
    return options;
  }, [language, term, open, recent, garages]);

  useEffect(() => {
    const shortcut = (event: KeyboardEvent) => {
      if (event.key !== "/" || event.altKey || event.ctrlKey || event.metaKey || event.isComposing ||
          (event.target as HTMLElement)?.closest("input,textarea,select,[contenteditable]") ||
          document.querySelector("dialog[open]") || input.current?.closest("[inert]")) return;
      event.preventDefault();
      input.current?.focus();
    };
    document.addEventListener("keydown", shortcut);
    return () => document.removeEventListener("keydown", shortcut);
  }, []);
  useEffect(() => {
    if (!open) return;
    if (active >= 0) menu.current?.querySelector("#search-choice-" + active)?.scrollIntoView({ block: "nearest" });
    else if (menu.current) menu.current.scrollTop = 0;
  }, [open, active, term]);

  function close() {
    setOpen(false);
    setActive(-1);
    setQuery("");
  }
  function select(choice: Choice) {
    close();
    input.current?.blur();
    if (choice.type === "location") onLocate();
    else if (choice.type === "garage") onSelect(choice.garage.id);
    else onChange(choice.place);
  }
  const current = destination && !destination.id ? u.location : destination?.name ?? "";
  const headings = { building: u.places, popular: u.popular, recent: u.recent, garage: u.findLot, location: "" };

  return <div className="building-finder" onBlur={event => {
    if (!event.currentTarget.contains(event.relatedTarget)) close();
  }}>
    <div className={"search-field" + (destination && !open ? " has-place" : "")}>
      {destination && !open ? <MapPin size={20} aria-hidden="true" /> : <Search size={19} aria-hidden="true" />}
      <input id="building-search" ref={input} value={open ? query : current} autoComplete="off" spellCheck={false}
        type="text" inputMode="search" enterKeyHint="search" aria-label={u.searchLabel}
        role="combobox" aria-autocomplete="list" aria-controls="building-options" aria-expanded={open}
        aria-activedescendant={open && choices[active] ? "search-choice-" + active : undefined}
        placeholder={u.searchHint}
        onFocus={() => { setOpen(true); setActive(-1); }}
        onClick={() => setOpen(true)}
        onChange={event => { setQuery(event.target.value); setOpen(true); setActive(-1); }}
        onKeyDown={event => {
          if (event.nativeEvent.isComposing) return;
          if (event.key === "Escape") { event.stopPropagation(); close(); input.current?.blur(); return; }
          if (event.key === "ArrowDown" || event.key === "ArrowUp") {
            event.preventDefault();
            setOpen(true);
            const last = choices.length - 1;
            setActive(index => event.key === "ArrowDown" ? Math.min(index + 1, last) : index < 0 ? last : Math.max(0, index - 1));
          } else if (event.key === "Enter" && open && choices.length && (term || active >= 0)) {
            event.preventDefault();
            select(choices[active] ?? choices[0]);
          }
        }} />
      {(query || destination) ? <button type="button" className="icon-button clear-search" aria-label={t.clear}
        onMouseDown={event => event.preventDefault()} onClick={() => {
          if (query) { setQuery(""); setActive(-1); input.current?.focus(); return; }
          close(); input.current?.blur(); onChange(null);
        }}><X size={18} /></button> : <kbd aria-hidden="true">/</kbd>}
    </div>
    <div className="search-menu" hidden={!open} ref={menu}>
      {!choices.length && open && <p role="status">{u.noResults}</p>}
      <div id="building-options" role="listbox" aria-label={u.searchLabel}>
        {choices.map((choice, i) => {
          const type = choice.type;
          const isPopular = type === "popular";
          const group = i === 0 || choices[i - 1].type !== type;
          const title = type === "location" ? locating ? u.locating : u.useLocation :
            type === "garage" ? shortName(choice.garage) : choice.label ?? choice.place.name;
          const detail = type === "location" ? "" : type === "garage" ? choice.garage.address :
            isPopular ? "" : choice.place.address;
          const Icon = type === "location" ? LocateFixed : type === "garage" ? CircleParking : type === "recent" ? Clock3 : MapPin;
          return <div key={i} className={"search-entry " + type + (group ? " first" : "")} role="presentation">
            {group && type !== "location" && <div className="option-group">
              {headings[type]}
              {type === "recent" && <button type="button" onMouseDown={e => e.preventDefault()}
                onClick={() => { input.current?.focus(); onForget(); setActive(-1); }}>{u.clearAll}</button>}
            </div>}
            <div id={"search-choice-" + i} role="option" aria-selected={active === i}
              onMouseDown={event => event.preventDefault()} onClick={() => select(choice)}>
              {!isPopular && <Icon size={17} aria-hidden="true" />}
              <span><strong>{title}</strong>{detail && <small>{detail}</small>}</span>
              {type === "garage" ? <b>{choice.garage.lot ? t.lot(choice.garage.lot) : t.cityLot}</b> :
                type === "building" ? <b>{choice.place.id}</b> : !isPopular && <ChevronRight size={15} />}
            </div>
          </div>;
        })}
      </div>
      <a className="directory-link" href={new URL("buildings/", CAMPUS_MAP_URL).href} target="_blank" rel="noreferrer">
        {t.directory} <ArrowUpRight size={13} />
      </a>
    </div>
  </div>;
}
