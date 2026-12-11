import {useEffect, useRef, useState, type FormEvent, type PointerEvent, type ReactNode} from "react";
import {createRoot} from "react-dom/client";
import * as Dialog from "@radix-ui/react-dialog";
import {Command as CommandMenu} from "cmdk";
import {AnimatePresence, MotionConfig, motion, useReducedMotion} from "motion/react";
import {ArrowUpRight, BarChart3, ChevronRight, Command, Globe2, LayoutGrid, LogOut, MapPinned, Menu, PanelTop, QrCode, RefreshCw, Search, Settings2, ShieldCheck, SlidersHorizontal, UserRoundCog, Users, X} from "lucide-react";
import {QRCodeSVG} from "qrcode.react";
import {Avatar} from "@astryxdesign/core/Avatar";
import {Button} from "@astryxdesign/core/Button";
import {TextInput} from "@astryxdesign/core/TextInput";
import {InternationalizationProvider} from "@astryxdesign/core/i18n";
import deDE from "@astryxdesign/core/locales/de-DE.generated.js";
import {Theme} from "@astryxdesign/core/theme";
import {neutralTheme} from "@astryxdesign/theme-neutral/built";
import {type Action, useConsole} from "./data";
import {RegionMap} from "./region-map";
import {AccessControls, Accounts, Overview, Pill, Preferences, Sessions, SettingSwitch, Traffic} from "./panels";
import {readPreferences, storePreferences} from "./preferences";

const catalog = [
  {id:"home", title:"Dashboard", icon:LayoutGrid, group:"Nutzung"},
  {id:"analytics", title:"Analytics", icon:BarChart3, group:"Nutzung"},
  {id:"map", title:"Login-Karte", icon:MapPinned, group:"Nutzung"},
  {id:"visitors", title:"Besucher", icon:Users, group:"Zugriff"},
  {id:"admins", title:"Admin-Sitzungen", icon:ShieldCheck, group:"Zugriff"},
  {id:"accounts", title:"Admin-Konten", icon:UserRoundCog, group:"Zugriff", owner:true},
  {id:"settings", title:"Website & Zugang", icon:Settings2, group:"Zugriff"},
  {id:"appearance", title:"Darstellung", icon:SlidersHorizontal, group:"Verwaltung"}
] as const;
const publicURL = "https://atlas.srjakob.com/";
const clock = new Intl.DateTimeFormat("de-DE", {hour:"2-digit", minute:"2-digit"});
type Destination = (typeof catalog)[number];
type Overlay = "navigation" | "search" | "qr" | "invite";

function Sheet({open, title, detail, close, afterClose, children, compact = false}: {
  open:boolean;
  title:string;
  detail?:string;
  close:()=>void;
  afterClose?:()=>boolean;
  children:ReactNode;
  compact?:boolean;
}) {
  const prior = useRef<HTMLElement | null>(null);
  const surface = useRef<HTMLDivElement>(null);
  return (
    <Dialog.Root open={open} onOpenChange={next => {if (!next) close();}}>
      <Dialog.Portal>
        <Dialog.Overlay className="dialog-overlay"/>
        <Dialog.Content className="dialog-body" data-navigation={compact || undefined} ref={surface}
          onOpenAutoFocus={event => {
            prior.current = document.activeElement instanceof HTMLElement ? document.activeElement : null;
            const initial = surface.current?.querySelector<HTMLElement>("[data-dialog-autofocus]");
            if (initial) {
              event.preventDefault();
              initial.focus();
            }
          }}
          onCloseAutoFocus={event => {
            event.preventDefault();
            if (document.querySelector('.dialog-body[data-state="open"]') || afterClose?.()) return;
            if (prior.current?.isConnected) prior.current.focus({preventScroll:true});
          }}>
          <div className="modal-head">
            <Dialog.Title>{title}</Dialog.Title>
            <Dialog.Close asChild>
              <Button className="button ghost icon" variant="ghost" label="Schließen" icon={<X/>} isIconOnly/>
            </Dialog.Close>
          </div>
          <Dialog.Description className={detail ? "modal-description" : "dusk-sr"}>{detail || title}</Dialog.Description>
          {children}
        </Dialog.Content>
      </Dialog.Portal>
    </Dialog.Root>
  );
}

