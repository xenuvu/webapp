import {useEffect, useRef, useState} from "react";
import {createRoot} from "react-dom/client";
import * as Dialog from "@radix-ui/react-dialog";
import {Command as CommandMenu} from "cmdk";
import {AnimatePresence, MotionConfig, motion, useReducedMotion} from "motion/react";
import {ArrowUpRight, BarChart3, Command, Globe2, LayoutGrid, LogOut, MapPinned, Menu, PanelLeftClose, PanelLeftOpen, QrCode, RefreshCw, Search, Settings2, ShieldCheck, SlidersHorizontal, UserRoundCog, Users, X} from "lucide-react";
import {QRCodeSVG} from "qrcode.react";
import {type Action, useConsole} from "./data";
import {StatusCallout} from "./glaze-components";
import {RegionMap} from "./region-map";
import {AccessControls, Accounts, Overview, Pill, Preferences, Sessions, SettingSwitch, Traffic} from "./panels";
import {readPreferences, storePreferences} from "./preferences";

const sections = [
  ["Atlas", [
    {id:"home", title:"Dashboard", icon:LayoutGrid},
    {id:"analytics", title:"Analytics", icon:BarChart3},
    {id:"map", title:"Login-Karte", icon:MapPinned}
  ]],
  ["Zugriff", [
    {id:"visitors", title:"Besucher", icon:Users},
    {id:"admins", title:"Admin-Sitzungen", icon:ShieldCheck},
    {id:"accounts", title:"Admin-Konten", icon:UserRoundCog, owner:true},
    {id:"settings", title:"Website & Zugang", icon:Settings2},
    {id:"appearance", title:"Darstellung", icon:SlidersHorizontal}
  ]]
] as const;
const publicURL = "https://atlas.srjakob.com/";

function Modal({title, description, close, children}) {
  const priorFocus = useRef(document.activeElement);
  return <Dialog.Root open onOpenChange={open=>{if(!open)close();}}><Dialog.Portal>
    <Dialog.Overlay className="dialog-overlay"/>
    <Dialog.Content className="dialog-body" onCloseAutoFocus={event=>{
      event.preventDefault();
      if (priorFocus.current instanceof HTMLElement && document.contains(priorFocus.current)) priorFocus.current.focus();
    }}>
      <div className="modal-head"><Dialog.Title>{title}</Dialog.Title><Dialog.Close asChild><button type="button" className="button icon" aria-label="Schließen"><X/></button></Dialog.Close></div>
      <Dialog.Description className={description ? "modal-description" : "sr-only"}>{description || title}</Dialog.Description>
      {children}
    </Dialog.Content>
  </Dialog.Portal></Dialog.Root>;
}

