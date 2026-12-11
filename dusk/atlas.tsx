import {useEffect, useRef, useState, type FormEvent, type ReactNode} from "react";
import {createRoot} from "react-dom/client";
import * as Dialog from "@radix-ui/react-dialog";
import {Theme} from "@astryxdesign/core/theme";
import {Button} from "@astryxdesign/core/Button";
import {neutralTheme} from "@astryxdesign/theme-neutral/built";
import {ArrowDown, ArrowLeft, ArrowRight, BookOpen, Check, Globe2, Headphones, MapPin, Menu, Settings2, Share, X} from "lucide-react";
import {Progress} from "../ui/21st/progress";
import {places, media} from "./stations";
import {Player} from "./player";
import {readPreferences, regions, routeId, settings, storePreferences, type Preferences, type Region} from "./journey";

type Overlay = "quiz" | "sources" | "settings" | "share" | "menu";
const overlayTitles: Record<Overlay, string> = {
  quiz: "Annies Überfahrt", sources: "Quellen & Bildnachweise",
  settings: "Einstellungen", share: "Atlas teilen", menu: "Atlas"
};
const atlasUrl = "https://atlas.srjakob.com/";
const shoreSource = "https://commons.wikimedia.org/wiki/File:Conwy_Estuary_at_dusk_-_geograph.org.uk_-_4556293.jpg";
const ccBySa = "https://creativecommons.org/licenses/by-sa/2.0/";
const asset = (path: string) => "/" + path;
const stepNumber = (index: number) => String(index + 1).padStart(2, "0");

function Brand() {
  return <a className="dusk-brand" href="/"><img src="/favicon.svg" alt="" width="32" height="32"/>Klangatlas</a>;
}

function Action({name, children, onClick, className = ""}: {
  name: string; children?: ReactNode; onClick: () => void; className?: string;
}) {
  return <Button label={name} icon={children} variant="ghost" type="button" className={"dusk-button " + className} onClick={onClick}/>;
}

function External({href, children}: {href: string; children: ReactNode}) {
  return <a href={href} target="_blank" rel="noopener noreferrer">{children}</a>;
}

function CoastCredit() {
  return <><External href={shoreSource}>Conwy-Mündung, Matt Harrop</External>{" · "}<External href={ccBySa}>CC BY-SA 2.0</External></>;
}

function Quiz() {
  const [result, setResult] = useState<{correct: boolean; message: string}>();
  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const answer = new FormData(event.currentTarget);
    const correct = answer.get("start") === "Cobh" && answer.get("end") === "Ellis Island";
    setResult({correct, message: correct
      ? "Richtig. Annie reiste von Cobh nach Ellis Island. Dort wurde sie am 1. Januar 1892 registriert."
      : "Schau auf die durchgezogene Route von 1891/92. In welcher Richtung reiste Annie?"});
  }
  return <form className="overlay-form" onSubmit={submit}>
    <p>Von welchem Hafen fuhr Annie Moore ab und wo wurde sie nach der Überfahrt registriert?</p>
    {([["Abfahrt", "start"], ["Ankunft", "end"]] as const).map(([label, name]) =>
      <label className="overlay-field" key={name}>{label}<select name={name} required onChange={() => setResult(undefined)}>
        <option value="">Ort wählen</option>
        {places.map(place => <option key={place.town}>{place.town}</option>)}
      </select></label>)}
    <button className="dusk-button dusk-button--primary">Antwort prüfen</button>
    <p role="status" data-correct={result?.correct} className="quiz-result">{result?.message}</p>
  </form>;
}

function Sources() {
  return <div className="source-list">
    <article><h3>Titelbild</h3><p><CoastCredit/></p></article>
    {places.map((place, index) => {
      const item = media[index];
      return <article key={place.town}><h3>{place.town}</h3>
        <p><External href={place.source}>Gebäude und Geschichte</External><br/>
          <External href={item.photoSource}>{item.credit}</External>{" · "}<External href={item.license}>Bildlizenz</External><br/>
          <External href={item.musicSource}>{item.archiveTrack}</External></p>
      </article>;
    })}
    <article><h3>Kartografie</h3>
      <p><External href="https://www.naturalearthdata.com/">Natural Earth (Public Domain)</External>. Die Routen sind vereinfacht.</p>
    </article>
    <article><h3>Hintergrund</h3><p><External href="https://www.met.ie/index.php/climate/climate-of-ireland">Met Éireann</External><br/>
      <External href="https://www.itma.ie/blog/using-ai-technology-on-michael-colemans-recordings/">ITMA: Michael Coleman</External>
    </p></article>
  </div>;
}