function Navigation({items, active, onPick, compact = false}: {
  items: Destination[];
  active: Destination["id"];
  onPick:(id:string)=>void;
  compact?:boolean;
}) {
  return (
    <nav className={compact ? "drawer-nav" : "command-strip"} aria-label="Verwaltungsbereiche">
      {items.map(({id,title,icon:Icon})=>(
        <button key={id} type="button" aria-label={title} aria-current={active === id ? "page" : undefined}
          title={title} onClick={()=>onPick(id)}>
          <Icon aria-hidden="true"/>
          <span>{title}</span>
          {compact && <ChevronRight className="drawer-chevron" aria-hidden="true"/>}
        </button>
      ))}
    </nav>
  );
}

function Console() {
  const [prefs,setPrefs] = useState(readPreferences);
  const {data, loading, updated, error, busy, notice, setNotice, refresh, act} = useConsole(prefs.live ? prefs.refreshSeconds : 0);
  const [destination,setDestination] = useState(prefs.startPage);
  const [overlay,setOverlay] = useState<Overlay | null>(null);
  const [confirmation,setConfirmation] = useState<{action:Action; open:boolean} | null>(null);
  const heading = useRef<HTMLHeadingElement>(null);
  const focusHeading = useRef(false);
  const reduce = useReducedMotion();
  const animate = prefs.motion && !reduce;
  const items = catalog.filter(item => !("owner" in item) || data?.me.owner);
  const active = items.find(item=>item.id===destination) ?? items[0];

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
        if (!confirmation?.open) setOverlay(value=>value==="search" ? null : "search");
      }
    }
    window.addEventListener("keydown",shortcut);
    return ()=>window.removeEventListener("keydown",shortcut);
  },[confirmation?.open]);

  function pick(id:string) {
    setDestination(id);
    setOverlay(null);
    window.scrollTo({top:0,behavior:"instant"});
    if (overlay) focusHeading.current = true;
    else requestAnimationFrame(()=>heading.current?.focus({preventScroll:true}));
  }

  function afterNavigation() {
    if (!focusHeading.current) return false;
    focusHeading.current = false;
    heading.current?.focus({preventScroll:true});
    return true;
  }

  function trackPointer(event:PointerEvent<HTMLElement>) {
    if (!animate || !prefs.pointer || !prefs.background || event.pointerType!=="mouse") return;
    const rect=event.currentTarget.getBoundingClientRect();
    event.currentTarget.style.setProperty("--point-x", event.clientX-rect.left+"px");
    event.currentTarget.style.setProperty("--point-y", event.clientY-rect.top+"px");
  }
  function clearPointer(event:PointerEvent<HTMLElement>) {
    event.currentTarget.style.removeProperty("--point-x");
    event.currentTarget.style.removeProperty("--point-y");
  }

  const dismiss = () => setOverlay(null);
  const ask = (action:Action) => setConfirmation({action,open:true});
  const closeConfirmation = () => setConfirmation(current => current && {...current,open:false});
  async function invite(event:FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const fields = Object.fromEntries(new FormData(event.currentTarget)) as Record<string,string>;
    if (await act({title:"Konto hinzufügen",description:"",path:"add-user",fields})) dismiss();
  }

  return (
    <MotionConfig reducedMotion={animate ? "user" : "always"}>
      <div className="console-layout" data-compact={prefs.compact} data-rail={prefs.rail}>
        <a className="console-skip" href="#arbeitsbereich">Zum Arbeitsbereich</a>
        <header className="console-mast">
          <div className="console-bound console-bar">
            <div className="console-identity">
              <a className="console-brand" href="/" aria-label="Zum Klangatlas"><img src="/favicon.svg" width="38" height="38" alt=""/><span>Klangatlas</span></a>
              <span className="console-division">Verwaltung</span>
            </div>
            <div className="console-tools">
              <Button className="button ghost search-trigger" variant="ghost" label="Suchen" icon={<Search/>}
                aria-keyshortcuts="Control+K Meta+K" onClick={()=>setOverlay("search")}/>
              {data && <div className="console-account"><Avatar className="account-avatar" aria-hidden="true" size={32} name={data.me.alias}/><span>{data.me.alias}</span></div>}
              <form method="post" action="/admin/logout">
                <Button className="button ghost icon logout" variant="ghost" type="submit" label="Abmelden" icon={<LogOut/>} isIconOnly/>
              </form>
            </div>
          </div>
          <div className="console-nav-wrap">
            <div className="console-bound console-nav">
              <Navigation items={items} active={active.id} onPick={pick}/>
              <Button className="button ghost icon rail-toggle" variant="ghost" label={prefs.rail ? "Navigation erweitern" : "Navigation verdichten"}
                tooltip={prefs.rail ? "Navigation erweitern" : "Navigation verdichten"} icon={<PanelTop/>} isIconOnly aria-pressed={prefs.rail}
                onClick={()=>setPrefs({...prefs,rail:!prefs.rail})}/>
              <button type="button" className="button mobile-nav" aria-label="Navigation öffnen" aria-haspopup="dialog"
                aria-expanded={overlay==="navigation"} onClick={()=>setOverlay("navigation")}><Menu/> <span>{active.title}</span></button>
              {data && <Pill active={!data.paused}>{data.paused ? "Pausiert" : "Online"}</Pill>}
            </div>
          </div>
        </header>

        <main className="console-bound workspace-main" id="arbeitsbereich">
          <section className="work-hero" data-background={prefs.background} data-pattern={prefs.pattern}
            data-pointer={prefs.pointer && animate} onPointerMove={trackPointer} onPointerLeave={clearPointer}>
            <div>
              <h1 ref={heading} tabIndex={-1} data-greeting={active.id === "home" && !!data?.me.alias || undefined}>
                {active.id === "home" && data?.me.alias ? `Willkommen, ${data.me.alias}` : active.title}
              </h1>
              {updated > 0 && <p className="last-synced">Aktualisiert um <time dateTime={new Date(updated).toISOString()}>{clock.format(updated)}</time></p>}
            </div>
            <div className="hero-controls">
              <SettingSwitch label={`Live (${prefs.refreshSeconds} s)`} checked={prefs.live} onChange={()=>setPrefs({...prefs,live:!prefs.live})}/>
              <Button className="button" variant="secondary" onClick={()=>setOverlay("qr")} label="QR-Code" icon={<QrCode/>}/>
              <Button className="button primary" variant="primary" isDisabled={loading||busy} onClick={()=>void refresh()}
                label="Aktualisieren" icon={<RefreshCw className={loading ? "spinning" : ""}/>}/>
            </div>
          </section>

          {error && <div className="feedback" data-error="true" role="alert">{error}<button className="button" onClick={()=>void refresh()}>Erneut versuchen</button></div>}
          {notice && <div className="feedback" data-error={notice.error} role={notice.error ? "alert" : "status"}>
            {notice.text}<Button className="button ghost icon" variant="ghost" label="Meldung schließen" icon={<X/>} isIconOnly onClick={()=>setNotice(null)}/>
          </div>}
          {data ? (
            <AnimatePresence mode="wait" initial={false}>
              <motion.div key={active.id} className="workspace-panels"
                initial={animate ? {opacity:0,y:8}:false} animate={{opacity:1,y:0}} exit={{opacity:0,y:animate ? -4 : 0}} transition={{duration:animate ? .18:0}}>
                {active.id==="home" && <Overview data={data} go={pick} animate={animate} prefs={prefs}/>}
                {active.id==="analytics" && <Traffic data={data} detailed animate={animate} initialDays={prefs.chartDays} initialStyle={prefs.chartStyle}/>}
                {active.id==="map" && <RegionMap visitors={data.logins} admins={data.adminSessions}/>}
                {active.id==="visitors" && <Sessions data={data} admin={false} ask={ask} busy={busy}/>}
                {active.id==="admins" && <Sessions data={data} admin ask={ask} busy={busy}/>}
                {active.id==="accounts" && data.me.owner && <Accounts data={data} start={()=>setOverlay("invite")} ask={ask} act={act} busy={busy}/>}
                {active.id==="settings" && <AccessControls data={data} ask={ask} refresh={refresh} busy={busy}/>}
                {active.id==="appearance" && <Preferences value={prefs} set={setPrefs}/>}
              </motion.div>
            </AnimatePresence>
          ) : loading && <p role="status" className="panel empty">Dashboard wird geladen …</p>}
        </main>

        <footer className="console-bound console-footer">
          <nav aria-label="Weitere Links"><a href="/">Zum Atlas</a><a href="/datenschutz">Datenschutz</a><a href="/impressum">Impressum &amp; Kontakt</a><a href="/hinweise">Nutzungshinweise</a></nav>
          <a className="dusk-mark console-credit" href="https://github.com/xenuvu" aria-label="Xenuvu auf GitHub"><img src="/developer-mark.svg" width="32" height="32" alt=""/> xenuvu</a>
        </footer>
      </div>

      <Sheet open={overlay==="navigation"} title="Verwaltungsbereiche" compact close={dismiss} afterClose={afterNavigation}>
        <Navigation items={items} active={active.id} onPick={pick} compact/>
      </Sheet>

      <Sheet open={overlay==="search"} title="Befehlssuche" close={dismiss} afterClose={afterNavigation}>
        <CommandMenu label="Bereich oder Aktion suchen" className="command-menu" loop>
          <CommandMenu.Input data-dialog-autofocus placeholder="Bereich oder Aktion suchen…"/>
          <CommandMenu.List>
            <CommandMenu.Empty>Keine passenden Befehle.</CommandMenu.Empty>
            {["Nutzung","Zugriff","Verwaltung"].map(group => (
              <CommandMenu.Group key={group} heading={group}>
                {items.filter(item=>item.group===group).map(({id,title,icon:Icon})=>(
                  <CommandMenu.Item key={id} value={title} onSelect={()=>pick(id)}><Icon/>{title}<ChevronRight/></CommandMenu.Item>
                ))}
              </CommandMenu.Group>
            ))}
            <CommandMenu.Group heading="Aktionen">
              <CommandMenu.Item value="Daten aktualisieren" disabled={busy || loading} onSelect={()=>{dismiss();void refresh();}}><RefreshCw/> Daten aktualisieren</CommandMenu.Item>
              <CommandMenu.Item value="QR-Code Atlas teilen" onSelect={()=>setOverlay("qr")}><QrCode/> QR-Code öffnen</CommandMenu.Item>
              <CommandMenu.Item value="Live Aktualisierung" onSelect={()=>{setPrefs({...prefs,live:!prefs.live});dismiss();}}><SlidersHorizontal/> Live-Aktualisierung {prefs.live ? "ausschalten":"einschalten"}</CommandMenu.Item>
              <CommandMenu.Item value="Atlas Website öffnen" onSelect={()=>location.assign("/")}><Globe2/> Atlas öffnen <ArrowUpRight/></CommandMenu.Item>
            </CommandMenu.Group>
          </CommandMenu.List>
          <div className="command-hint"><span><kbd>↑</kbd> <kbd>↓</kbd> auswählen</span><span><kbd>↵</kbd> öffnen</span><span><kbd>Esc</kbd> schließen</span><span><Command size={12}/><kbd>K</kbd> suchen</span></div>
        </CommandMenu>
      </Sheet>

      <Sheet open={overlay==="qr"} title="Atlas teilen" detail="Scanne den QR-Code oder öffne den Atlas direkt." close={dismiss}>
        <div className="qr-box" data-inverted={prefs.qrInverted}><QRCodeSVG value={publicURL} size={208} level="M" marginSize={4}
          bgColor={prefs.qrInverted ? "#000":"#fff"} fgColor={prefs.qrInverted ? "#fff":"#000"} title="QR-Code für atlas.srjakob.com"/></div>
        <SettingSwitch label="Invertierter QR-Code" checked={prefs.qrInverted} onChange={()=>setPrefs({...prefs,qrInverted:!prefs.qrInverted})}/>
        <a className="button" href={publicURL}>atlas.srjakob.com</a>
      </Sheet>

      {data?.me.owner && <Sheet open={overlay==="invite"} title="Admin-Konto hinzufügen" detail="Die E-Mail-Adresse wird für Anmeldecodes verwendet." close={dismiss}>
        <form className="dialog-form" onSubmit={invite}>
          <TextInput label="Kürzel" htmlName="alias" autoComplete="off" maxLength={24} isRequired/>
          <TextInput label="E-Mail-Adresse" htmlName="email" type="email" autoComplete="off" maxLength={254} isRequired/>
          {notice?.error && <p role="alert">{notice.text}</p>}
          <Button className="button primary" variant="primary" type="submit" isDisabled={busy} label="Konto speichern"/>
        </form>
      </Sheet>}

      {confirmation && <Sheet open={confirmation.open} title={confirmation.action.title} detail={confirmation.action.description} close={closeConfirmation}>
        <div className="modal-actions">
          <Button className="button" variant="secondary" onClick={closeConfirmation} label="Abbrechen"/>
          <Button className={`button ${confirmation.action.danger ? "danger" : "primary"}`}
            variant={confirmation.action.danger ? "destructive":"primary"} isDisabled={busy || !confirmation.open}
            label="Bestätigen" onClick={()=>{
              closeConfirmation();
              void act(confirmation.action);
            }}/>
        </div>
      </Sheet>}
    </MotionConfig>
  );
}

createRoot(document.getElementById("root")!).render(
  <InternationalizationProvider locale="de-DE" messages={{"de-DE":deDE}}>
    <Theme theme={neutralTheme} mode="dark"><Console/></Theme>
  </InternationalizationProvider>
);
