import { useEffect, useId, useRef, useState } from "react"
import { RotateCcw } from "lucide-react"
import { mountPixelField } from "../dist/pixel-field.js"
import { DashboardButton } from "./components/block/dashboard-shell"
import { Card, CardContent, CardHeader, CardTitle } from "./components/ui/card"
import { Switch } from "./components/ui/switch"

const storageKey = "klangatlas-console-appearance"
const accents = [
  { value: "blue", label: "Blau", color: "#86aaff" },
  { value: "teal", label: "Türkis", color: "#70dcbf" },
  { value: "violet", label: "Violett", color: "#c5a5ff" },
  { value: "gold", label: "Gold", color: "#f0bf74" },
  { value: "rose", label: "Rosé", color: "#ffa3bc" },
]
const themes = [
  { value: "dark", label: "Dunkel" },
  { value: "light", label: "Hell" },
  { value: "system", label: "Systemeinstellung" },
]
const defaults = {
  accent: "blue",
  theme: "light",
  background: true,
  intensity: "soft",
  pointer: true,
  compact: false,
  motion: true,
}

function loadAppearance() {
  try {
    const saved = JSON.parse(localStorage.getItem(storageKey) || "{}")
    return {
      accent: accents.some(({ value }) => value === saved.accent) ? saved.accent : defaults.accent,
      theme: themes.some(({ value }) => value === saved.theme) ? saved.theme : defaults.theme,
      background: saved.background !== false,
      intensity: saved.intensity === "strong" ? "strong" : "soft",
      pointer: saved.pointer !== false,
      compact: saved.compact === true,
      motion: saved.motion !== false,
    }
  } catch {
    return defaults
  }
}

export function useConsoleAppearance() {
  const [appearance, setAppearance] = useState(loadAppearance)
  const [systemDark, setSystemDark] = useState(() => matchMedia("(prefers-color-scheme: dark)").matches)
  const isDark = appearance.theme === "system" ? systemDark : appearance.theme === "dark"

  useEffect(() => {
    const media = matchMedia("(prefers-color-scheme: dark)")
    const update = () => setSystemDark(media.matches)
    media.addEventListener("change", update)
    update()
    return () => media.removeEventListener("change", update)
  }, [])

  useEffect(() => {
    Object.assign(document.documentElement.dataset, {
      consoleAccent: appearance.accent,
      consoleTheme: isDark ? "dark" : "light",
      consoleCompact: appearance.compact ? "yes" : "no",
      consoleMotion: appearance.motion ? "yes" : "no",
      consoleIntensity: appearance.intensity,
    })
    try { localStorage.setItem(storageKey, JSON.stringify(appearance)) } catch {}
  }, [appearance, isDark])

  return { appearance, setAppearance, isDark }
}

export function ConsoleBackground({ appearance }) {
  const canvas = useRef<HTMLCanvasElement>(null)
  useEffect(() => {
    if (canvas.current) return mountPixelField(canvas.current)
  }, [appearance.background])

  if (!appearance.background) return null
  return (
    <div className="console-ambient" aria-hidden="true">
      <canvas ref={canvas} className="console-grid" data-interactive={appearance.motion && appearance.pointer ? "on" : "off"} />
    </div>
  )
}

function ToggleSetting({ title, description, checked, onCheckedChange, disabled = false }) {
  const descriptionId = useId()
  return (
    <div className="setting-row">
      <div>
        <div className="font-medium">{title}</div>
        <p id={descriptionId} className="text-sm text-muted-foreground">{description}</p>
      </div>
      <Switch aria-label={title} aria-describedby={descriptionId} checked={checked} onCheckedChange={onCheckedChange} disabled={disabled} />
    </div>
  )
}

export function Appearance({ appearance, setAppearance, live, setLive }) {
  function change(key, value) {
    setAppearance(previous => ({ ...previous, [key]: value }))
  }

  return (
    <div className="appearance-grid">
      <Card>
        <CardHeader><CardTitle>Farben & Layout</CardTitle></CardHeader>
        <CardContent className="grid gap-3">
          <label className="setting-row">
            <span className="font-medium">Farbschema</span>
            <select className="setting-select" value={appearance.theme} onChange={event => change("theme", event.target.value)}>
              {themes.map(({ value, label }) => <option key={value} value={value}>{label}</option>)}
            </select>
          </label>
          <div className="setting-row setting-swatches">
            <span className="font-medium" id="console-accent-label">Akzentfarbe</span>
            <div className="flex flex-wrap gap-2" role="group" aria-labelledby="console-accent-label">
              {accents.map(accent => (
                <button type="button" key={accent.value} aria-pressed={appearance.accent === accent.value}
                  onClick={() => change("accent", accent.value)} className="appearance-swatch">
                  <span style={{ backgroundColor: accent.color }} />{accent.label}
                </button>
              ))}
            </div>
          </div>
          <ToggleSetting title="Kompakte Ansicht" description="Weniger Abstand zwischen den Karten."
            checked={appearance.compact} onCheckedChange={value => change("compact", value)} />
        </CardContent>
      </Card>

      <Card>
        <CardHeader><CardTitle>Hintergrund & Bewegung</CardTitle></CardHeader>
        <CardContent className="grid gap-3">
          <ToggleSetting title="Animierter Hintergrund" description="Zeigt das Pixelmuster im Arbeitsbereich."
            checked={appearance.background} onCheckedChange={value => change("background", value)} />
          <label className="setting-row">
            <span className="font-medium">Pixel-Intensität</span>
            <select className="setting-select" value={appearance.intensity} disabled={!appearance.background}
              onChange={event => change("intensity", event.target.value)}>
              <option value="soft">Dezent</option>
              <option value="strong">Kräftig</option>
            </select>
          </label>
          <ToggleSetting title="Pixel folgen der Maus" description="Pixel weichen dem Zeiger aus."
            checked={appearance.pointer} disabled={!appearance.background || !appearance.motion}
            onCheckedChange={value => change("pointer", value)} />
          <ToggleSetting title="Animationen" description="Die Systemeinstellung für reduzierte Bewegung hat Vorrang."
            checked={appearance.motion} onCheckedChange={value => change("motion", value)} />
        </CardContent>
      </Card>

      <Card className="appearance-wide">
        <CardHeader><CardTitle>Aktualisierung</CardTitle></CardHeader>
        <CardContent className="grid gap-4">
          <ToggleSetting title="Live-Aktualisierung" description="Alle 30 Sekunden, solange die Seite sichtbar ist."
            checked={live} onCheckedChange={setLive} />
          <DashboardButton className="justify-self-start" onClick={() => setAppearance(defaults)}>
            <RotateCcw /> Darstellung zurücksetzen
          </DashboardButton>
        </CardContent>
      </Card>
    </div>
  )
}
