import {useEffect, useRef, useState, type ReactNode} from "react";
import {Area, AreaChart, Bar, BarChart, CartesianGrid, ResponsiveContainer, Tooltip, XAxis, YAxis} from "recharts";
import {ArrowUpRight, ChartNoAxesColumn, KeyRound} from "lucide-react";
import {Button} from "@astryxdesign/core/Button";
import {TextInput} from "@astryxdesign/core/TextInput";
import {Switch} from "@astryxdesign/core/Switch";
import {post, type Action, type Dashboard, type Session} from "./data";
import {defaults, intervals, type Material, type Prefs} from "./preferences";

const numbers = new Intl.NumberFormat("de-DE");
const date = new Intl.DateTimeFormat("de-DE", {dateStyle:"short", timeStyle:"short", timeZone:"Europe/Berlin"});
const timestamp = (seconds:number) => seconds ? date.format(seconds * 1000) : "–";
const sessionName = (row:Session) => row.alias || "Anonymer Besuch";
const status = (row:Session) => row.active ? "Gültig" : row.revoked ? "Gesperrt" : "Beendet";
const initials = (value:string) => value.trim().slice(0,2).toLocaleUpperCase("de");

function series(data:Dashboard, days:number) {
  const values = new Map(data.analytics.days.map(row => [row.day, row.page_views]));
  const end = Date.parse(data.analytics.today + "T00:00:00Z");
  const start = [...values.keys()].sort()[0];
  if (!start || !Number.isFinite(end)) return [];
  return Array.from({length:days},(_,index) => new Date(end-(days-1-index)*86400000).toISOString().slice(0,10))
    .filter(day => day >= start)
    .map(day => ({day, label:day.slice(8)+"."+day.slice(5,7)+".", views:values.get(day) ?? 0}));
}

function exportCSV(rows:ReturnType<typeof series>) {
  const csv = "Datum (UTC);Seitenaufrufe\r\n" + rows.map(row=>`${row.day};${row.views}`).join("\r\n") + "\r\n";
  const url = URL.createObjectURL(new Blob([csv],{type:"text/csv;charset=utf-8"}));
  const link = document.createElement("a");
  link.href = url;
  link.download = "klangatlas-analytics.csv";
  document.body.append(link);
  link.click();
  link.remove();
  setTimeout(()=>URL.revokeObjectURL(url),1000);
}

export function Pill({active,children}: {active:boolean; children:ReactNode}) {
  return <span className="pill" data-active={active}>{children}</span>;
}

export function Traffic({data, detailed = false, animate, initialDays = 7, initialStyle = "area"}: {
  data:Dashboard; detailed?:boolean; animate:boolean; initialDays?:number; initialStyle?:string;
}) {
  const [days,setDays] = useState(initialDays);
  const [bars,setBars] = useState(initialStyle === "bars");
  const rows = series(data,days);
  const renderBars = bars || rows.length === 1;
  const Chart = renderBars ? BarChart : AreaChart;
  return (
    <section className="panel traffic">
      <div className="panel-head">
        <div><h2>{detailed ? "Nutzung im Zeitverlauf" : "Seitenaufrufe"}</h2><p>Aufrufe der Startseite pro UTC-Tag.</p></div>
        <div className="actions chart-controls">
          <select aria-label="Zeitraum" value={days} onChange={event=>setDays(Number(event.target.value))}><option value={7}>7 Tage</option><option value={30}>30 Tage</option></select>
          {detailed && <>
            <select aria-label="Diagrammtyp" value={bars ? "bars":"area"} onChange={event=>setBars(event.target.value==="bars")}><option value="area">Fläche</option><option value="bars">Balken</option></select>
            <Button className="button" variant="secondary" isDisabled={!rows.length} onClick={()=>exportCSV(rows)} label="CSV exportieren"/>
          </>}
        </div>
      </div>
      <div className="chart" role="region" aria-label="Diagramm: Seitenaufrufe">
        {rows.length ? <ResponsiveContainer width="100%" height="100%">
          <Chart data={rows} margin={{top:12,right:18,left:0,bottom:3}}>
            <defs><linearGradient id="chart-tone" x1="0" x2="0" y1="0" y2="1">
              <stop offset="2%" stopColor="var(--console-signal)" stopOpacity=".34"/>
              <stop offset="100%" stopColor="var(--console-signal)" stopOpacity=".015"/>
            </linearGradient></defs>
            <CartesianGrid stroke="var(--console-chart-rule)" strokeDasharray="3 5" vertical={false}/>
            <XAxis dataKey="label" minTickGap={20} tick={{fill:"var(--dusk-color-muted)", fontSize:12}} axisLine={false} tickLine={false}/>
            <YAxis width={34} allowDecimals={false} tick={{fill:"var(--dusk-color-muted)", fontSize:12}} axisLine={false} tickLine={false}/>
            <Tooltip cursor={{stroke:"var(--console-signal)",fill:"var(--console-chart-rule)"}} contentStyle={{
              background:"var(--dusk-color-paper-3)", color:"var(--dusk-color-ink)", border:"1px solid var(--dusk-color-rule)", borderRadius:"var(--radius-inner)"
            }} labelStyle={{color:"var(--dusk-color-ink)"}} itemStyle={{color:"var(--console-signal)"}}/>
            {renderBars
              ? <Bar name="Aufrufe" dataKey="views" fill="var(--console-signal)" maxBarSize={42} radius={[6,6,0,0]} isAnimationActive={animate}/>
              : <Area name="Aufrufe" type="monotone" dataKey="views" stroke="var(--console-signal)" strokeWidth={2.25}
                  dot={false} fill="url(#chart-tone)" isAnimationActive={animate}/>}
          </Chart>
        </ResponsiveContainer> : <p className="empty">Für diesen Zeitraum sind noch keine Aufrufe erfasst.</p>}
      </div>
      {detailed && rows.length > 0 && <details className="chart-values"><summary>Tageswerte anzeigen</summary>
        <ol>{rows.map(row=><li key={row.day}><time dateTime={row.day}>{row.day}</time><strong>{numbers.format(row.views)}</strong></li>)}</ol>
      </details>}
    </section>
  );
}

