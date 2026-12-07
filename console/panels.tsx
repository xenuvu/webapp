import {useEffect, useRef, useState} from "react";
import {Area, AreaChart, Bar, BarChart, CartesianGrid, ResponsiveContainer, Tooltip, XAxis, YAxis} from "recharts";
import {Activity, ArrowUpRight, ChartNoAxesColumn, Eye, Globe2, KeyRound, MapPinned, ShieldCheck, Users} from "lucide-react";
import {post, type Action, type Dashboard, type Session} from "./data";
import {Button} from "../ui/glaze/button";
import {Card} from "../ui/glaze/card";
import {Input} from "../ui/glaze/input";
import {OptionCard} from "../ui/glaze/option-card";
import {Switch} from "../ui/glaze/switch";
import {ToneBadge} from "../ui/glaze/tone-badge";
import {defaults, intervals, type Material, type Prefs} from "./preferences";

export const numbers = new Intl.NumberFormat("de-DE");
const date = new Intl.DateTimeFormat("de-DE", {dateStyle:"short", timeStyle:"short", timeZone:"Europe/Berlin"});
const timestamp = (seconds: number) => seconds ? date.format(seconds * 1000) : "–";
const sessionName = (row: Session) => row.alias || row.name || "Unbekannt";
const status = (row: Session) => row.active ? "Gültig" : row.revoked ? "Gesperrt" : "Beendet";

