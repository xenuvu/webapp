import {places, media} from "./stations.js";
import {updateJourney} from "./route-ui.js";
import {createStory} from "./story.js";

const byId = id => document.getElementById(id);
const root = document.documentElement;
const dialog = byId("atlas-dialog");
const content = byId("dialog-content");
const visited = new Set();
const property = [
  ["theme", "klangatlas-theme", "light", ["light", "dark"], "Farbschema", ["Hell", "Dunkel"]],
  ["textSize", "klangatlas-text-size", "normal", ["normal", "large"], "Textgröße", ["Normal", "Groß"]],
  ["motion", "klangatlas-motion", "on", ["on", "off"], "Animationen", ["Nach Systemeinstellung", "Reduziert"]],
  ["atlasPixels", "klangatlas-pixels", "reactive", ["reactive", "still", "off"], "Pixelhintergrund", ["Reagiert auf die Maus", "Statisch", "Aus"]]
];
for (const [key, storage, fallback, allowed] of property) {
  let saved;
  try { saved = localStorage.getItem(storage); } catch {}
  root.dataset[key] = allowed.includes(saved) ? saved : fallback;
}

let selected = 0;
let region = "ireland";
const regions = {
  ireland: {map: "irland", bounds: [-12.15, 51.23, -4.55, 55.55], stops: [0, 1, 2], legend:"Wähle einen Ort auf der Karte."},
  atlantic: {map: "atlantik", bounds: [-84, 35, 3, 61], stops: [1, 2, 3], legend:"Gestrichelt · 1847 über Liverpool nach Kanada. Durchgezogen · 1891/92 von Cobh nach New York."}
};
const link = (url, label) => `<a href="${url}" target="_blank" rel="noopener noreferrer">${label}</a>`;

function draw() {
  root.classList.toggle("dark", root.dataset.theme === "dark");
  const {map, bounds: [left, bottom, right, top], stops, legend} = regions[region];
  const [place, audio] = [places[selected], media[selected]];
  const image = byId("map-image");
  image.src = "/" + map + (root.dataset.theme === "dark" ? "-dark" : "") + ".svg";
  byId("legend").textContent = legend;
  byId("pins").innerHTML = stops.map(index => {
    const [lon, lat] = places[index].pos;
    return `<button class="map-marker" type="button" data-action="marker" data-index="${index}" aria-pressed="${index === selected}" aria-label="${index+1}. ${places[index].town}" style="left:${(lon-left)/(right-left)*100}%;top:${(top-lat)/(top-bottom)*100}%">${index+1}</button>`;
  }).join("");
  byId("station-detail").innerHTML = `<div class="photo"><img src="/${audio.img}" alt="${place.name}"></div><div class="station-info">
    <span class="eyebrow">${place.area}</span><h3>${place.town}</h3><p>${place.short}</p>
    <button class="button primary" type="button" data-action="detail">Station und Hörbeispiel</button></div>`;
  document.querySelectorAll(".segmented button").forEach(button => button.setAttribute("aria-pressed", button.dataset.action === region));
  renderProgress();
}
function renderProgress() {
  updateJourney(visited.size, places.length);
  byId("progress-label").textContent = visited.size + " von " + places.length + " besucht";
}
function pick(index) {
  if (!places[index]) return;
  selected = index;
  visited.add(index);
  if (!regions[region].stops.includes(index)) region = region === "ireland" ? "atlantic" : "ireland";
  draw();
  document.querySelector(`.map-marker[data-index="${index}"]`)?.focus({preventScroll:true});
}
function show(markup) {
  content.innerHTML = markup;
  if (!dialog.open) dialog.showModal();
  dialog.scrollTop = 0;
}
async function closeDialog() {
  if (!dialog.open || dialog.hasAttribute("data-closing")) return;
  if (root.dataset.motion !== "off" && !matchMedia("(prefers-reduced-motion: reduce)").matches) {
    dialog.dataset.closing = "";
    content.querySelector("audio")?.pause();
    const exit = dialog.getAnimations().find(animation => animation.animationName === "atlas-dialog-out");
    if (exit) await exit.finished.catch(() => {});
  }
  dialog.close();
  dialog.removeAttribute("data-closing");
}
dialog.querySelector(".dialog-close button").addEventListener("click", closeDialog);
dialog.addEventListener("cancel", event => {
  event.preventDefault();
  void closeDialog();
});
let pressedBackdrop = false;
function onBackdrop(event) {
  const box = dialog.getBoundingClientRect();
  return event.target === dialog && (event.clientX < box.left || event.clientX > box.right ||
    event.clientY < box.top || event.clientY > box.bottom);
}
dialog.addEventListener("pointerdown", event => { pressedBackdrop = onBackdrop(event); });
dialog.addEventListener("click", event => {
  if (pressedBackdrop && onBackdrop(event)) void closeDialog();
  pressedBackdrop = false;
});
dialog.addEventListener("close", () => { if (!dialog.open) content.replaceChildren(); });