function ShareAtlas() {
  const [notice, setNotice] = useState("");
  async function copy() {
    try { await navigator.clipboard.writeText(atlasUrl); setNotice("Link kopiert."); }
    catch { setNotice("Du kannst den Link auswählen und kopieren."); }
  }
  return <div className="share-panel">
    <img src="/klasse.svg" alt="QR-Code für atlas.srjakob.com" width="172" height="172"/>
    <a href={atlasUrl}>atlas.srjakob.com</a>
    <button className="dusk-button dusk-button--primary" type="button" onClick={copy}>Link kopieren</button>
    <p role="status">{notice}</p>
  </div>;
}

function PreferencesPane({value, onChange}: {value: Preferences; onChange: (value: Preferences) => void}) {
  return <div className="overlay-form">
    {(Object.keys(settings) as (keyof Preferences)[]).map(key =>
      <label className="overlay-field" key={key}>{settings[key].label}
        <select value={value[key]} onChange={event => onChange({...value, [key]: event.currentTarget.value})}>
          {settings[key].options.map(([option, label]) => <option value={option} key={option}>{label}</option>)}
        </select>
      </label>)}
    <button type="button" className="dusk-button" onClick={() => onChange(readPreferences(false))}>Zurücksetzen</button>
  </div>;
}

function useDrift(allowed: boolean) {
  const hero = useRef<HTMLElement>(null);
  const passage = useRef<HTMLElement>(null);
  useEffect(() => {
    const reduced = matchMedia("(prefers-reduced-motion: reduce)");
    let frame = 0;
    function draw() {
      frame = 0;
      for (const [node, scale] of [[hero.current, .12], [passage.current, .22]] as const) {
        if (!node) continue;
        if (reduced.matches || !allowed) { node.style.removeProperty("--photo-zoom"); continue; }
        const rect = node.getBoundingClientRect();
        const distance = Math.min(1, Math.max(0, (innerHeight - rect.top) / (innerHeight + rect.height)));
        node.style.setProperty("--photo-zoom", String(1 + scale * distance));
      }
    }
    const queue = () => { if (!frame) frame = requestAnimationFrame(draw); };
    window.addEventListener("scroll", queue, {passive: true});
    window.addEventListener("resize", queue);
    reduced.addEventListener("change", queue);
    draw();
    return () => {
      if (frame) cancelAnimationFrame(frame);
      window.removeEventListener("scroll", queue);
      window.removeEventListener("resize", queue);
      reduced.removeEventListener("change", queue);
    };
  }, [allowed]);
  return {hero, passage};
}