const shortcuts = [
  {page:"settings",title:"Website & Zugang",icon:KeyRound},
  {page:"analytics",title:"Analytics",icon:ChartNoAxesColumn}
];

export function Overview({data,go,animate,prefs}: {data:Dashboard; go:(page:string)=>void; animate:boolean; prefs:Prefs}) {
  const metrics = [
    {label:"Aufrufe heute", value:numbers.format(data.views)},
    {label:"Aktive Besucher", value:numbers.format(data.logins.filter(row=>row.active).length)},
    {label:"Aktive Admins", value:numbers.format(data.adminSessions.filter(row=>row.active).length)},
    {label:"Klassencode", value:data.code?.sent ? "Aktiv" : data.code ? "Versand offen" : "Inaktiv", code:true}
  ];
  const recent = [...data.adminSessions].sort((a,b)=>b.signed_in-a.signed_in).slice(0,5);
  return (
    <>
      {prefs.metrics && <dl className="console-tally" aria-label="Kennzahlen">
        {metrics.map(({label,value,code})=>(
          <div className="tally-entry" key={label}>
            <dt>{label}</dt><dd data-code={code || undefined}>{code ? <Pill active={!!data.code?.sent}>{value}</Pill> : value}</dd>
          </div>
        ))}
      </dl>}
      <div className="overview-deck" data-recent={prefs.recent}>
        <Traffic data={data} animate={animate} initialDays={prefs.chartDays} initialStyle={prefs.chartStyle}/>
        {prefs.recent && <section className="panel activity">
          <div className="panel-head"><div><h2>Letzte Admin-Anmeldungen</h2><p>Nach Anmeldezeit sortiert.</p></div></div>
          {recent.length
            ? <ul className="record-list">{recent.map(row=>(
                <li key={row.session_id}>
                  <span className="record-avatar" aria-hidden="true">{initials(sessionName(row))}</span>
                  <span className="record-copy"><strong>{sessionName(row)}</strong><small>{"Admin-Sitzung"}</small></span>
                  <Pill active={!!row.active}>{status(row)}</Pill>
                </li>
              ))}</ul>
            : <p className="empty">Keine Anmeldungen vorhanden.</p>}
        </section>}
      </div>
      {prefs.shortcuts && <nav className="shortcut-strip" aria-label="Schnellzugriffe">
        {shortcuts.map(({title,page,icon:Icon})=>(
          <button type="button" key={page} className="button ghost" onClick={()=>go(page)}>
            <Icon aria-hidden="true"/> {title} <ArrowUpRight aria-hidden="true"/>
          </button>
        ))}
      </nav>}
    </>
  );
}

