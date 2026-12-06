import { useMemo, useRef, useState } from "react"
import { geoMercator, geoPath } from "d3-geo"
import { feature } from "topojson-client"
import topology from "world-atlas/countries-110m.json"
import { Minus, Plus, RotateCcw, MapPin, LocateFixed } from "lucide-react"
import { DashboardButton, DashboardFilterMenu } from "./components/block/dashboard-shell"
import { Card, CardHeader, CardTitle, CardDescription, CardContent } from "./components/ui/card"
import { Badge } from "./components/ui/badge"
import { Empty, EmptyHeader, EmptyTitle, EmptyDescription } from "./components/ui/empty"

const world = feature(topology, topology.objects.countries)
const projection = geoMercator().scale(145).translate([500, 300]).clipExtent([[0,0],[1000,600]])
const path = geoPath(projection)
const geography = world.features.map((f,i)=>({id:String(f.id??i),d:path(f)}))
const presets={world:[500,300,1],europe:[532,145,3.8],germany:[526,144,10]}
const scopes=[{value:"all",label:"Alle Sitzungen"},{value:"visitor",label:"Besucher"},{value:"admin",label:"Admins"}]
const regions=[{value:"world",label:"Welt"},{value:"europe",label:"Europa"},{value:"germany",label:"Deutschland"}]
const valid=r=>typeof r.geo_lat==="number"&&typeof r.geo_lon==="number"&&Number.isFinite(r.geo_lat)&&Number.isFinite(r.geo_lon)&&Math.abs(r.geo_lat)<=85&&Math.abs(r.geo_lon)<=180
const label=r=>r.alias||r.name||"Unbekannt"
const format=t=>t?new Date(t*1000).toLocaleString("de-DE",{dateStyle:"short",timeStyle:"short",timeZone:"Europe/Berlin"}):"–"
export function LoginMap({visitors,admins}){
 const [scope,setScope]=useState("all"),[region,setRegion]=useState("world"),[camera,setCamera]=useState(presets.world),[selected,setSelected]=useState(null);
 const svg=useRef(null),drag=useRef(null)
 const all=useMemo(()=>[...visitors.map(r=>({...r,kind:"visitor"})),...admins.map(r=>({...r,kind:"admin"}))].filter(r=>scope==="all"||scope===r.kind),[visitors,admins,scope])
 const groups=useMemo(()=>{const m=new Map();for(const r of all.filter(valid)){const id=r.geo_lat+":"+r.geo_lon;const pt=projection([r.geo_lon,r.geo_lat]);if(!pt)continue;const group=m.get(id)||{id,pt,rows:[]};group.rows.push(r);m.set(id,group)}return [...m.values()]},[all])
 const picked=groups.find(g=>g.id===selected)
 const [cx,cy,z]=camera, w=1000/z,h=600/z
 function zoom(factor){setCamera(([x,y,s])=>[x,y,Math.max(1,Math.min(24,s*factor))])}
 function changeRegion(r){setRegion(r);setSelected(null);setCamera(presets[r])}
 function focus(g){setSelected(g.id);setCamera([g.pt[0],g.pt[1],Math.max(z,9)])}
 function pan(dx,dy){setCamera(([x,y,s])=>[Math.max(0,Math.min(1000,x+dx)),Math.max(0,Math.min(600,y+dy)),s])}
 return <div className="grid gap-4 xl:grid-cols-[minmax(0,1.9fr)_minmax(260px,1fr)]">
  <Card className="min-w-0"><CardHeader><CardTitle role="heading" aria-level={3}>Login-Regionen</CardTitle><CardDescription>Grobe IP-Regionen, keine GPS-Positionen oder Wohnadressen.</CardDescription></CardHeader><CardContent className="grid gap-4">
  <div className="flex flex-wrap gap-2"><DashboardFilterMenu label="Sicht" value={scope} options={scopes} onValueChange={v=>{setScope(v);setSelected(null)}}/><DashboardFilterMenu label="Region" value={region} options={regions} onValueChange={changeRegion}/><div className="ml-auto flex gap-1"><DashboardButton size="icon" aria-label="Vergrößern" onClick={()=>zoom(1.5)}><Plus/></DashboardButton><DashboardButton size="icon" aria-label="Verkleinern" onClick={()=>zoom(1/1.5)}><Minus/></DashboardButton><DashboardButton size="icon" aria-label="Karte zurücksetzen" onClick={()=>changeRegion("world")}><RotateCcw/></DashboardButton></div></div>
  <div className="map-viewport"><svg ref={svg} role="group" aria-label="Interaktive Weltkarte, Pfeiltasten zum Verschieben, Plus und Minus zum Zoomen" tabIndex={0} viewBox={[(cx-w/2),(cy-h/2),w,h].join(" ")} onKeyDown={e=>{if(e.target!==e.currentTarget)return;const d=80/z;if(e.key==="+"){e.preventDefault();zoom(1.5)}else if(e.key==="-"){e.preventDefault();zoom(1/1.5)}else if(e.key.startsWith("Arrow")){e.preventDefault();pan(e.key==="ArrowLeft"?-d:e.key==="ArrowRight"?d:0,e.key==="ArrowUp"?-d:e.key==="ArrowDown"?d:0)}}} onPointerDown={e=>{if(e.button!==0||e.target.closest("[data-pin]"))return;const rect=e.currentTarget.getBoundingClientRect();const scale=Math.min(rect.width/w,rect.height/h);drag.current={x:e.clientX,y:e.clientY,cx,cy,scale,id:e.pointerId};e.currentTarget.setPointerCapture(e.pointerId)}} onPointerMove={e=>{const d=drag.current;if(!d||d.id!==e.pointerId)return;setCamera([Math.max(0,Math.min(1000,d.cx-(e.clientX-d.x)/d.scale)),Math.max(0,Math.min(600,d.cy-(e.clientY-d.y)/d.scale)),z])}} onPointerUp={()=>{drag.current=null}} onPointerCancel={()=>{drag.current=null}} onLostPointerCapture={()=>{drag.current=null}}>
    <rect x="-2000" y="-2000" width="5000" height="5000" fill="var(--map-ocean)"/>
    <g fill="var(--map-land)" stroke="var(--map-line)" strokeWidth={0.65/z}>{geography.map(f=><path key={f.id} d={f.d||""}/>)}</g>
    {groups.map(g=>{const a=g.rows.some(r=>r.kind==="admin"),b=g.rows.some(r=>r.kind==="visitor"),color=a&&b?"#c084fc":a?"#fb7185":"#60a5fa";return <g key={g.id} data-pin="" role="button" tabIndex={0} aria-label={g.rows.length+" Anmeldungen: "+g.rows.map(r=>r.location||label(r)).join(", ")} aria-pressed={selected===g.id} transform={"translate("+g.pt[0]+","+g.pt[1]+") scale("+1/z+")"} onClick={()=>focus(g)} onKeyDown={e=>{if(e.key==="Enter"||e.key===" "){e.preventDefault();focus(g)}}} className="cursor-pointer outline-none"><circle r={15} fill={color} opacity=".2"/><circle r={8} fill={color} stroke={selected===g.id?"#fff":"#141820"} strokeWidth={selected===g.id?3:2}/>{g.rows.length>1&&<text y="3" textAnchor="middle" fill="#111" fontSize="8" fontWeight="bold">{g.rows.length}</text>}{z>=6&&<text y="-19" textAnchor="middle" fontSize="11" fill="#f3f4f6" stroke="#141820" strokeWidth="3" paintOrder="stroke">{g.rows[0].location?.split(",")[0]||"Region"}</text>}</g>})}
  </svg></div>
  <div className="flex flex-wrap gap-3 text-xs text-muted-foreground"><span className="flex items-center gap-1"><i className="size-2 rounded-full bg-blue-400"/>Besucher</span><span className="flex items-center gap-1"><i className="size-2 rounded-full bg-rose-400"/>Admin</span><span className="flex items-center gap-1"><i className="size-2 rounded-full bg-purple-400"/>Beide</span><span className="ml-auto">Natural Earth · 1:110m</span></div>
  <p className="text-xs text-muted-foreground">{all.filter(valid).length} mit Koordinaten · {all.filter(r=>!valid(r)).length} ohne Koordinaten. Karte ziehen oder Zoom-Schaltflächen verwenden.</p></CardContent></Card>
  <Card className="min-w-0"><CardHeader><CardTitle role="heading" aria-level={3}>{picked?"Ausgewählte Region":"Standorte"}</CardTitle><CardDescription>{picked?picked.rows.length+" Anmeldungen in dieser Region":groups.length+" Regionen mit verfügbaren Koordinaten"}</CardDescription></CardHeader><CardContent className="grid gap-2 max-h-[600px] overflow-auto">
  {picked&&<DashboardButton onClick={()=>setSelected(null)}>Alle Regionen anzeigen</DashboardButton>}
  {(picked?picked.rows:groups.flatMap(g=>g.rows.map(r=>({...r,group:g})))).map(r=><div key={r.kind+":"+r.session_id} className="flex items-start gap-3 rounded-lg border p-3"><MapPin className={"mt-0.5 size-4 shrink-0 "+(r.kind==="admin"?"text-rose-400":"text-blue-400")}/><div className="min-w-0 flex-1"><div className="break-words text-sm font-medium">{label(r)}</div><p className="break-words text-xs text-muted-foreground">{r.location||"Unbekannte IP-Region"}</p><p className="text-xs text-muted-foreground">{format(r.signed_in)}</p></div>{r.group?<DashboardButton size="icon" aria-label={"Region von "+label(r)+" anzeigen"} onClick={()=>focus(r.group)}><LocateFixed/></DashboardButton>:<Badge variant="outline">{r.kind==="admin"?"Admin":"Besucher"}</Badge>}</div>)}
  {!groups.length&&<Empty><EmptyHeader><EmptyTitle>Keine Standortdaten</EmptyTitle><EmptyDescription>Es liegen keine Kartendaten für diesen Filter vor.</EmptyDescription></EmptyHeader></Empty>}
  </CardContent></Card>
 </div>
}
