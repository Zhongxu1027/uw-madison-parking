import { useEffect, useMemo, useRef, useState } from "react";
import { ArrowUpRight, Check, MapPin, Search, X } from "lucide-react";
import data from "./data/buildings.json";
import { searchBuildings, type Building } from "./buildings";
import { CAMPUS_MAP_URL } from "./parking";

export const buildings: Building[] = data.map(row => ({
  ...row, point: [row.point[0], row.point[1]],
}));
const shortcuts = ["0088", "0008", "0212", buildings.find(place => place.name === "Kohl Center")?.id]
  .map(id => buildings.find(place => place.id === id)).filter((place): place is Building => !!place);

export default function BuildingSearch({ destination, onChange }: {
  destination: Building | null; onChange: (place: Building | null) => void;
}) {
  const [query, setQuery] = useState(destination?.name ?? "");
  const [open, setOpen] = useState(false);
  const [active, setActive] = useState(-1);
  const input = useRef<HTMLInputElement>(null);
  const activeOption = useRef<HTMLLIElement>(null);
  const matches = useMemo(() => searchBuildings(buildings, query), [query]);

  useEffect(() => {
    if (open && active >= 0) activeOption.current?.scrollIntoView({ block: "nearest" });
  }, [open, active]);

  function select(place: Building | null) {
    setQuery(place?.name ?? "");
    onChange(place);
    setOpen(false);
    setActive(-1);
  }

  return (
    <div className="destinations">
      <div className="search-heading">
        <label htmlFor="building-search" className="destination-label"><MapPin size={17} aria-hidden="true" />你要去哪栋楼？</label>
        <a href={new URL("buildings/", CAMPUS_MAP_URL).href} target="_blank" rel="noreferrer">校园楼宇目录 <ArrowUpRight size={13} aria-hidden="true" /></a>
      </div>
      <div className="building-finder" onBlur={event => {
        if (!event.currentTarget.contains(event.relatedTarget)) setOpen(false);
      }}>
        <div className="search-field">
          <Search size={19} aria-hidden="true" />
          <input id="building-search" ref={input} type="text" value={query} autoComplete="off"
            role="combobox" aria-autocomplete="list" aria-controls="building-options" aria-expanded={open}
            aria-activedescendant={open && active >= 0 ? `building-option-${matches[active]?.id}` : undefined}
            placeholder="搜索楼名、地址或楼号，如 Bascom Hall"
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
          {(query || destination) && <button type="button" className="clear-search" aria-label="清除搜索并查看全部车库"
            onClick={() => { select(null); input.current?.focus(); setOpen(true); }}><X size={17} /></button>}
        </div>
        <div className="search-menu" hidden={!open}>
          <div className="match-count" role="status">{matches.length ? `${matches.length} 栋楼` : "没有找到匹配的楼宇。试试英文楼名、街道或楼号。"}</div>
          <ul id="building-options" role="listbox" aria-label="校园楼宇">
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
      <div className="destination-options" role="group" aria-label="常用目的地">
        <button type="button" aria-pressed={!destination} onClick={() => select(null)}>全部车库</button>
        {shortcuts.map(place => <button key={place.id} type="button" aria-pressed={destination?.id === place.id}
          onClick={() => select(place)}>{place.name}</button>)}
      </div>
      {destination && <div className="selected-place" role="status">
        <span><strong>{destination.name}</strong>{destination.address && ` · ${destination.address}`}</span>
        <a href={`${CAMPUS_MAP_URL}?initObj=${encodeURIComponent(destination.id)}`} rel="noreferrer" target="_blank">在校园地图查看 <ArrowUpRight size={13} aria-hidden="true" /></a>
      </div>}
    </div>
  );
}