export function Sessions({data,admin,ask,busy}: {data:Dashboard; admin:boolean; ask:(action:Action)=>void; busy:boolean}) {
  const [query,setQuery] = useState("");
  const [filter,setFilter] = useState("all");
  const rows = admin ? data.adminSessions : data.logins;
  const needle = query.trim().toLocaleLowerCase("de");
  const results = rows.filter(row => (filter === "all" || filter === status(row)) &&
    [sessionName(row),status(row)].join(" ").toLocaleLowerCase("de").includes(needle));
  function revoke(row:Session) {
    ask({title:"Sitzung beenden?",description:"Die betroffene Sitzung wird abgemeldet.",path:admin ? "revoke-admin-session" : "revoke-session",
      fields:{id:row.session_id},danger:true,leave:row.session_id===data.me.session_id});
  }
  return (
    <section className="panel">
      <div className="panel-head">
        <div><h2>{admin ? "Admin-Sitzungen" : "Besucher verwalten"}</h2><p>{results.length} sichtbare Sitzungen</p></div>
        {!admin && data.me.owner && <Button className="button danger" variant="destructive" label="Alle Besucher abmelden"
          isDisabled={busy || !rows.some(row=>row.active)} onClick={()=>ask({
            title:"Alle Besucher abmelden?",
            description:"Die derzeit gültigen Besucher-Sitzungen enden. Der Klassencode bleibt gültig.",
            path:"revoke-all-visitors",
            danger:true
          })}/>}
      </div>
      <div className="table-actions">
        <TextInput placeholder="Kürzel oder Status" value={query} onChange={setQuery} label="Sitzungen suchen" isLabelHidden/>
        <select aria-label="Sitzungsstatus" value={filter} onChange={event=>setFilter(event.target.value)}>
          <option value="all">Alle Status</option>{["Gültig","Gesperrt","Beendet"].map(value=><option key={value}>{value}</option>)}
        </select>
      </div>
      {results.length ? (
        <div className="table-scroll" tabIndex={0} role="region" aria-label="Sitzungstabelle">
          <table>
            <thead><tr><th>Sitzung</th><th>Status</th><th>Anmeldung</th><th>Ablauf</th><th>Aktion</th></tr></thead>
            <tbody>{results.map(row=>(
              <tr key={row.session_id}>
                <th scope="row"><strong>{sessionName(row)}</strong>{row.session_id===data.me.session_id && <small>Eigene Sitzung</small>}</th>
                <td><Pill active={!!row.active}>{status(row)}</Pill></td>
                <td><time>{timestamp(row.signed_in)}</time></td><td><time>{timestamp(row.expires)}</time></td>
                <td><Button className="button" variant="secondary" label="Beenden" isDisabled={!row.active || busy} onClick={()=>revoke(row)}/></td>
              </tr>
            ))}</tbody>
          </table>
        </div>
      ) : <p className="empty">Keine passenden Sitzungen</p>}
    </section>
  );
}

export function Accounts({data,start,ask,act,busy}: {data:Dashboard; start:()=>void; ask:(action:Action)=>void; act:(action:Action)=>Promise<boolean>; busy:boolean}) {
  function setTelegramPermission(alias:string, permission:"maintenance"|"messages", enabled:boolean) {
    void act({title:"Telegram-Rechte",description:"",path:"telegram-permission",fields:{alias,permission,enabled:enabled?"1":"0"}});
  }
  return (
    <section className="panel accounts">
      <div className="panel-head"><div><h2>Berechtigte Konten</h2><p>Delegierte Admin-Zugänge</p></div>
        <Button className="button primary" variant="primary" onClick={start} isDisabled={busy} label="Konto hinzufügen"/>
      </div>
      <ul className="record-list">
        <li><span className="record-avatar" aria-hidden="true">{initials(data.me.alias)}</span><span className="record-copy"><strong>{data.me.alias}</strong><small>Hauptadmin</small></span><Pill active>Inhaber</Pill></li>
        {data.admins.map(account=>(
          <li key={account.alias} className="telegram-account">
            <span className="record-avatar" aria-hidden="true">{initials(account.alias)}</span>
            <span className="record-copy"><strong>{account.alias}</strong><small>{account.email}</small></span>
            <Button className="button danger" variant="destructive" label="Zugang entziehen" isDisabled={busy}
              onClick={()=>ask({title:"Admin-Zugang entziehen?",description:`Das Konto ${account.alias} und seine Sitzungen werden deaktiviert.`,path:"remove-user",fields:{alias:account.alias},danger:true})}/>
            <details className="telegram-permissions">
              <summary>Telegram-Rechte für {account.alias}</summary>
              <p>{account.telegram_linked ? (account.telegram_username ? "@"+account.telegram_username : "Verbunden") : "Noch nicht verbunden"}</p>
              <SettingSwitch label="Jetzt offline stellen und starten" checked={!!account.telegram_maintain} disabled={busy}
                onChange={()=>setTelegramPermission(account.alias,"maintenance",!account.telegram_maintain)}/>
              <SettingSwitch label="In Allgemein schreiben" checked={!!account.telegram_message} disabled={busy}
                onChange={()=>setTelegramPermission(account.alias,"messages",!account.telegram_message)}/>
              {!!account.telegram_linked && <Button className="button" variant="secondary" label="Telegram trennen" isDisabled={busy}
                onClick={()=>ask({title:"Telegram-Verbindung trennen?",description:`Das Konto ${account.alias} muss Telegram erneut verbinden.`,path:"telegram-unlink",fields:{alias:account.alias}})}/>}
            </details>
          </li>
        ))}
      </ul>
    </section>
  );
}

