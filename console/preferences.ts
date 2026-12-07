export const defaults = {accent:"blue", background:true, motion:true, pointer:true, compact:false, pattern:"wave", startPage:"home", refreshSeconds:30, live:false, qrInverted:true};
export type Prefs = typeof defaults;
const key = "klangatlas-console-appearance";
export const intervals = [15,30,60,120];

export function readPreferences(): Prefs {
  try {
    const saved = JSON.parse(localStorage.getItem(key) || "{}");
    const value = {...defaults};
    for (const property of ["background","motion","pointer","compact","live","qrInverted"] as const) {
      if (typeof saved[property] === "boolean") value[property] = saved[property];
    }
    if (["blue","teal","violet","gold"].includes(saved.accent)) value.accent = saved.accent;
    if (saved.pattern === "grid") value.pattern = "grid";
    if (["home","analytics","map","settings"].includes(saved.startPage)) value.startPage = saved.startPage;
    if (intervals.includes(saved.refreshSeconds)) value.refreshSeconds = saved.refreshSeconds;
    return value;
  } catch { return defaults; }
}
export function storePreferences(value: Prefs) {
  try { localStorage.setItem(key,JSON.stringify(value)); } catch {}
}
