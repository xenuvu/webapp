import EmblaCarousel from "./ui/embla.js";

export function createStory(places, media, openStation) {
  const reduced = matchMedia("(prefers-reduced-motion: reduce)");
  const wide = matchMedia("(min-width: 861px) and (min-height: 640px)");
  const root = document.documentElement;
  const motion = () => !reduced.matches && root.dataset.motion !== "off";
  const deck = document.querySelector("#deck-window");
  const progress = document.querySelector(".scroll-line i");
  const hero = document.querySelector(".atlas-hero");
  const crossing = document.querySelector(".crossing");
  const crossingPath = crossing.querySelector("path");
  const marker = crossing.querySelector("circle");
  const crossingLength = crossingPath.getTotalLength();
  const format = number => String(number).padStart(2, "0");

  document.querySelector("#deck-images").innerHTML = media.map((item, index) =>
    `<div class="embla__slide"><img class="deck-frame" src="/${item.img}" alt="" ${index ? 'loading="lazy"' : ''} decoding="async" width="1000" height="750"></div>`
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

  const carousel = EmblaCarousel(deck.querySelector(".embla__viewport"), {
    loop: true, align: "start", duration: motion() ? 25 : 0
  });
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
  let settleTimer;

  function select(index, announce = false) {
    if (selected === index) return;
    selected = index;
    if (carousel.selectedScrollSnap() !== index) carousel.scrollTo(index, wide.matches || !motion());
    frames.forEach((element, i) => {element.dataset.active = String(i === index);});
    steps.forEach((element, i) => {element.dataset.active = String(i === index);});
    nav.forEach((element, i) => i === index ? element.setAttribute("aria-current", "step") : element.removeAttribute("aria-current"));
    title.textContent = places[index].town;
    location.textContent = places[index].area;
    count.textContent = format(index+1) + " / " + format(places.length);
    deck.dataset.station = String(index);
    if (announce) status.textContent = places[index].town + ", Station " + (index+1) + " von " + places.length;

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
        hero.style.setProperty("--hero-zoom", String(1 + offset * .07));
      }
      const area = crossing.getBoundingClientRect();
      if (area.top < window.innerHeight && area.bottom > 0) {
        const travel = Math.max(0, Math.min(1, (window.innerHeight * .8 - area.top) / (area.height + window.innerHeight * .42)));
        const point = crossingPath.getPointAtLength(crossingLength * travel);
        crossing.style.setProperty("--travel", String(travel));
        marker.setAttribute("cx", String(point.x));
        marker.setAttribute("cy", String(point.y));
      }
    } else {
      hero.style.removeProperty("--hero-zoom");
    }
    if (!wide.matches || !motion()) return;
    if (directed !== null) return;
    const target = window.innerHeight * .52;
    const nearest = steps.reduce((best, step, index) => {
      const {top, height} = step.getBoundingClientRect();
      const distance = Math.abs(top + height/2 - target);
      return distance < best.distance ? {index, distance} : best;
    }, {index:0,distance:Infinity});
    select(nearest.index);
  }
  function schedule() {
    if (!frame) frame = requestAnimationFrame(update);
  }
  window.addEventListener("scroll", schedule, {passive:true});
  window.addEventListener("resize", schedule, {passive:true});
  window.addEventListener("wheel", () => {directed = null;}, {passive:true});
  function updateMotion() {
    carousel.reInit({duration: motion() ? 25 : 0});
    schedule();
  }
  reduced.addEventListener("change", updateMotion);
  new MutationObserver(updateMotion).observe(root,{attributes:true,attributeFilter:["data-motion"]});
  nav.forEach((element, index) => element.addEventListener("click", () => go(index)));
  document.querySelectorAll("[data-slide]").forEach(button => button.addEventListener("click", () =>
    go(selected + (button.dataset.slide === "next" ? 1 : -1))));
  deck.addEventListener("keydown", event => {
    if (event.target !== deck || !["ArrowLeft","ArrowRight"].includes(event.key)) return;
    event.preventDefault();
    go(selected + (event.key === "ArrowRight" ? 1 : -1));
  });
  carousel.on("select", api => {
    const index = api.selectedScrollSnap();
    if (index !== selected) go(index);
  });
  document.querySelectorAll("[data-open-station]").forEach(button => button.addEventListener("click", () =>
    openStation(Number(button.dataset.openStation))));
  select(0);
  schedule();
}