function CodeReveal({code,busy}: {code:Dashboard["code"]; busy:boolean}) {
  const [shown,setShown] = useState<{code:string; expires:number} | null>(null);
  const [working,setWorking] = useState(false);
  const [error,setError] = useState("");
  const generation = useRef(0);

  useEffect(()=>{
    function clear() { generation.current++; setShown(null); setWorking(false); }
    function onVisibility() { if (document.hidden) clear(); }
    clear();
    setError("");
    document.addEventListener("visibilitychange",onVisibility);
    return ()=>{generation.current++;document.removeEventListener("visibilitychange",onVisibility);};
  },[code?.expires,code?.revealable]);
  useEffect(()=>{
    if (!shown) return;
    const timer=setTimeout(()=>setShown(null),Math.min(15000,Math.max(0,shown.expires*1000-Date.now())));
    return ()=>clearTimeout(timer);
  },[shown]);

  async function reveal() {
    const current=++generation.current;
    setWorking(true);
    setError("");
    try {
      const result=await post("reveal-code");
      if (current===generation.current && !document.hidden && /^\d{6}$/.test(result.code) && result.expires*1000>Date.now()) setShown(result);
    } catch (error) {
      if (current===generation.current) setError(error instanceof Error ? error.message : "Der Code konnte nicht angezeigt werden.");
    } finally {
      if (current===generation.current) setWorking(false);
    }
  }

  return (
    <div className="code-reveal">
      {shown
        ? <><output aria-label="Aktueller Klassencode">{shown.code}</output><Button className="button" variant="secondary" onClick={()=>setShown(null)} label="Ausblenden"/></>
        : <Button className="button" variant="secondary" isDisabled={!code?.revealable || busy || working} onClick={()=>void reveal()} label="Code anzeigen"/>}
      {error && <p role="alert">{error}</p>}
    </div>
  );
}

function TelegramConnection({telegram,ask,refresh,busy}: {
  telegram:Dashboard["me"]["telegram"]; ask:(action:Action)=>void; refresh:()=>Promise<void>; busy:boolean;
}) {
  const [link,setLink] = useState<{url:string;expires:number} | null>(null);
  const [working,setWorking] = useState(false);
  const [error,setError] = useState("");

  useEffect(()=>{
    if (!link) return;
    const timer=setTimeout(()=>setLink(null),Math.max(0,link.expires*1000-Date.now()));
    return ()=>clearTimeout(timer);
  },[link]);
  useEffect(()=>{
    if (telegram?.linked) setLink(null);
  },[telegram?.linked]);

  async function connect() {
    setWorking(true);
    setError("");
    try { setLink(await post("telegram-link")); }
    catch (error) { setError(error instanceof Error ? error.message : "Telegram konnte nicht verbunden werden."); }
    finally { setWorking(false); }
  }

  return <div className="access-row">
    <div><h2>Telegram-Bot</h2><p>{telegram?.linked
      ? `Verbunden${telegram.username?" als @"+telegram.username:""}. Im privaten Bot-Chat zeigt /help deine Befehle.`
      : "Verbinde dein Admin-Konto mit dem privaten Bot-Chat."}</p></div>
    <div className="access-actions">
      {telegram?.linked
        ? <Button className="button" variant="secondary" isDisabled={busy} label="Telegram trennen"
            onClick={()=>ask({title:"Telegram-Verbindung trennen?",description:"Die Bot-Befehle sind erst nach erneuter Verknüpfung verfügbar.",path:"telegram-unlink"})}/>
        : link
          ? <div className="actions">
              <a className="button primary" href={link.url} target="_blank" rel="noopener noreferrer">Telegram öffnen und Start tippen</a>
              <Button className="button" variant="secondary" label="Verbindung prüfen" onClick={()=>void refresh()}/>
            </div>
          : <Button className="button" variant="secondary" isDisabled={busy || working} label="Telegram verbinden" onClick={()=>void connect()}/>}
      {error && <p role="alert">{error}</p>}
    </div>
  </div>;
}