function App() {
  const [prefs,setPrefs] = useState(readPreferences);
  const model = useConsole(prefs.live ? prefs.refreshSeconds : 0);
  const {data, loading, updated, error, busy, notice, setNotice, refresh, act} = model;
  const [page,setPage] = useState(prefs.startPage);
  const [overlay,setOverlay] = useState<"search"|"qr"|"invite"|"navigation"|null>(null);
  const [confirmation,setConfirmation] = useState<Action | null>(null);
  const systemReduced = useReducedMotion();
  const animate = prefs.motion && !systemReduced;
  const available = sections.flatMap(([,items])=>items.filter(item=>!("owner" in item) || data?.me.owner));
  const current = available.find(item=>item.id===page) || available[0];
  const heading = useRef<HTMLHeadingElement>(null);

  useEffect(()=>{
    document.documentElement.dataset.consoleAccent=prefs.accent;
    document.documentElement.dataset.material=prefs.material;
    document.documentElement.dataset.consoleMotion=animate ? "on" : "off";
    storePreferences(prefs);
  },[prefs,animate]);
  useEffect(()=>{
    function shortcut(event:KeyboardEvent) {
      if ((event.metaKey || event.ctrlKey) && event.key.toLowerCase()==="k") {
        event.preventDefault();
        if (!confirmation) setOverlay(value=>value==="search" ? null : "search");
      }
    }
    window.addEventListener("keydown",shortcut);
    return ()=>window.removeEventListener("keydown",shortcut);
  },[confirmation]);

  function go(id:string) {
    setPage(id);
    setOverlay(null);
    window.scrollTo({top:0,behavior:"instant"});
    requestAnimationFrame(()=>heading.current?.focus({preventScroll:true}));
  }
  function navigation() {
    return <nav className="nav-list" aria-label="Verwaltung">
      {sections.map(([group,items])=><div key={group}><p>{group}</p>
        {items.filter(item=>!("owner" in item)||data?.me.owner).map(item=><button type="button" key={item.id} aria-current={current.id===item.id ? "page" : undefined} aria-label={item.title} title={item.title} onClick={()=>go(item.id)}>
          <item.icon/><span>{item.title}</span></button>)}</div>)}
    </nav>;
  }
  const positionSpotlight = (event:React.PointerEvent<HTMLElement>) => {
    if (!animate || !prefs.pointer || !prefs.background || event.pointerType!=="mouse") return;
    const rect=event.currentTarget.getBoundingClientRect();
    event.currentTarget.style.setProperty("--point-x", event.clientX-rect.left+"px");
    event.currentTarget.style.setProperty("--point-y", event.clientY-rect.top+"px");
  };
  return <MotionConfig reducedMotion={animate ? "user" : "always"}>
    <div className="console-layout" data-compact={prefs.compact} data-rail={prefs.rail}>
      <aside className="sidebar">
        <div className="sidebar-head">
          <a className="brand" href="/admin" aria-label="Klangatlas Verwaltung"><span className="disc-mark" aria-hidden="true"/><span className="brand-text">Klangatlas{" "}<small>Verwaltung</small></span></a>
          <button type="button" className="button icon rail-toggle" aria-label={prefs.rail ? "Seitenleiste erweitern" : "Seitenleiste einklappen"}
            title={prefs.rail ? "Seitenleiste erweitern" : "Seitenleiste einklappen"} onClick={()=>setPrefs({...prefs,rail:!prefs.rail})}>
            {prefs.rail ? <PanelLeftOpen/> : <PanelLeftClose/>}
          </button>
        </div>
        {navigation()}
        <footer><a className="button ghost" href="/" aria-label="Zum Atlas" title="Zum Atlas"><span>Zum Atlas</span><ArrowUpRight/></a><a href="/datenschutz">Datenschutz</a><a href="/impressum">Impressum &amp; Kontakt</a><a href="/hinweise">Nutzungshinweise</a></footer>
      </aside>
      <div className="workbench">
        <header className="console-header"><div className="console-header-inner">
          <div className="actions"><button type="button" className="button icon mobile-nav" aria-label="Navigation öffnen" onClick={()=>setOverlay("navigation")}><Menu/></button>
            <span className="location">{current.title}</span>
            {data && <Pill active={!data.paused}>{data.paused ? "Pausiert" : "Online"}</Pill>}</div>
          <div className="actions"><div className="search-slot"><button className="button search-button" aria-label="Suchen" aria-keyshortcuts="Control+K Meta+K" onClick={()=>setOverlay("search")}><Search/><span>Suchen</span></button><kbd aria-hidden="true"><Command size={12}/>K</kbd></div>
            <form method="post" action="/admin/logout"><button className="button icon" type="submit" aria-label="Abmelden"><LogOut/></button></form></div>
        </div></header>
        <main className="workspace-main">
          <section className="work-hero" data-background={prefs.background} data-pattern={prefs.pattern} data-pointer={prefs.pointer && animate}
            onPointerMove={positionSpotlight} onPointerLeave={event=>{event.currentTarget.style.removeProperty("--point-x");event.currentTarget.style.removeProperty("--point-y");}}>
            <div className="work-hero-content">
              {current.id==="home" && <p className="eyebrow work-live"><i/> Klangatlas Verwaltung</p>}
              <h1 ref={heading} tabIndex={-1}>{current.id==="home"&&data ? "Willkommen, "+data.me.alias : current.title}</h1>
              {data && <p className="work-user">{data.me.owner ? "Hauptadmin" : "Admin"}{updated>0 && " · Aktualisiert "+new Date(updated).toLocaleTimeString("de-DE",{hour:"2-digit",minute:"2-digit"})}</p>}
            </div>
            <div className="work-hero-actions">
              <SettingSwitch label={`Live (${prefs.refreshSeconds} s)`} checked={prefs.live} onChange={()=>setPrefs({...prefs,live:!prefs.live})}/>
              <div className="actions"><button type="button" className="button" onClick={()=>setOverlay("qr")}><QrCode/> QR-Code</button>
                <button className="button primary" disabled={loading||busy} onClick={()=>void refresh()}><RefreshCw className={loading ? "spinning" : ""}/> Aktualisieren</button></div>
            </div>
          </section>
          {error && <div role="alert" className="feedback error">{error}<button className="button" onClick={()=>void refresh()}>Erneut versuchen</button></div>}
          {notice && <StatusCallout error={notice.error} title={notice.text} onDismiss={()=>setNotice(null)}/>}
          {data ? <AnimatePresence mode="wait" initial={false}><motion.div key={current.id} className="workspace-panels"
              initial={animate ? {opacity:0,y:14}:false} animate={{opacity:1,y:0}} exit={{opacity:0,y:animate ? -6 : 0}} transition={{duration:animate ? .23:0}}>
            {current.id==="home" && <Overview data={data} go={go} animate={animate} prefs={prefs}/>}
            {current.id==="analytics" && <Traffic data={data} detailed animate={animate} initialDays={prefs.chartDays} initialStyle={prefs.chartStyle}/>}
            {current.id==="map" && <RegionMap visitors={data.logins} admins={data.adminSessions}/>}
            {current.id==="visitors" && <Sessions data={data} admin={false} ask={setConfirmation} busy={busy}/>}
            {current.id==="admins" && <Sessions data={data} admin ask={setConfirmation} busy={busy}/>}
            {current.id==="accounts" && data.me.owner && <Accounts data={data} start={()=>setOverlay("invite")} ask={setConfirmation} busy={busy}/>}
            {current.id==="settings" && <AccessControls data={data} ask={setConfirmation} busy={busy}/>}
            {current.id==="appearance" && <Preferences value={prefs} set={setPrefs}/>}
          </motion.div></AnimatePresence> : loading && <p role="status" className="panel empty">Dashboard wird geladen …</p>}
          <footer className="work-footer"><a href="/">Zum Atlas</a><a href="/datenschutz">Datenschutz</a><a href="/impressum">Impressum &amp; Kontakt</a></footer>
        </main>
      </div>
    </div>

    {overlay==="navigation" && <Modal title="Verwaltung" close={()=>setOverlay(null)}>{navigation()}</Modal>}
    {overlay==="search" && <Modal title="Befehlssuche" close={()=>setOverlay(null)}>
      <CommandMenu label="Bereich oder Aktion suchen" className="command-menu" loop>
        <CommandMenu.Input autoFocus placeholder="Bereich oder Aktion suchen…"/>
        <CommandMenu.List>
          <CommandMenu.Empty>Keine passenden Befehle.</CommandMenu.Empty>
          <CommandMenu.Group heading="Bereiche">{available.map(item=>
            <CommandMenu.Item key={item.id} value={item.title} onSelect={()=>go(item.id)}><item.icon/>{item.title}<ArrowUpRight/></CommandMenu.Item>)}</CommandMenu.Group>
          <CommandMenu.Group heading="Aktionen">
            <CommandMenu.Item value="Daten aktualisieren" disabled={busy || loading} onSelect={()=>{setOverlay(null);void refresh();}}><RefreshCw/> Daten aktualisieren</CommandMenu.Item>
            <CommandMenu.Item value="QR-Code Atlas teilen" onSelect={()=>setOverlay("qr")}><QrCode/> QR-Code öffnen</CommandMenu.Item>
            <CommandMenu.Item value="Live Aktualisierung" onSelect={()=>{setPrefs({...prefs,live:!prefs.live});setOverlay(null);}}><SlidersHorizontal/> Live-Aktualisierung {prefs.live ? "ausschalten":"einschalten"}</CommandMenu.Item>
            <CommandMenu.Item value="Atlas Website öffnen" onSelect={()=>location.assign("/")}><Globe2/> Atlas öffnen</CommandMenu.Item>
          </CommandMenu.Group>
        </CommandMenu.List>
        <div className="command-hint"><span>↑ ↓ auswählen</span><span>↵ öffnen</span><span>Esc schließen</span></div>
      </CommandMenu>
    </Modal>}
    {overlay==="qr" && <Modal title="Atlas teilen" description="Scanne den QR-Code oder öffne den Atlas direkt." close={()=>setOverlay(null)}>
      <div className="qr-box" style={{background:prefs.qrInverted ? "black":"white"}}><QRCodeSVG value={publicURL} size={208} level="M" marginSize={4} bgColor={prefs.qrInverted ? "#000":"#fff"} fgColor={prefs.qrInverted ? "#fff":"#000"} title="QR-Code für atlas.srjakob.com"/></div>
      <SettingSwitch label="Invertierter QR-Code" checked={prefs.qrInverted} onChange={()=>setPrefs({...prefs,qrInverted:!prefs.qrInverted})}/>
      <a className="button" href={publicURL}>atlas.srjakob.com</a>
    </Modal>}
    {overlay==="invite" && data?.me.owner && <Modal title="Admin-Konto hinzufügen" description="Die E-Mail-Adresse wird für Anmeldecodes verwendet." close={()=>setOverlay(null)}>
      <form className="dialog-form" onSubmit={async event=>{
        event.preventDefault();
        const fields=Object.fromEntries(new FormData(event.currentTarget)) as Record<string,string>;
        if (await act({title:"Konto hinzufügen",description:"",path:"add-user",fields})) setOverlay(null);
      }}>
        <label>Kürzel<input name="alias" autoComplete="off" maxLength={24} required/></label>
        <label>E-Mail-Adresse<input name="email" type="email" autoComplete="off" maxLength={254} required/></label>
        {notice?.error && <p role="alert">{notice.text}</p>}
        <button type="submit" className="button primary" disabled={busy}>Konto speichern</button>
      </form>
    </Modal>}
    {confirmation && <Modal title={confirmation.title} description={confirmation.description} close={()=>setConfirmation(null)}>
      <div className="actions modal-actions">
        <button className="button" onClick={()=>setConfirmation(null)}>Abbrechen</button>
        <button className={`button ${confirmation.danger ? "danger":"primary"}`} disabled={busy} onClick={()=>{
          const action=confirmation;
          setConfirmation(null);
          void act(action);
        }}>Bestätigen</button>
      </div>
    </Modal>}
  </MotionConfig>;
}
createRoot(document.getElementById("root")!).render(<App/>);
