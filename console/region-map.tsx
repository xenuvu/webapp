import {useMemo, useRef, useState} from "react";
import {geoNaturalEarth1, geoPath} from "d3-geo";
import {feature} from "topojson-client";
import world from "world-atlas/countries-110m.json";
import {Minus, Plus, RotateCcw} from "lucide-react";
import type {Session} from "./data";

const projection = geoNaturalEarth1().fitExtent([[24, 24], [976, 499]], {type:"Sphere"});
const path = geoPath(projection);
const land = feature(world, world.objects.countries).features;
const initial = {zoom: 1, x: 0, y: 0};
type Region = {id: string; xy: number[]; label: string; visitors: number; admins: number};

function plot(visitors: Session[], admins: Session[]) {
  const grouped = new Map<string, Region>();
  for (const [rows, kind] of [[visitors, "visitors"], [admins, "admins"]] as const) {
    for (const row of rows) {
      if (row.geo_lat == null || row.geo_lon == null || !Number.isFinite(row.geo_lat) || !Number.isFinite(row.geo_lon)) continue;
      const id = row.geo_lat + ":" + row.geo_lon;
      const xy = projection([row.geo_lon, row.geo_lat]);
      if (!xy) continue;
      const region = grouped.get(id) || {id, xy, label: row.location || "Ungefähre Region", visitors: 0, admins: 0};
      region[kind]++;
      grouped.set(id, region);
    }
  }
  return [...grouped.values()];
}
export function RegionMap({visitors, admins}: {visitors: Session[]; admins: Session[]}) {
  const dots = useMemo(() => plot(visitors, admins), [visitors, admins]);
  const [view, setView] = useState(initial);
  const [focus, setFocus] = useState<string | null>(null);
  const drag = useRef<{x: number; y: number; original: typeof initial} | null>(null);
  const selected = dots.find(dot => dot.id === focus);
  function zoom(delta: number) {
    setView(current => {
      const next = Math.min(5, Math.max(1, current.zoom + delta));
      if (next === 1) return initial;
      if (next === current.zoom) return current;
      const factor = next/current.zoom;
      return {zoom: next, x: 500 - (500-current.x)*factor, y: 260 - (260-current.y)*factor};
    });
  }
  return <section className="panel map-section">
    <div className="panel-head"><div><h2>Login-Regionen</h2><p>Ungefähre Netzstandorte der sichtbaren Sitzungen.</p></div>
      <div className="actions">
        <button className="button icon" aria-label="Verkleinern" disabled={view.zoom === 1} onClick={() => zoom(-.5)}><Minus/></button>
        <button className="button icon" aria-label="Vergrößern" disabled={view.zoom === 5} onClick={() => zoom(.5)}><Plus/></button>
        <button className="button icon" aria-label="Karte zurücksetzen" onClick={() => setView(initial)}><RotateCcw/></button>
      </div>
    </div>
    <svg className="world-map" viewBox="0 0 1000 520" aria-label="Weltkarte der Login-Regionen"
      onPointerDown={event => {
        if (view.zoom === 1 || (event.target as Element).closest("[data-marker]")) return;
        event.currentTarget.setPointerCapture(event.pointerId);
        drag.current = {x:event.clientX, y:event.clientY, original:view};
      }}
      onPointerMove={event => {
        if (!drag.current) return;
        const {x,y,original} = drag.current;
        const scale = 1000/event.currentTarget.getBoundingClientRect().width;
        setView({...original,
          x: Math.max(1000*(1-original.zoom), Math.min(0, original.x+(event.clientX-x)*scale)),
          y: Math.max(520*(1-original.zoom), Math.min(0, original.y+(event.clientY-y)*scale))});
      }}
      onPointerUp={() => {drag.current = null;}}
      onLostPointerCapture={() => {drag.current = null;}}>
      <g transform={`translate(${view.x} ${view.y}) scale(${view.zoom})`}>
        {land.map((country, index) => <path key={index} d={path(country) || ""}/>)}
        {dots.map(dot => <g key={dot.id} transform={`translate(${dot.xy[0]} ${dot.xy[1]})`}
          data-marker={dot.admins ? "admin" : "visitor"} role="button" aria-pressed={focus === dot.id}
          aria-label={dot.label} tabIndex={0} onClick={() => setFocus(dot.id)}
          onKeyDown={event => {
            if (event.key === "Enter" || event.key === " ") {event.preventDefault(); setFocus(dot.id);}
          }}><circle r={10/view.zoom}/><circle r={4.5/view.zoom}/></g>)}
      </g>
    </svg>
    <div className="region-list" aria-live="polite">
      {selected && <p><strong>{selected.label}</strong> · {selected.visitors} Besucher · {selected.admins} Admins</p>}
      {!dots.length && <p>Für die sichtbaren Sitzungen liegen keine Regionen vor.</p>}
      {dots.length > 0 && <div className="actions">{dots.slice(0, 18).map(dot => <button key={dot.id} className="button" aria-pressed={focus === dot.id} onClick={() => setFocus(dot.id)}>{dot.label}</button>)}</div>}
    </div>
  </section>;
}
