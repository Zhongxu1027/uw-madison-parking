import { useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { ArrowUpRight, Check, MapPin, RotateCcw, Search, X } from "lucide-react";
import data from "./data/buildings.json";
import { popularDestinations, searchBuildings, type Building, type Shortcut } from "./buildings";
import { CAMPUS_MAP_URL } from "./parking";
import { copy, type Language } from "./language";

export const buildings: Building[] = data.map(row => ({
  ...row, point: [row.point[0], row.point[1]],
}));
const shortcuts = popularDestinations.flatMap(labels => {
  const place = buildings.find(building => building.id === labels.id);
  return place ? [{ labels, place }] : [];
});

export default function BuildingSearch({ language, destination, onChange, children }: {
  language: Language; children?: ReactNode;
  destination: Building | null; onChange: (place: Building | null) => void;
}) {
  const t = copy[language];
  const [query, setQuery] = useState(destination?.name ?? "");
  const [shortcut, setShortcut] = useState<Shortcut>();
  const selectedAlias = language === "zh-CN" ? shortcut?.zhLabel ?? shortcut?.en : shortcut?.en;
  const [open, setOpen] = useState(false);
  const [active, setActive] = useState(-1);
  const input = useRef<HTMLInputElement>(null);
  const activeOption = useRef<HTMLLIElement>(null);
  const matches = useMemo(() => searchBuildings(buildings, query), [query]);

  useEffect(() => {
    if (open && active >= 0) activeOption.current?.scrollIntoView({ block: "nearest" });
  }, [open, active]);

  function select(place: Building | null, label?: Shortcut) {
    const selected = label ?? popularDestinations.find(item => item.id === place?.id &&
      [item.en, item.zhLabel, item.zhParts.join("")].some(name => name?.toLowerCase() === query.trim().toLowerCase()));
    setShortcut(selected);
    setQuery(selected?.en ?? place?.name ?? "");
    onChange(place);
    setOpen(false);
    setActive(-1);
  }

  return (
    <div className="destinations">
      <div className="search-heading">
        <label htmlFor="building-search" className="destination-label"><MapPin size={17} aria-hidden="true" />{t.search}</label>
        <a href={new URL("buildings/", CAMPUS_MAP_URL).href} target="_blank" rel="noreferrer">{t.directory} <ArrowUpRight size={13} aria-hidden="true" /></a>
      </div>
      <div className="building-finder" onBlur={event => {
        if (!event.currentTarget.contains(event.relatedTarget)) setOpen(false);
      }}>
        <div className="search-field">
          <Search size={19} aria-hidden="true" />
          <input id="building-search" ref={input} type="text" value={query} autoComplete="off"
            role="combobox" aria-autocomplete="list" aria-controls="building-options" aria-expanded={open}
            aria-activedescendant={open && active >= 0 ? `building-option-${matches[active]?.id}` : undefined}
            placeholder={t.placeholder}
            onFocus={() => { setOpen(true); setActive(-1); }}
            onClick={() => setOpen(true)}
            onChange={event => { setQuery(event.target.value); setOpen(true); setActive(-1); }}
            onKeyDown={event => {
              if (event.nativeEvent.isComposing) return;
              if (event.key === "Escape") { setOpen(false); setActive(-1); return; }
              if (event.key === "ArrowDown" || event.key === "ArrowUp") {
                event.preventDefault(); setOpen(true);
                const last = matches.length - 1;
                setActive(index => event.key === "ArrowDown" ? Math.min(index + 1, last) : index < 0 ? last : Math.max(0, index - 1));
              } else if (event.key === "Enter" && open && matches.length) {
                event.preventDefault(); select(matches[Math.max(0, active)]);
              }
            }} />
          {(query || destination) && <button type="button" className="clear-search" aria-label={t.clear}
            onClick={() => { select(null); input.current?.focus(); setOpen(true); }}><X size={17} /></button>}
        </div>
        <div className="search-menu" hidden={!open}>
          <div className="match-count" role="status">{matches.length ? t.matches(matches.length) : t.noMatches}</div>
          <ul id="building-options" role="listbox" aria-label={t.buildings}>
            {open && matches.map((place, index) => (
              <li id={`building-option-${place.id}`} key={place.id} role="option"
                aria-selected={active === index} ref={active === index ? activeOption : undefined}
                onMouseDown={event => event.preventDefault()} onClick={() => select(place)}>
                <span><strong>{place.name}</strong><small>{place.address}</small></span>
                <span className="building-number">{place.id}{destination?.id === place.id && <Check size={14} />}</span>
              </li>
            ))}
          </ul>
        </div>
      </div>
      <div className="shortcut-heading">
        <span id="shortcut-label">{t.shortcuts}</span>
        <button type="button" className="reset-destination" disabled={!destination && !query}
          onClick={() => select(null)}><RotateCcw size={14} aria-hidden="true" />{t.all}</button>
      </div>
      <div className="destination-options" role="group" aria-labelledby="shortcut-label">
        {shortcuts.map(({ place, labels }) => (
          <button key={place.id} type="button" title={place.name} aria-pressed={destination?.id === place.id}
            onClick={() => select(place, labels)}>
            {language === "zh-CN" ? labels.zhLabel ?? labels.en : labels.en}
          </button>
        ))}
      </div>
      {destination && <div className="selected-place" role="status">
        <span><strong>{selectedAlias ?? destination.name}</strong>
          {shortcut && shortcut.en !== destination.name && ` · ${shortcut.inside ? t.inside(destination.name) : destination.name}`}
          {destination.address && ` · ${destination.address}`}</span>
        <a href={`${CAMPUS_MAP_URL}?initObj=${encodeURIComponent(destination.id)}`} rel="noreferrer" target="_blank">{t.mapPlace} <ArrowUpRight size={13} aria-hidden="true" /></a>
      </div>}
      {destination && children}
    </div>
  );
}