function AssignedAccess({data,act,ask,busy}: {data:Dashboard; act:(action:Action)=>Promise<boolean>; ask:(action:Action)=>void; busy:boolean}) {
  const [label,setLabel]=useState("");
  const [code,setCode]=useState("");
  return <div className="access-row">
    <div><h2>Zugeteilte Zugänge</h2><p>Lehrkräfte melden sich ohne Codeanforderung an. Gültigkeit: jeweils sieben Tage.</p><a href="/teacher" target="_blank" rel="noopener noreferrer">Lehrkraft-Zugang öffnen</a></div>
    <div className="access-actions">
      {(data.assigned??[]).map(row=><div key={row.id} className="record-copy">
        <strong>{row.label}</strong><small>Gültig bis {timestamp(row.expires)}</small>
        <div className="actions">
          <Button className="button" variant="secondary" label="7 Tage verlängern" isDisabled={busy} onClick={()=>ask({title:"Zugang verlängern?",description:row.label,path:"assigned-extend",fields:{id:row.id}})}/>
          <Button className="button" variant="secondary" label="Code ändern" isDisabled={busy} onClick={()=>{setLabel(row.label);setCode("");}}/>
          <Button className="button danger" variant="destructive" label="Entziehen" isDisabled={busy} onClick={()=>ask({title:"Zugang entziehen?",description:row.label,path:"assigned-remove",fields:{id:row.id},danger:true})}/>
        </div>
      </div>)}
      <form className="gate-form" onSubmit={async event=>{event.preventDefault();if(busy)return;const ok=await act({title:"Zugang speichern",description:"",path:"assigned-save",fields:{label,code}});if(ok){setLabel("");setCode("");}}}>
        <label htmlFor="assigned-label">Bezeichnung</label>
        <input id="assigned-label" value={label} onChange={event=>setLabel(event.target.value)} maxLength={60} required/>
        <label htmlFor="assigned-code">Neuer sechsstelliger Code</label>
        <input id="assigned-code" type="password" inputMode="numeric" autoComplete="new-password" value={code} onChange={event=>setCode(event.target.value.replace(/[^0-9]/g,"").slice(0,6))} pattern="[0-9]{6}" required/>
        <button type="submit" className="button primary" disabled={busy||!label.trim()||code.length!==6}>Zugang speichern</button>
      </form>
    </div>
  </div>;
}