function Atlas() {
  const [active, setActive] = useState(0);
  const [region, setRegion] = useState<Region>("ireland");
  const [visited, setVisited] = useState(() => new Set<number>());
  const [preferences, setPreferences] = useState(readPreferences);
  const [overlay, setOverlay] = useState<Overlay | null>(null);
  const lastOverlay = useRef<Overlay>("settings");
  const launcher = useRef<HTMLElement | null>(null);
  const {hero, passage} = useDrift(preferences.motion !== "off");
  const place = places[active];
  const item = media[active];
  const map = regions[region];
  const [west, south, east, north] = map.bounds;
  const darkMap = preferences.theme === "dark" ? "-dark" : "";
  const visiblePlaces = map.places as readonly number[];

  useEffect(() => storePreferences(preferences), [preferences]);
  function visit(index: number) {
    setVisited(previous => previous.has(index) ? previous : new Set([...previous, index]));
  }
  function choose(index: number) {
    setActive(index);
    visit(index);
    if (!visiblePlaces.includes(index)) setRegion(region === "ireland" ? "atlantic" : "ireland");
  }
  function changeRegion(next: Region) {
    setRegion(next);
    const stops = regions[next].places as readonly number[];
    if (!stops.includes(active)) setActive(stops[0]);
  }
  function show(next: Overlay) {
    if (!overlay) launcher.current = document.activeElement as HTMLElement | null;
    lastOverlay.current = next;
    setOverlay(next);
  }
  const shown = overlay ?? lastOverlay.current;

  return <>
    <a className="dusk-skip dusk-button dusk-button--primary" href="#inhalt">Zum Inhalt</a>
    <header className="atlas-bar">
      <div className="dusk-shell atlas-bar-inner"><Brand/>
        <nav className="atlas-navigation" aria-label="Atlas">
          <a href="#reise">Route</a><a href="#karte">Karte</a>
          <button type="button" onClick={() => show("quiz")}>Suchaufgabe</button>
          <button type="button" onClick={() => show("share")}>Atlas teilen</button>
        </nav>
        <Action name="Einstellungen" className="atlas-settings" onClick={() => show("settings")}><Settings2 size={16}/></Action>
        <button type="button" className="dusk-button atlas-menu" aria-label="Menü öffnen" onClick={() => show("menu")}>
          <Menu aria-hidden="true" size={20}/>
        </button>
      </div>
    </header>
    <main id="inhalt">
      <section ref={hero} className="shore" aria-labelledby="atlas-title">
        <img className="shore-image" src="/photos/dusk-shore.jpg" alt="" width="1920" height="1280" fetchPriority="high"/>
        <div className="dusk-shell shore-inner">
          <div className="shore-copy">
            <h1 id="atlas-title"><span>Von Irland</span>{" "}<span>über den Atlantik</span></h1>
            <p>Vier Stationen erzählen, wie Menschen und ihre Musik nach Nordamerika kamen.</p>
            <a className="dusk-button dusk-button--primary" href="#reise">Reise beginnen <ArrowDown size={17} aria-hidden="true"/></a>
          </div>
          <section className="shore-preview" aria-labelledby="preview-title">
            <div className="preview-head"><h2 id="preview-title">Die Route</h2><Headphones aria-hidden="true" size={20}/></div>
            <ol>
              {places.map((stop, index) => <li key={stop.town}>
                <a href="#reise" aria-current={index === active ? "step" : undefined} onClick={() => choose(index)}>
                  <span className="preview-number">{stepNumber(index)}</span><span>{stop.town}<small>{stop.area}</small></span>
                  <ArrowRight size={16} aria-hidden="true"/>
                </a>
              </li>)}
            </ol>
          </section>
        </div>
        <p className="shore-credit"><CoastCredit/></p>
      </section>
      <section id={routeId} className="dusk-shell journey" aria-labelledby="journey-title">
        <div className="section-lead"><div><h2 id="journey-title">Die Stationen der Reise</h2>
          <p>Wähle einen Ort und hör dir das Musikbeispiel an.</p></div>
          <div className="journey-count"><span>{visited.size} von {places.length} besucht</span>
            <Progress className="journey-progress" value={visited.size} max={places.length} aria-label="Besuchte Stationen"/>
          </div>
        </div>
        <div className="journey-layout">
          <nav className="station-index" aria-label="Station wählen">
            {places.map((stop, index) => <button key={stop.town} type="button" aria-current={active === index ? "step" : undefined}
              onClick={() => choose(index)}>
              <span className="station-number">{stepNumber(index)}</span>
              <span><strong>{stop.town}</strong><small>{stop.area}</small></span>
              {visited.has(index) ? <Check aria-label="Besucht" size={18}/> : <ArrowRight aria-hidden="true" size={17}/>}
            </button>)}
          </nav>
          <article className="station-sheet" aria-labelledby="station-title">
            <figure className="station-photo" key={item.img}>
              <img src={asset(item.img)} alt={place.name} width="1000" height="750" loading="lazy"/>
              <figcaption><External href={item.photoSource}>{item.credit}</External></figcaption>
            </figure>
            <div className="station-body">
              <div className="station-heading"><div><p>{place.area}</p><h3 id="station-title">{place.town}</h3></div>
                <div className="station-pager">
                  <button className="dusk-button" type="button" aria-label="Vorherige Station" onClick={() => choose((active - 1 + places.length) % places.length)}><ArrowLeft size={17}/></button>
                  <button className="dusk-button" type="button" aria-label="Nächste Station" onClick={() => choose((active + 1) % places.length)}><ArrowRight size={17}/></button>
                </div>
              </div>
              <p>{place.short}</p>
              <Player key={item.audio} src={asset(item.audio)} track={item.track} onListen={() => visit(active)}/>
              <details className="station-notes">
                <summary>Geschichte und Höraufgabe</summary>
                <div><p>{place.geo}</p><p>{place.listen}</p><p>{item.attribution}</p>
                  <p><External href={item.musicSource}>{item.archiveTrack}</External>{" · "}<External href={place.source}>Ortsquelle</External></p></div>
              </details>
            </div>
          </article>
        </div>
      </section>
      <section ref={passage} className="dusk-shell passage" aria-labelledby="passage-title">
        <div className="passage-stage">
          <img src="/photos/ellis.jpg" width="1000" height="750" alt="" loading="lazy"/>
        </div>
        <div className="passage-copy"><h2 id="passage-title">Ankunft auf Ellis Island</h2>
          <a className="dusk-button dusk-button--primary" href="#karte" onClick={() => {setRegion("atlantic"); choose(3);}}>Auf der Karte ansehen</a></div>
        <p className="passage-credit"><External href={media[3].photoSource}>{media[3].credit}</External></p>
      </section>
      <section id="karte" className="dusk-shell cartography" aria-labelledby="map-title">
        <div className="section-lead"><div><h2 id="map-title">Irland und Nordatlantik</h2>
          <p>Wechsle die Karte und wähle einen Ort.</p></div></div>
        <div className="cartography-sheet">
          <div className="map-main">
            <div className="map-tabs" role="group" aria-label="Kartenausschnitt">
              {(Object.keys(regions) as Region[]).map(key => <button type="button" key={key} aria-pressed={key === region}
                onClick={() => changeRegion(key)}>{regions[key].label}</button>)}
            </div>
            <div className="map-viewport" id="map">
              <img src={asset(map.image + darkMap + ".svg")} alt="" width="1000" height="510" loading="lazy"/>
              {visiblePlaces.map(index => {
                const [lon, lat] = places[index].pos;
                const style = {left: (lon - west) / (east - west) * 100 + "%", top: (north - lat) / (north - south) * 100 + "%"};
                return <button key={index} type="button" className="map-point" style={style} aria-pressed={active === index}
                  aria-label={places[index].town + " auf der Karte"} onClick={() => choose(index)}>{index + 1}</button>;
              })}
            </div>
            <p className="map-caption">{map.legend}</p>
          </div>
          <article className="map-selected">
            <MapPin aria-hidden="true" size={22}/>
            <div aria-live="polite"><div key={active} className="map-place"><p>{place.area}</p><h3>{place.town}</h3><p>{place.short}</p></div></div>
            <a href="#reise" className="dusk-button" onClick={() => visit(active)}>Zur Station <ArrowRight aria-hidden="true" size={16}/></a>
          </article>
        </div>
      </section>
      <section className="dusk-shell lesson-dusk">
        <div><h2>Annies Überfahrt</h2><p>Kannst du ihren Abfahrts- und Ankunftsort finden?</p></div>
        <button type="button" className="dusk-button dusk-button--primary" onClick={() => show("quiz")}>Aufgabe öffnen</button>
      </section>
    </main>
    <footer className="atlas-footer">
      <div className="dusk-shell atlas-footer-inner">
        <Brand/>
        <nav aria-label="Weitere Informationen">
          <button type="button" onClick={() => show("sources")}>Quellen</button>
          <button type="button" onClick={() => show("share")}><Share size={15} aria-hidden="true"/> Atlas teilen</button>
          <a href="/datenschutz">Datenschutz</a><a href="/impressum">Impressum &amp; Kontakt</a><a href="/hinweise">Nutzungshinweise</a>
        </nav>
        <a className="dusk-mark" href="https://github.com/xenuvu" aria-label="Xenuvu auf GitHub"><img src="/developer-mark.svg" width="28" height="28" alt=""/>xenuvu</a>
      </div>
    </footer>
    <Dialog.Root open={overlay !== null} onOpenChange={open => {if (!open) setOverlay(null);}}>
      <Dialog.Portal>
        <Dialog.Overlay className="atlas-overlay-backdrop"/>
        <Dialog.Content className="atlas-overlay" data-panel={shown} onCloseAutoFocus={event => {
          event.preventDefault();
          launcher.current?.focus({preventScroll: true});
        }}>
          <div className="overlay-header"><Dialog.Title>{overlayTitles[shown]}</Dialog.Title>
            <Dialog.Close asChild><button type="button" className="dusk-button" aria-label="Schließen"><X size={20}/></button></Dialog.Close></div>
          <Dialog.Description className="dusk-sr">{overlayTitles[shown]} im Klangatlas</Dialog.Description>
          {shown === "quiz" && <Quiz/>}
          {shown === "sources" && <Sources/>}
          {shown === "share" && <ShareAtlas/>}
          {shown === "settings" && <PreferencesPane value={preferences} onChange={setPreferences}/>}
          {shown === "menu" && <nav className="overlay-links" aria-label="Mobile Navigation">
            <a href="#reise" onClick={() => setOverlay(null)}><Headphones size={18}/> Route</a>
            <a href="#karte" onClick={() => setOverlay(null)}><Globe2 size={18}/> Karte</a>
            <button type="button" onClick={() => show("quiz")}><BookOpen size={18}/> Suchaufgabe</button>
            <button type="button" onClick={() => show("settings")}><Settings2 size={18}/> Einstellungen</button>
            <button type="button" onClick={() => show("share")}><Share size={18}/> Atlas teilen</button>
          </nav>}
        </Dialog.Content>
      </Dialog.Portal>
    </Dialog.Root>
  </>;
}

createRoot(document.getElementById("atlas")!).render(<Theme mode="dark" theme={neutralTheme}><Atlas/></Theme>);
