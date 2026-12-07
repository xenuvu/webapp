export function createStory(places, media, openStation) {
  const reduced = matchMedia("(prefers-reduced-motion: reduce)");
  const wide = matchMedia("(min-width: 861px) and (min-height: 640px)");
  const root = document.documentElement;
  const motion = () => !reduced.matches && root.dataset.motion !== "off";
  const deck = document.querySelector("#deck-window");
  const progress = document.querySelector(".scroll-line i");
  const hero = document.querySelector(".atlas-hero");
  const crossing = document.querySelector(".crossing");
  const crossingStage = crossing.querySelector(".crossing-stage");
  crossing.dataset.flightReady = "";
  const format = number => String(number).padStart(2, "0");

  document.querySelector("#deck-images").innerHTML = media.map((item, index) =>
    `<img class="deck-frame" src="/${item.img}" alt="" ${index ? 'loading="lazy"' : ''} decoding="async" width="1000" height="750">`
  ).join("");
  document.querySelector("#deck-nav").innerHTML = places.map((place, index) =>
    `<button type="button" data-step="${index}">${place.town}</button>`
  ).join("");
  document.querySelector("#route-steps").innerHTML = places.map((place, index) =>
    `<article class="route-step" data-reveal id="station-${index + 1}">
      <div class="step-index"><span>${format(index + 1)}</span> ${place.area}</div>
      <h3>${place.town}</h3>
      <p>${place.short}</p>
      <button type="button" class="button ghost step-open" data-open-station="${index}">Station öffnen <span aria-hidden="true">→</span></button>
    </article>`
  ).join("");

  const steps = [...document.querySelectorAll(".route-step")];
  const frames = [...document.querySelectorAll(".deck-frame")];
  const nav = [...document.querySelectorAll("[data-step]")];
  const title = document.querySelector("#deck-title");
  const location = document.querySelector("#deck-location");
  const count = document.querySelector("#deck-count");
  const status = document.querySelector("#story-status");

  let selected = -1;
  let frame = 0;
  let directed = null;
  let pointer = null;
  let settleTimer;

  function select(index, announce = false) {
    if (selected === index) return;
    selected = index;
    frames.forEach((element, i) => {element.dataset.active = String(i === index);});
    steps.forEach((element, i) => {element.dataset.active = String(i === index);});
    nav.forEach((element, i) => i === index ? element.setAttribute("aria-current", "step") : element.removeAttribute("aria-current"));
    title.textContent = places[index].town;
    location.textContent = places[index].area;
    count.textContent = format(index+1) + " / " + format(places.length);
    deck.dataset.station = String(index);
    if (announce) status.textContent = places[index].town + ", Station " + (index+1) + " von " + places.length;
    if (motion()) title.animate([{opacity:.25,transform:"translateY(12px)"},{opacity:1,transform:"none"}],{duration:420,easing:"cubic-bezier(.16,1,.3,1)"});
  }

  function go(index) {
    index = (index + places.length) % places.length;
    select(index, true);
    if (!wide.matches || !motion()) return;
    directed = index;
    window.clearTimeout(settleTimer);
    steps[index].scrollIntoView({behavior:"smooth",block:"center"});
    settleTimer = window.setTimeout(() => {directed = null; schedule();}, 720);
  }

  function update() {
    frame = 0;
    const maximum = document.documentElement.scrollHeight - window.innerHeight;
    progress.style.transform = "scaleX(" + Math.max(0, Math.min(1, scrollY / (maximum || 1))) + ")";
    if (motion()) {
      const rect = hero.getBoundingClientRect();
      if (rect.bottom > 0) {
        const offset = Math.max(0, Math.min(1, -rect.top / rect.height));
        hero.style.setProperty("--scroll-shift", offset * 68 + "px");
        hero.style.setProperty("--hero-zoom", String(1.04 + offset * .16));
        hero.style.setProperty("--scroll-fade", String(1 - offset * .65));
      }
    } else {
      hero.style.removeProperty("--scroll-shift");
      hero.style.removeProperty("--hero-zoom");
      hero.style.removeProperty("--scroll-fade");
    }
    if (motion()) {
      const area = crossing.getBoundingClientRect();
      if (area.top < window.innerHeight && area.bottom > 0) {
        const stage = crossingStage.getBoundingClientRect();
        const travel = (stage.top - area.top) / Math.max(1, area.height - stage.height);
        crossing.style.setProperty("--travel", String(Math.max(0, Math.min(1, travel))));
      }
    } else {
      crossing.style.removeProperty("--travel");
    }
    if (!wide.matches || !motion()) {
      deck.style.removeProperty("--deck-zoom");
      return;
    }
    if (directed !== null) return;
    const target = window.innerHeight * .52;
    const nearest = steps.reduce((best, step, index) => {
      const {top, height} = step.getBoundingClientRect();
      const distance = Math.abs(top + height/2 - target);
      return distance < best.distance ? {index, distance} : best;
    }, {index:0,distance:Infinity});
    select(nearest.index);
    const travel = Math.min(1, nearest.distance / (window.innerHeight * .28));
    deck.style.setProperty("--deck-zoom", String(1 + (1 - travel) * .075));
  }
  function schedule() {
    if (!frame) frame = requestAnimationFrame(update);
  }
  window.addEventListener("scroll", schedule, {passive:true});
  window.addEventListener("resize", schedule, {passive:true});
  window.addEventListener("wheel", () => {directed = null;}, {passive:true});
  reduced.addEventListener("change", schedule);
  new MutationObserver(schedule).observe(root,{attributes:true,attributeFilter:["data-motion"]});
  nav.forEach((element, index) => element.addEventListener("click", () => go(index)));
  document.querySelectorAll("[data-slide]").forEach(button => button.addEventListener("click", () =>
    go(selected + (button.dataset.slide === "next" ? 1 : -1))));
  deck.addEventListener("keydown", event => {
    if (event.target !== deck || !["ArrowLeft","ArrowRight"].includes(event.key)) return;
    event.preventDefault();
    go(selected + (event.key === "ArrowRight" ? 1 : -1));
  });
  deck.addEventListener("pointerdown", event => {
    if (event.pointerType === "touch" && !event.target.closest("button")) pointer = {id:event.pointerId,x:event.clientX,y:event.clientY};
  });
  deck.addEventListener("pointercancel", () => {pointer = null;});
  deck.addEventListener("pointerup", event => {
    if (!pointer || pointer.id !== event.pointerId) return;
    const dx = event.clientX - pointer.x;
    const dy = event.clientY - pointer.y;
    if (Math.abs(dx) > 48 && Math.abs(dx) > Math.abs(dy) * 1.4) go(selected + (dx < 0 ? 1 : -1));
    pointer = null;
  });
  document.querySelectorAll("[data-open-station]").forEach(button => button.addEventListener("click", () =>
    openStation(Number(button.dataset.openStation))));
  select(0);
  schedule();
}