function series(data: Dashboard, days: number) {
  const values = new Map(data.analytics.days.map(row => [row.day, row.page_views]));
  const end = Date.parse(data.analytics.today + "T00:00:00Z");
  const start = [...values.keys()].sort()[0];
  if (!start || !Number.isFinite(end)) return [];
  return Array.from({length: days}, (_,i) => new Date(end-(days-1-i)*86400000).toISOString().slice(0,10))
    .filter(day => day >= start).map(day => ({day, label:day.slice(8)+"."+day.slice(5,7)+".", views:values.get(day) ?? 0}));
}
function exportCSV(rows: ReturnType<typeof series>) {
  const url = URL.createObjectURL(new Blob(
    ["Datum (UTC);Seitenaufrufe\r\n" + rows.map(row=>`${row.day};${row.views}`).join("\r\n") + "\r\n"],
    {type:"text/csv;charset=utf-8"}));
  const link = document.createElement("a");
  link.href = url;
  link.download = "klangatlas-analytics.csv";
  document.body.append(link);
  link.click();
  link.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
export function Traffic({data, detailed = false, animate, initialDays = 7, initialStyle = "area"}: {data:Dashboard; detailed?:boolean; animate:boolean; initialDays?:number; initialStyle?:string}) {
  const [days, setDays] = useState(initialDays);
  const [bars, setBars] = useState(initialStyle === "bars");
  const rows = series(data, days);
  const Chart = bars ? BarChart : AreaChart;
  return <Card className="panel traffic">
    <div className="panel-head"><div><h2>{detailed ? "Nutzung im Zeitverlauf" : "Seitenaufrufe"}</h2><p>Aufrufe der Startseite pro UTC-Tag.</p></div>
      <div className="actions">
        <select aria-label="Zeitraum" value={days} onChange={event => setDays(Number(event.target.value))}><option value={7}>7 Tage</option><option value={30}>30 Tage</option></select>
        {detailed && <><select aria-label="Diagrammtyp" value={bars ? "bars":"area"} onChange={event=>setBars(event.target.value==="bars")}><option value="area">Fläche</option><option value="bars">Balken</option></select>
        <Button variant="outline" disabled={!rows.length} onClick={() => exportCSV(rows)}>CSV exportieren</Button></>}
      </div>
    </div>
    <div className="chart" role="region" aria-label="Diagramm: Seitenaufrufe">
      {rows.length ? <ResponsiveContainer width="100%" height="100%"><Chart data={rows} margin={{top:12,right:16,left:0,bottom:3}}>
        <defs><linearGradient id="chart-tone" x1="0" x2="0" y1="0" y2="1"><stop offset="2%" stopColor="var(--signal)" stopOpacity=".48"/><stop offset="100%" stopColor="var(--signal)" stopOpacity=".03"/></linearGradient></defs>
        <CartesianGrid stroke="var(--line)" strokeDasharray="3 5" vertical={false}/>
        <XAxis dataKey="label" minTickGap={23} stroke="var(--muted)" axisLine={false} tickLine={false} fontSize={11}/>
        <YAxis width={35} allowDecimals={false} stroke="var(--muted)" axisLine={false} tickLine={false} fontSize={11}/>
        <Tooltip cursor={{stroke:"var(--signal)"}} contentStyle={{background:"var(--surface)", border:"1px solid var(--line)", borderRadius:10}}/>
        {bars ? <Bar name="Aufrufe" dataKey="views" fill="var(--signal)" radius={[4,4,0,0]} isAnimationActive={animate}/>
          : <Area name="Aufrufe" type="monotone" dataKey="views" stroke="var(--signal)" strokeWidth={2.25} dot={rows.length===1} fill="url(#chart-tone)" isAnimationActive={animate}/>}
      </Chart></ResponsiveContainer> : <p className="empty">Für diesen Zeitraum sind noch keine Aufrufe erfasst.</p>}
    </div>
    {detailed && rows.length > 0 && <details className="chart-values"><summary>Tageswerte anzeigen</summary><ul>{rows.map(row=><li key={row.day}>{row.day}<strong>{row.views}</strong></li>)}</ul></details>}
  </Card>;
}
export function Overview({data, go, animate, prefs}: {data:Dashboard; go:(page:string)=>void; animate:boolean; prefs:Prefs}) {
  const metrics = [
    {label:"Aufrufe heute", value:numbers.format(data.views), icon:Eye, tone:"sky"},
    {label:"Aktive Besucher", value:numbers.format(data.logins.filter(row=>row.active).length), icon:Users, tone:"mint"},
    {label:"Aktive Admins", value:numbers.format(data.adminSessions.filter(row=>row.active).length), icon:ShieldCheck, tone:"lilac"},
    {label:"Klassencode", value:data.code?.sent ? "Aktiv" : data.code ? "Versand offen" : "Inaktiv", icon:KeyRound, tone:"gold"}
  ];
  const recent = [...data.logins,...data.adminSessions].sort((a,b)=>b.signed_in-a.signed_in).slice(0,5);
  return <>
    {prefs.metrics && <div className="metrics">{metrics.map(({label,value,icon:Icon,tone})=><Card className="metric panel" key={label} data-metric-tone={tone}><Icon/><p>{label}</p><strong>{value}</strong></Card>)}</div>}
    <div className="overview-grid" data-recent={prefs.recent}>
      <Traffic data={data} animate={animate} initialDays={prefs.chartDays} initialStyle={prefs.chartStyle}/>
      {prefs.recent && <Card className="panel activity-panel">
        <div className="panel-head"><div><h2>Letzte Anmeldungen</h2><p>Neueste sichtbare Sitzungen</p></div><Activity className="panel-icon"/></div>
        <ul className="recent">{recent.map(row=><li key={row.session_id}><div><strong>{sessionName(row)}</strong><small>{row.device || "Unbekanntes Gerät"}</small></div><Pill active={!!row.active}>{status(row)}</Pill></li>)}</ul>
        {!recent.length && <p className="empty">Keine Anmeldungen vorhanden.</p>}
      </Card>}
    </div>
    {prefs.shortcuts && <div className="quick-grid">
      <button className="panel quick" type="button" onClick={()=>go("settings")}><KeyRound/><span><strong>Website &amp; Zugang</strong><small>Klassencode und Verfügbarkeit</small></span><ArrowUpRight/></button>
      <button className="panel quick" type="button" onClick={()=>go("map")}><MapPinned/><span><strong>Login-Karte</strong><small>Ungefähre Regionen anzeigen</small></span><ArrowUpRight/></button>
      <button className="panel quick" type="button" onClick={()=>go("analytics")}><ChartNoAxesColumn/><span><strong>Analytics</strong><small>Zeitraum und CSV-Export</small></span><ArrowUpRight/></button>
    </div>}
  </>;
}
export function Pill({active,children}) { return <ToneBadge tone={active ? "fern" : "sun"} className="pill" data-active={!!active}>{children}</ToneBadge>; }

export function Sessions({data, admin, ask, busy}: {data:Dashboard; admin:boolean; ask:(action:Action)=>void; busy:boolean}) {
  const [query, setQuery] = useState("");
  const [filter, setFilter] = useState("all");
  const rows = admin ? data.adminSessions : data.logins;
  const needle = query.trim().toLocaleLowerCase("de");
  const found = rows.filter(row => (filter === "all" || filter === status(row)) &&
    [sessionName(row),row.device,row.location,row.ip_address,row.network,status(row)].join(" ").toLocaleLowerCase("de").includes(needle));
  return <section className="panel">
    <div className="panel-head"><div><h2>{admin ? "Admin-Sitzungen" : "Besucher verwalten"}</h2><p>{found.length} sichtbare Sitzungen</p></div>
      {!admin && data.me.owner && <button className="button danger" disabled={busy || !rows.some(row=>row.active)} onClick={() => ask({title:"Alle Besucher abmelden?", description:"Die derzeit gültigen Besucher-Sitzungen enden. Der Klassencode bleibt gültig.",path:"revoke-all-visitors",danger:true})}>Alle Besucher abmelden</button>}
    </div>
    <div className="table-actions">
      <Input placeholder="Name, Gerät oder IP" value={query} onChange={event=>setQuery(event.target.value)} aria-label="Sitzungen suchen"/>
      <select aria-label="Sitzungsstatus" value={filter} onChange={event=>setFilter(event.target.value)}><option value="all">Alle Status</option>{["Gültig","Gesperrt","Beendet"].map(value=><option key={value}>{value}</option>)}</select>
    </div>
    {found.length ? <div className="table-scroll" tabIndex={0} role="region" aria-label="Sitzungstabelle">
      <table><thead><tr><th>Person</th><th>Status</th><th>Gerät &amp; Netz</th><th>Anmeldung</th><th>Ablauf</th><th>Aktion</th></tr></thead>
      <tbody>{found.map(row=><tr key={row.session_id}>
        <th scope="row">{sessionName(row)}{row.session_id===data.me.session_id && <small>Eigene Sitzung</small>}</th><td><Pill active={!!row.active}>{status(row)}</Pill></td>
        <td>{row.device || "–"}<small>{[row.location,row.network,row.ip_address].filter(Boolean).join(" · ")}</small></td>
        <td>{timestamp(row.signed_in)}</td><td>{timestamp(row.expires)}</td>
        <td><button className="button" disabled={!row.active || busy} onClick={() => ask({title:"Sitzung beenden?",description:"Die betroffene Sitzung wird abgemeldet.",path: admin ? "revoke-admin-session" : "revoke-session",fields:{id:row.session_id},danger:true,leave:row.session_id===data.me.session_id})}>Beenden</button></td>
      </tr>)}</tbody></table>
    </div> : <p className="empty">Keine passenden Sitzungen</p>}
  </section>;
}

export function Accounts({data, start, ask, busy}: {data:Dashboard; start:()=>void; ask:(action:Action)=>void; busy:boolean}) {
  return <section className="panel">
    <div className="panel-head"><div><h2>Berechtigte Konten</h2><p>Verwalte delegierte Admin-Zugänge.</p></div><Button onClick={start} disabled={busy}>Konto hinzufügen</Button></div>
    <ul className="account-list">
      <li><div><strong>{data.me.alias}</strong><small>Hauptadmin</small></div><Pill active>Inhaber</Pill></li>
      {data.admins.map(account=><li key={account.alias}><div><strong>{account.alias}</strong><small>{account.email}</small></div><button className="button danger" disabled={busy}
        onClick={()=>ask({title:"Admin-Zugang entziehen?",description:`Das Konto ${account.alias} und seine Sitzungen werden deaktiviert.`,path:"remove-user",fields:{alias:account.alias},danger:true})}>Zugang entziehen</button></li>)}
    </ul>
  </section>;
}

function CodeReveal({code, busy}: {code:Dashboard["code"]; busy:boolean}) {
  const [shown, setShown] = useState<{code:string; expires:number} | null>(null);
  const [working, setWorking] = useState(false);
  const [error, setError] = useState("");
  const generation = useRef(0);
  useEffect(() => {
    function clear() { generation.current++; setShown(null); setWorking(false); }
    function onVisibility() { if (document.hidden) clear(); }
    clear();
    setError("");
    document.addEventListener("visibilitychange", onVisibility);
    return () => { generation.current++; document.removeEventListener("visibilitychange", onVisibility); };
  }, [code?.expires,code?.revealable]);
  useEffect(() => {
    if (!shown) return;
    const timer = setTimeout(()=>setShown(null), Math.min(15000,Math.max(0,shown.expires*1000-Date.now())));
    return () => clearTimeout(timer);
  }, [shown]);
  async function reveal() {
    const current = ++generation.current;
    setWorking(true);
    setError("");
    try {
      const result = await post("reveal-code");
      if (current === generation.current && !document.hidden && /^\d{6}$/.test(result.code) && result.expires*1000>Date.now()) setShown(result);
    } catch (error) {
      if (current === generation.current) setError(error.message);
    } finally { if (current === generation.current) setWorking(false); }
  }
  return <div className="code-reveal">
    {shown ? <><output aria-label="Aktueller Klassencode">{shown.code}</output><button className="button" onClick={()=>setShown(null)}>Ausblenden</button></>
      : <button className="button mint" disabled={!code?.revealable || busy || working} onClick={()=>void reveal()}>Code anzeigen</button>}
    {error && <p role="alert">{error}</p>}
  </div>;
}
export function AccessControls({data, ask, busy}: {data:Dashboard; ask:(action:Action)=>void; busy:boolean}) {
  return <div className="quick-grid controls-grid">
    <section className="panel"><div className="panel-head"><div><h2>Website-Verfügbarkeit</h2><p>Die Verwaltung bleibt bei einer Pause erreichbar.</p></div><Globe2/></div>
      <div className="panel-body"><button className={`button ${data.paused ? "mint" : "danger"}`} role="switch" aria-label="Website online" aria-checked={!data.paused} disabled={busy}
        onClick={()=>ask(data.paused ? {title:"Atlas online stellen?",description:"Berechtigte Besucher können sich wieder anmelden.",path:"resume"}
          : {title:"Atlas pausieren?",description:"Besucher sehen die Pausenseite.",path:"pause",danger:true})}>{data.paused ? "Website online stellen" : "Website pausieren"}</button></div>
    </section>
    <section className="panel"><div className="panel-head"><div><h2>Klassencode</h2><p>{data.code ? "Gültig bzw. reserviert bis " + timestamp(data.code.expires) : "Aktuell ist kein Klassencode aktiv."}</p></div><KeyRound/></div>
      <div className="panel-body"><div className="actions">
        <Button disabled={busy || !!data.code} onClick={()=>ask({title:"Klassencode anfordern?",description:"Der Atlas sendet einen neuen Code an die konfigurierte Klassenadresse.",path:"request"})}>Code per E-Mail anfordern</Button>
        <button className="button danger" disabled={busy || !data.code} onClick={()=>ask({title:"Klassencode deaktivieren?",description:"Die laufenden Klassenanmeldungen enden ebenfalls.",path:"revoke",danger:true})}>Code deaktivieren</button>
      </div>{data.me.owner && <CodeReveal code={data.code} busy={busy}/>}</div>
    </section>
  </div>;
}

export function Preferences({value, set}: {value:Prefs; set:(value:Prefs)=>void}) {
  function field<K extends keyof Prefs>(key:K, next:Prefs[K]) { set({...value,[key]:next}); }
  const toggles = [
    ["background","Animierter Hintergrund"],["pointer","Mausreaktion"],["motion","Animationen"],
    ["compact","Kompakte Ansicht"],["live","Live-Aktualisierung"],["qrInverted","QR-Code standardmäßig invertieren"]
  ] as const;
  const colors = [["blue","Blau","#addcff"],["teal","Türkis","#9af4c8"],["violet","Violett","#d9bbff"],["gold","Gold","#ffd28f"]];
  const finishes: Array<{id:Material; title:string; description:string}> = [
    {id:"solid",title:"Matt",description:"Ruhige, deckende Flächen"},
    {id:"glass",title:"Glas",description:"Getönte Flächen mit Lichtkante"},
    {id:"frost",title:"Frost",description:"Hellerer, matter Glasschliff"},
    {id:"aurora",title:"Aurora",description:"Sanft wanderndes Licht"}
  ];
  return <div className="quick-grid controls-grid">
    <section className="panel"><div className="panel-head"><div><h2>Erscheinungsbild</h2><p>Deine Auswahl gilt in diesem Browser.</p></div></div>
      <div className="panel-body settings">
        <div className="actions" role="group" aria-label="Akzentfarbe">{colors.map(([name,label,color])=><button key={name} className="button" aria-pressed={value.accent===name} onClick={()=>field("accent",name)}><i className="swatch" style={{background:color}}/>{label}</button>)}</div>
        <fieldset className="material-options">
          <legend>Oberfläche</legend>
          {finishes.map(item=><OptionCard key={item.id} name="material" value={item.id} title={item.title} description={item.description}
            checked={value.material===item.id} onValueChange={()=>field("material",item.id)}/>)}
        </fieldset>
        {toggles.slice(0,4).map(([key,label])=><SettingSwitch key={key} label={label} checked={value[key]} disabled={key==="pointer" && (!value.motion || !value.background)} onChange={()=>field(key,!value[key])}/>)}
        <label className="setting"><span>Pixelmuster</span><select value={value.pattern} disabled={!value.background} onChange={event=>field("pattern",event.target.value)}><option value="wave">Welle</option><option value="grid">Raster</option></select></label>
      </div>
    </section>
    <section className="panel"><div className="panel-head"><div><h2>Arbeitsbereich</h2><p>Lege Startansicht und Aktualisierung fest.</p></div></div>
      <div className="panel-body settings">
        {toggles.slice(4).map(([key,label])=><SettingSwitch key={key} label={label} checked={value[key]} onChange={()=>field(key,!value[key])}/>)}
        <label className="setting"><span>Startansicht</span><select value={value.startPage} onChange={event=>field("startPage",event.target.value)}><option value="home">Dashboard</option><option value="analytics">Analytics</option><option value="map">Login-Karte</option><option value="settings">Website &amp; Zugang</option><option value="visitors">Besucher</option><option value="admins">Admin-Sitzungen</option><option value="appearance">Darstellung</option></select></label>
        <label className="setting"><span>Aktualisierungsintervall</span><select value={value.refreshSeconds} onChange={event=>field("refreshSeconds",Number(event.target.value))}>{intervals.map(seconds=><option key={seconds} value={seconds}>{seconds} Sekunden</option>)}</select></label>
        <SettingSwitch label="Kompakte Seitenleiste" checked={value.rail} onChange={()=>field("rail",!value.rail)}/>
      </div>
    </section>
    <section className="panel dashboard-preferences"><div className="panel-head"><div><h2>Dashboard-Module</h2><p>Bestimme, welche Module beim Öffnen sichtbar sind.</p></div></div>
      <div className="panel-body settings">
        <SettingSwitch label="Kennzahlen anzeigen" checked={value.metrics} onChange={()=>field("metrics",!value.metrics)}/>
        <SettingSwitch label="Letzte Anmeldungen anzeigen" checked={value.recent} onChange={()=>field("recent",!value.recent)}/>
        <SettingSwitch label="Schnellzugriffe anzeigen" checked={value.shortcuts} onChange={()=>field("shortcuts",!value.shortcuts)}/>
        <label className="setting"><span>Standardzeitraum</span><select value={value.chartDays} onChange={event=>field("chartDays",Number(event.target.value))}><option value={7}>7 Tage</option><option value={30}>30 Tage</option></select></label>
        <label className="setting"><span>Standarddiagramm</span><select value={value.chartStyle} onChange={event=>field("chartStyle",event.target.value)}><option value="area">Fläche</option><option value="bars">Balken</option></select></label>
        <button className="button ghost" onClick={()=>set(defaults)}>Darstellung zurücksetzen</button>
      </div>
    </section>
  </div>;
}
export function SettingSwitch({label, checked, onChange, disabled = false}) {
  return <div className="setting"><span>{label}</span><Switch aria-label={label} checked={checked} disabled={disabled} onCheckedChange={onChange}/></div>;
}