function detail() {
  const place = places[selected], audio = media[selected];
  visited.add(selected);
  renderProgress();
  show(`<p class="eyebrow">${place.town}</p><h2>${place.name}</h2><img class="photo" src="/${audio.img}" alt="${place.name}">
    <small>${link(audio.photoSource, audio.credit)} · ${link(audio.license, "Bildlizenz")}</small>
    <p>${place.short}</p><p>${place.geo}</p><h3>${audio.track}</h3><p>${place.listen}</p>
    <audio controls preload="none" src="/${audio.audio}" aria-label="${audio.track}"></audio><small>${audio.attribution}</small>
    <h3>Historische Musik</h3><p>${link(audio.musicSource, audio.archiveTrack)} · ${link(place.source,"Quelle des Ortes")}</p>`);
}
function task() {
  const options = "<option value=''>Ort wählen</option>" + places.map(place => `<option>${place.town}</option>`).join("");
  show(`<h2>Annies Überfahrt</h2><p>Von welchem Hafen fuhr Annie Moore ab und wo wurde sie nach der Überfahrt registriert?</p>
    <form id="quiz"><label>Abfahrt<select required name="start">${options}</select></label><label>Ankunft<select required name="end">${options}</select></label>
    <button class="button primary">Antwort prüfen</button><p role="status" id="quiz-result"></p></form>`);
  byId("quiz").addEventListener("submit", event => {
    event.preventDefault();
    const answer = new FormData(event.currentTarget);
    byId("quiz-result").textContent = answer.get("start") === "Cobh" && answer.get("end") === "Ellis Island"
      ? "Richtig. Annie reiste von Cobh nach Ellis Island. Dort wurde sie am 1. Januar 1892 registriert."
      : "Schau auf die durchgezogene Route von 1891/92. In welcher Richtung reiste Annie?";
  });
}
function sources() {
  show("<h2>Quellen &amp; Bildnachweise</h2>" + places.map((place, index) => {
    const item = media[index];
    return `<h3>${place.town}</h3><p>${link(place.source,"Gebäude und Geschichte")} · ${link(item.photoSource,item.credit)} · ${link(item.license,"Bildlizenz")}<br>${link(item.musicSource,item.archiveTrack)}</p>`;
  }).join("") + `<h3>Kartografie &amp; Hintergrund</h3><p>${link("https://www.naturalearthdata.com/","Natural Earth (Public Domain)")}. Die eingezeichneten Routen sind vereinfacht.<br>
    ${link("https://www.met.ie/index.php/climate/climate-of-ireland","Met Éireann")} · ${link("https://www.itma.ie/blog/using-ai-technology-on-michael-colemans-recordings/","ITMA: Michael Coleman")}</p>`);
}
function share() {
  show(`<h2>Atlas teilen</h2><p>Scanne den QR-Code mit der Kamera deines Geräts.</p><img class="qr" src="/klasse.svg" alt="QR-Code für atlas.srjakob.com">
    <a href="https://atlas.srjakob.com/">atlas.srjakob.com</a><button type="button" class="button primary" id="copy-atlas">Link kopieren</button><p id="copy-result" role="status"></p>`);
  byId("copy-atlas").addEventListener("click", async () => {
    try {
      await navigator.clipboard.writeText("https://atlas.srjakob.com/");
      byId("copy-result").textContent = "Link kopiert.";
    } catch { byId("copy-result").textContent = "Du kannst den Link oben auswählen und kopieren."; }
  });
}
function preferences() {
  show("<h2>Einstellungen</h2><p>Deine Auswahl gilt in diesem Browser.</p>" + property.map(([key,,,values,label,labels]) =>
    `<label>${label}<select name="${key}">${values.map((value,i)=>`<option value="${value}">${labels[i]}</option>`).join("")}</select></label>`
  ).join("") + '<button type="button" class="button ghost" id="reset-prefs">Zurücksetzen</button>');
  function update(key, storage, value) {
    root.dataset[key] = value;
    try { localStorage.setItem(storage, value); } catch {}
    if (key === "theme") draw();
  }
  for (const [key, storage] of property) {
    const select = content.querySelector(`[name="${key}"]`);
    select.value = root.dataset[key];
    select.addEventListener("change", () => update(key, storage, select.value));
  }
  byId("reset-prefs").addEventListener("click", () => {
    for (const [key, storage, fallback] of property) {
      content.querySelector(`[name="${key}"]`).value = fallback;
      update(key, storage, fallback);
    }
  });
}
const actions = {detail, task, share, sources, preferences,
  ireland: () => {region = "ireland"; draw();}, atlantic: () => {region = "atlantic"; draw();},
  marker: pick};
document.addEventListener("click", event => {
  const button = event.target.closest("button[data-action]");
  if (button) actions[button.dataset.action]?.(Number(button.dataset.index));
});
draw();

const hero = document.querySelector(".hero-copy");
hero.addEventListener("pointermove", event => {
  if (root.dataset.atlasPixels !== "reactive" || root.dataset.motion === "off" ||
      matchMedia("(prefers-reduced-motion: reduce)").matches || event.pointerType !== "mouse") return;
  const rect = hero.getBoundingClientRect();
  hero.style.setProperty("--point-x", event.clientX - rect.left + "px");
  hero.style.setProperty("--point-y", event.clientY - rect.top + "px");
});

createStory(places, media, index => {
  selected = index;
  if (!regions[region].stops.includes(index)) region = region === "ireland" ? "atlantic" : "ireland";
  draw();
  detail();
});
