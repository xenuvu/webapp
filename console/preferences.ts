export const materials = ["solid","glass","frost","aurora"] as const;
export type Material = typeof materials[number];
export const defaults = {
  accent:"lime", material:"glass" as Material, background:true, motion:true, pointer:true, compact:false, pattern:"wave",
  startPage:"home", refreshSeconds:30, live:false, qrInverted:true, rail:false,
  metrics:true, recent:true, shortcuts:true, chartDays:7, chartStyle:"area"
};
export type Prefs = typeof defaults;
const key = "klangatlas-console-appearance";
export const intervals = [15,30,60,120];

export function readPreferences(): Prefs {
  try {
    const saved = JSON.parse(localStorage.getItem(key) || "{}");
    const value = {...defaults};
    for (const property of ["background","motion","pointer","compact","live","qrInverted","rail","metrics","recent","shortcuts"] as const) {
      if (typeof saved[property] === "boolean") value[property] = saved[property];
    }
    if (["lime","blue","teal","violet","gold"].includes(saved.accent)) value.accent = saved.accent;
    if (materials.includes(saved.material)) value.material = saved.material;
    if (saved.pattern === "grid") value.pattern = "grid";
    if (["home","analytics","map","settings","visitors","admins","appearance"].includes(saved.startPage)) value.startPage = saved.startPage;
    if (intervals.includes(saved.refreshSeconds)) value.refreshSeconds = saved.refreshSeconds;
    if ([7,30].includes(saved.chartDays)) value.chartDays = saved.chartDays;
    if (saved.chartStyle === "bars") value.chartStyle = "bars";
    return value;
  } catch { return defaults; }
}
export function storePreferences(value: Prefs) {
  try { localStorage.setItem(key,JSON.stringify(value)); } catch {}
}
