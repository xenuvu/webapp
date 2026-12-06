import {DashboardButton} from "./components/block/dashboard-shell";
import {Card, CardContent, CardDescription, CardHeader, CardTitle} from "./components/ui/card";
import {Switch} from "./components/ui/switch";

const accents = [
  {value: "blue", label: "Blau", color: "#82aaff"},
  {value: "teal", label: "Türkis", color: "#73d9b8"},
  {value: "violet", label: "Violett", color: "#c5a6ff"},
  {value: "gold", label: "Gold", color: "#eac284"}
];
const startPages = [
  {value: "home", label: "Dashboard"},
  {value: "analytics", label: "Analytics"},
  {value: "map", label: "Login-Karte"},
  {value: "settings", label: "Website & Zugang"}
];
const intervals = [15, 30, 60, 120];
const storageKey = "klangatlas-console-appearance";

export const defaultAppearance = {
  accent: "blue", background: true, compact: false, motion: true,
  pointer: true, pattern: "wave", startPage: "home",
  live: false, refreshSeconds: 30, qrInverted: true
};

export function loadAppearance() {
  try {
    const saved = JSON.parse(localStorage.getItem(storageKey) || "{}");
    const defaults = defaultAppearance;
    return {
      accent: accents.some(accent => accent.value === saved.accent) ? saved.accent : defaults.accent,
      background: saved.background !== false,
      compact: saved.compact === true,
      motion: saved.motion !== false,
      pointer: saved.pointer !== false,
      pattern: saved.pattern === "grid" ? "grid" : defaults.pattern,
      startPage: startPages.some(page => page.value === saved.startPage) ? saved.startPage : defaults.startPage,
      live: saved.live === true,
      refreshSeconds: intervals.includes(saved.refreshSeconds) ? saved.refreshSeconds : defaults.refreshSeconds,
      qrInverted: saved.qrInverted !== false
    };
  } catch {
    return defaultAppearance;
  }
}

export function saveAppearance(appearance: typeof defaultAppearance) {
  try {
    localStorage.setItem(storageKey, JSON.stringify(appearance));
  } catch {}
}

export function Appearance({appearance, onChange, onReset}) {
  const toggles = [
    {key: "background", label: "Animierter Hintergrund", detail: "Farbige Pixel hinter dem Arbeitsbereich."},
    {key: "pointer", label: "Mausreaktion", detail: "Pixel weichen dem Zeiger aus. Auf Touch-Geräten bleibt das Muster statisch.", disabled: !appearance.background || !appearance.motion},
    {key: "motion", label: "Animationen", detail: "Berücksichtigt die Einstellung für reduzierte Bewegung deines Systems."},
    {key: "compact", label: "Kompakte Ansicht", detail: "Weniger Abstand zwischen Statistik- und Inhaltskarten."}
  ];
  return <>
    <Card>
      <CardHeader>
        <CardTitle role="heading" aria-level={3}>Farben und Hintergrund</CardTitle>
        <CardDescription>Diese Einstellungen gelten für diesen Browser.</CardDescription>
      </CardHeader>
      <CardContent className="grid gap-3">
        <div className="flex flex-wrap gap-2" role="group" aria-label="Akzentfarbe">
          {accents.map(accent => <button type="button" key={accent.value}
            aria-pressed={appearance.accent === accent.value} className="appearance-swatch"
            onClick={() => onChange("accent", accent.value)}>
            <span style={{background: accent.color}}/>{accent.label}
          </button>)}
        </div>
        <label className="setting-row">
          <span>Pixelmuster</span>
          <select value={appearance.pattern} disabled={!appearance.background}
            onChange={event => onChange("pattern", event.target.value)}>
            <option value="wave">Welle</option>
            <option value="grid">Raster</option>
          </select>
        </label>
        {toggles.map(setting => <div key={setting.key} className="setting-row">
          <div><div className="font-medium">{setting.label}</div>
            <p className="text-xs text-muted-foreground">{setting.detail}</p></div>
          <Switch aria-label={setting.label} checked={appearance[setting.key]}
            disabled={setting.disabled} onCheckedChange={value => onChange(setting.key, value)}/>
        </div>)}
      </CardContent>
    </Card>
    <Card>
      <CardHeader><CardTitle role="heading" aria-level={3}>Arbeitsbereich</CardTitle></CardHeader>
      <CardContent className="grid gap-3">
        <label className="setting-row">
          <span>Startansicht</span>
          <select value={appearance.startPage} onChange={event => onChange("startPage", event.target.value)}>
            {startPages.map(page => <option key={page.value} value={page.value}>{page.label}</option>)}
          </select>
        </label>
        <div className="setting-row">
          <div><div className="font-medium">Live-Aktualisierung</div>
            <p className="text-xs text-muted-foreground">Aktualisiert die Daten, solange die Seite sichtbar ist.</p></div>
          <Switch aria-label="Live-Aktualisierung" checked={appearance.live}
            onCheckedChange={value => onChange("live", value)}/>
        </div>
        <label className="setting-row">
          <span>Aktualisierungsintervall</span>
          <select value={appearance.refreshSeconds} onChange={event => onChange("refreshSeconds", Number(event.target.value))}>
            {intervals.map(seconds => <option key={seconds} value={seconds}>{seconds} Sekunden</option>)}
          </select>
        </label>
        <div className="setting-row">
          <div className="font-medium">QR-Code standardmäßig invertieren</div>
          <Switch aria-label="QR-Code standardmäßig invertieren" checked={appearance.qrInverted}
            onCheckedChange={value => onChange("qrInverted", value)}/>
        </div>
        <DashboardButton className="justify-self-start" onClick={onReset}>Darstellung zurücksetzen</DashboardButton>
      </CardContent>
    </Card>
  </>;
}
