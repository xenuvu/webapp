const prefersStill = matchMedia("(prefers-reduced-motion: reduce)");
const pointerFine = matchMedia("(any-pointer: fine) and (any-hover: hover)");
const root = document.documentElement;

for (const scene of document.querySelectorAll("[data-scene]")) {
  const canvas = scene.querySelector("canvas");
  const ctx = canvas?.getContext("2d");
  let frame = 0;
  let visible = true;
  let pointer = null;
  let x = -500;
  let y = -500;
  let force = 0;
  const reactive = () => visible && pointerFine.matches && !prefersStill.matches &&
    root.dataset.motion !== "off" && root.dataset.atlasPixels !== "still" && root.dataset.atlasPixels !== "off";
  function schedule() {
    if (!frame) frame = requestAnimationFrame(draw);
  }
  function draw() {
    frame = 0;
    if (!visible || !ctx) return;
    const {width, height} = scene.getBoundingClientRect();
    const scale = Math.min(1.5, window.devicePixelRatio || 1);
    const bitmapWidth = Math.round(width * scale);
    const bitmapHeight = Math.round(height * scale);
    if (canvas.width !== bitmapWidth) canvas.width = bitmapWidth;
    if (canvas.height !== bitmapHeight) canvas.height = bitmapHeight;
    ctx.setTransform(scale, 0, 0, scale, 0, 0);
    ctx.clearRect(0, 0, width, height);
    if (!width || !height || root.dataset.atlasPixels === "off") return;
    const active = reactive() && pointer;
    force = reactive() ? force * .79 + (active ? .21 : 0) : 0;
    if (active) {
      x += (pointer.x - x) * .28;
      y += (pointer.y - y) * .28;
    }
    const step = 20;
    for (let row = 0; row * step < height; row++) {
      for (let col = 0; col * step < width; col++) {
        const px = col * step + step / 2;
        const ridge = height * (.64 + .14 * Math.sin(col / 11));
        const py = row * step + Math.sin(col / 12 + row / 7) * 7;
        const band = Math.exp(-Math.abs(py - ridge) / (height * .20));
        const dx = px - x;
        const dy = py - y;
        const push = Math.max(0, 1 - Math.hypot(dx, dy) / 160) ** 2 * force;
        const size = .7 + band * 1.3 + push * 4;
        ctx.globalAlpha = Math.min(.95, band * .3 + (active ? push * .75 : 0));
        ctx.fillStyle = (col + row * 3) % 8 ? "#c9fc87" : "#e4e6d9";
        ctx.fillRect(px + dx * push * .5, py + dy * push * .5, size, size);
      }
    }
    ctx.globalAlpha = 1;
    if (reactive() && (active ? Math.hypot(pointer.x - x, pointer.y - y) > .3 || force < .99 : force > .01)) {
      schedule();
    }
  }
  function reset() {
    pointer = null;
    scene.style.removeProperty("--parallax-x");
    scene.style.removeProperty("--parallax-y");
    schedule();
  }
  scene.addEventListener("pointermove", event => {
    if (event.pointerType !== "mouse" || !reactive()) return;
    const rect = scene.getBoundingClientRect();
    pointer = {x: event.clientX - rect.left, y: event.clientY - rect.top};
    if (force < .02) ({x, y} = pointer);
    scene.style.setProperty("--parallax-x", `${(pointer.x / rect.width - .5) * -19}px`);
    scene.style.setProperty("--parallax-y", `${(pointer.y / rect.height - .5) * -15}px`);
    schedule();
  });
  scene.addEventListener("pointerleave", reset);
  prefersStill.addEventListener("change", reset);
  new MutationObserver(reset).observe(root, {attributes: true, attributeFilter: ["data-motion", "data-atlas-pixels"]});
  new IntersectionObserver(([entry]) => {
    visible = entry.isIntersecting;
    reset();
  }).observe(scene);
  new ResizeObserver(schedule).observe(scene);
}

if (!prefersStill.matches && "IntersectionObserver" in window) {
  const observer = new IntersectionObserver(entries => {
    for (const entry of entries) {
      if (!entry.isIntersecting) continue;
      if (root.dataset.motion !== "off" && !prefersStill.matches) entry.target.animate(
        [{opacity: .45, transform: "translateY(25px)"}, {opacity: 1, transform: "translateY(0)"}],
        {duration: 720, easing: "cubic-bezier(.16, 1, .3, 1)"});
      observer.unobserve(entry.target);
    }
  }, {threshold: .12});
  for (const section of document.querySelectorAll("[data-reveal]")) observer.observe(section);
}