export function AccessControls({data,act,ask,refresh,busy}: {data:Dashboard; act:(action:Action)=>Promise<boolean>; ask:(action:Action)=>void; refresh:()=>Promise<void>; busy:boolean}) {
  const [minutes,setMinutes]=useState("60");
  return (
    <section className="panel control-ledger" aria-label="Zugang verwalten">
      <div className="access-row">
        <div><h2>Website-Verfügbarkeit</h2>{data.paused ? <label>Online für <input type="number" min="1" max="60" step="1" style={{width:"5em",color:"inherit",background:"transparent",border:"1px solid currentColor",borderRadius:8,padding:6}} value={minutes} onChange={e=>setMinutes(e.target.value)}/> Minuten (1–60)</label> : <p>Automatisch offline um {new Date(data.onlineUntil*1000).toLocaleTimeString("de-DE")} Uhr</p>}</div>
        <button type="button" className={`button ${data.paused ? "primary" : "danger"}`} role="switch" aria-label="Website online"
          aria-checked={!data.paused} disabled={busy||(data.paused&&data.publicDnsState==="unconfigured")||(data.paused&&!/^(?:[1-9]|[1-5][0-9]|60)$/.test(minutes))} onClick={()=>ask(data.paused
            ? {title:"Atlas online stellen?",description:`Nach ${minutes} Minuten geht der Atlas automatisch offline.`,path:"resume",fields:{minutes}}
            : {title:data.publicDnsState === "legacy" ? "Atlas pausieren?" : "Atlas vollständig offline stellen?",description:data.publicDnsState === "legacy" ? "Besucher sehen die Pausenseite." : "Der öffentliche Zugriff endet sofort; der DNS-Eintrag wird entfernt. DNS-Caches können kurz nachwirken.",path:"pause",danger:true})}>
          {data.paused ? "Website online stellen" : data.publicDnsState === "legacy" ? "Website pausieren" : "Website offline stellen"}
        </button>
      </div>
      {data.publicDnsState && data.publicDnsState!=="legacy" && <p role="status">{data.publicDnsState==="unconfigured" ? "DNS-Steuerung noch nicht eingerichtet. Aktivierung gesperrt." : data.publicDnsState==="unknown" ? "DNS-Status noch nicht bestätigt. Automatische Prüfung läuft." : data.publicDnsState==="present" ? (data.paused ? "Zugriff gesperrt; DNS-Eintrag wird entfernt." : "Öffentlicher DNS-Eintrag aktiv.") : "Öffentlicher DNS-Eintrag entfernt. DNS-Caches können kurz nachwirken."}</p>}
      <div className="access-row">
        <div><h2>Klassencode</h2><p>{data.code ? "Gültig bzw. reserviert bis " + timestamp(data.code.expires) : "Aktuell ist kein Klassencode aktiv."}</p></div>
        <div className="access-actions">
          <div className="actions">
            <Button className="button primary" variant="primary" isDisabled={busy || !!data.code}
              onClick={()=>ask({title:"Klassencode anfordern?",description:"Der Atlas sendet einen neuen Code per E-Mail und bei eingerichteter Verbindung automatisch auch an Telegram.",path:"request"})} label="Klassencode anfordern"/>
            <Button className="button danger" variant="destructive" isDisabled={busy || !data.code}
              onClick={()=>ask({title:"Klassencode deaktivieren?",description:"Die laufenden Klassenanmeldungen enden ebenfalls.",path:"revoke",danger:true})} label="Code deaktivieren"/>
          </div>
          {data.me.owner && <>
            <CodeReveal code={data.code} busy={busy}/>
            <Button className="button" variant="secondary" isDisabled={busy || !data.code?.revealable}
              onClick={()=>ask({title:"Gültigen Code an Telegram senden?", description:"Der Bot sendet den bestehenden Klassencode und seine Ablaufzeit in die konfigurierte Gruppe.", path:"send-class-telegram"})}
              label="Code an Telegram senden"/>
          </>}
        </div>
      </div>
      {data.me.owner && <AssignedAccess data={data} act={act} ask={ask} busy={busy}/>}
      <TelegramConnection telegram={data.me.telegram} ask={ask} refresh={refresh} busy={busy}/>
    </section>
  );
}

export function SettingSwitch({label,checked,onChange,disabled=false}: {
  label:string; checked:boolean; onChange:()=>void; disabled?:boolean;
}) {
  return <Switch className="setting-switch" label={label} labelPosition="start" labelSpacing="spread"
    value={checked} isDisabled={disabled} onChange={onChange}/>;
}

const accentOptions = [
  {id:"blue",label:"Blau"}, {id:"teal",label:"Türkis"}, {id:"violet",label:"Violett"}, {id:"gold",label:"Gold"}
];
const finishes:Array<{id:Material; title:string; description:string}> = [
  {id:"solid",title:"Matt",description:"Ruhige, deckende Flächen"},
  {id:"glass",title:"Glas",description:"Getönte Flächen mit Lichtkante"},
  {id:"frost",title:"Frost",description:"Hellerer, matter Glasschliff"},
  {id:"aurora",title:"Aurora",description:"Sanft wanderndes Licht"}
];
const startOptions = [
  ["home","Dashboard"],["analytics","Analytics"],["settings","Website & Zugang"],["visitors","Besucher"],["admins","Admin-Sitzungen"],["appearance","Darstellung"]
];

