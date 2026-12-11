export const routeId = "reise";

export const regions = {
  ireland: {
    image: "irland", label: "Irland", bounds: [-12.15, 51.23, -4.55, 55.55],
    places: [0, 1, 2], legend: "Drei Stationen in Irland"
  },
  atlantic: {
    image: "atlantik", label: "Nordatlantik", bounds: [-84, 35, 3, 61],
    places: [1, 2, 3], legend: "Gestrichelt · Auswanderung 1847. Durchgezogen · Annies Route 1891/92."
  }
} as const;

export type Region = keyof typeof regions;

export const settings = {
  theme: {storage: "klangatlas-theme", label: "Farbschema", options: [["dark", "Dusk"], ["light", "Hell"]]},
  textSize: {storage: "klangatlas-text-size", label: "Textgröße", options: [["normal", "Normal"], ["large", "Groß"]]},
  motion: {storage: "klangatlas-motion", label: "Animationen", options: [["on", "Nach Systemeinstellung"], ["off", "Reduziert"]]},
  pixels: {storage: "klangatlas-pixels", label: "Pixelhintergrund", options: [["reactive", "Reagiert auf die Maus"], ["still", "Statisch"], ["off", "Aus"]]}
} as const;

type Setting = keyof typeof settings;
export type Preferences = Record<Setting, string>;
const settingKeys = Object.keys(settings) as Setting[];

export function readPreferences(useSaved = true): Preferences {
  return Object.fromEntries(settingKeys.map(key => {
    const {storage, options} = settings[key];
    let saved: string | null = null;
    if (useSaved) {
      try { saved = localStorage.getItem(storage); } catch {}
    }
    return [key, options.some(([value]) => value === saved) ? saved! : options[0][0]];
  })) as Preferences;
}

export function storePreferences(preferences: Preferences) {
  const page = document.documentElement;
  page.dataset.theme = preferences.theme;
  page.dataset.textSize = preferences.textSize;
  page.dataset.motion = preferences.motion;
  page.dataset.atlasPixels = preferences.pixels;
  for (const key of settingKeys) {
    try { localStorage.setItem(settings[key].storage, preferences[key]); } catch {}
  }
}