export function Preferences({value,set}: {value:Prefs; set:(value:Prefs)=>void}) {
  function field<K extends keyof Prefs>(key:K,next:Prefs[K]) { set({...value,[key]:next}); }
  const appearance = [
    ["background","Animierter Hintergrund"],["pointer","Mausreaktion"],["motion","Animationen"],["compact","Kompakte Ansicht"]
  ] as const;
  const dashboard = [
    ["metrics","Kennzahlen anzeigen"],["recent","Letzte Anmeldungen anzeigen"],["shortcuts","Schnellzugriffe anzeigen"]
  ] as const;
  return (
    <div className="preferences">
      <section className="panel preference-section">
        <div className="panel-head"><div><h2>Erscheinungsbild</h2><p>Gilt nur in diesem Browser.</p></div></div>
        <div className="preference-rows">
          <div className="preference-row">
            <span>Akzentfarbe</span>
            <div className="actions" role="group" aria-label="Akzentfarbe">{accentOptions.map(({id,label})=>(
              <button type="button" key={id} className="button" aria-pressed={value.accent===id} onClick={()=>field("accent",id)}>
                <i className="swatch" data-swatch={id} aria-hidden="true"/>{label}
              </button>
            ))}</div>
          </div>
          <fieldset className="finish-options">
            <legend>Oberfläche</legend>
            {finishes.map(item=>(
              <label key={item.id} className="finish-option">
                <input type="radio" name="material" value={item.id} checked={value.material===item.id} onChange={()=>field("material",item.id)}/>
                <span><strong>{item.title}</strong><small>{item.description}</small></span>
              </label>
            ))}
          </fieldset>
          {appearance.map(([key,label])=>(
            <div className="preference-row" key={key}><SettingSwitch label={label} checked={value[key]}
              disabled={key==="pointer" && (!value.motion || !value.background)} onChange={()=>field(key,!value[key])}/></div>
          ))}
          <label className="preference-row"><span>Pixelmuster</span><select value={value.pattern} disabled={!value.background}
            onChange={event=>field("pattern",event.target.value)}><option value="wave">Welle</option><option value="grid">Raster</option></select></label>
        </div>
      </section>
      <section className="panel preference-section">
        <div className="panel-head"><div><h2>Arbeitsbereich</h2><p>Navigation und Aktualisierung.</p></div></div>
        <div className="preference-rows">
          <div className="preference-row"><SettingSwitch label="Live-Aktualisierung" checked={value.live} onChange={()=>field("live",!value.live)}/></div>
          <div className="preference-row"><SettingSwitch label="QR-Code standardmäßig invertieren" checked={value.qrInverted} onChange={()=>field("qrInverted",!value.qrInverted)}/></div>
          <label className="preference-row"><span>Startansicht</span><select value={value.startPage} onChange={event=>field("startPage",event.target.value)}>
            {startOptions.map(([id,label])=><option key={id} value={id}>{label}</option>)}
          </select></label>
          <label className="preference-row"><span>Aktualisierungsintervall</span><select value={value.refreshSeconds} onChange={event=>field("refreshSeconds",Number(event.target.value))}>
            {intervals.map(seconds=><option key={seconds} value={seconds}>{seconds} Sekunden</option>)}
          </select></label>
          <div className="preference-row"><SettingSwitch label="Kompakte Navigation" checked={value.rail} onChange={()=>field("rail",!value.rail)}/></div>
        </div>
      </section>
      <section className="panel preference-section dashboard-preferences">
        <div className="panel-head"><div><h2>Dashboard-Module</h2><p>Bestimme, welche Module beim Öffnen sichtbar sind.</p></div></div>
        <div className="preference-rows">
          {dashboard.map(([key,label])=>(
            <div className="preference-row" key={key}><SettingSwitch label={label} checked={value[key]} onChange={()=>field(key,!value[key])}/></div>
          ))}
          <label className="preference-row"><span>Standardzeitraum</span><select value={value.chartDays} onChange={event=>field("chartDays",Number(event.target.value))}><option value={7}>7 Tage</option><option value={30}>30 Tage</option></select></label>
          <label className="preference-row"><span>Standarddiagramm</span><select value={value.chartStyle} onChange={event=>field("chartStyle",event.target.value)}><option value="area">Fläche</option><option value="bars">Balken</option></select></label>
          <div className="preference-row"><Button className="button ghost" variant="ghost" label="Darstellung zurücksetzen" onClick={()=>set(defaults)}/></div>
        </div>
      </section>
    </div>
  );
}
