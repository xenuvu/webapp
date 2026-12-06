/** Draw a static field, then move nearby pixels while a mouse is over it. */
export function mountPixelField(canvas) {
  const ctx = canvas.getContext('2d');
  if (!ctx) return () => {};

  const root = document.documentElement;
  const reduced = matchMedia('(prefers-reduced-motion: reduce)');
  const mouse = matchMedia('(any-hover: hover) and (any-pointer: fine)');
  const radius = 158;
  let points = [];
  let color = '#82bab0';
  let width = 0;
  let height = 0;
  let frame = 0;
  let pointerActive = false;
  let strength = 0;
  let x = 0;
  let y = 0;

  function queue() {
    if (!frame) frame = requestAnimationFrame(draw);
  }

  function draw() {
    frame = 0;
    ctx.clearRect(0, 0, width, height);
    if (!width || !height || !points.length) return;

    const target = pointerActive ? 1 : 0;
    strength += (target - strength) * .22;
    if (strength < .01) strength = 0;
    if (strength > .99) strength = 1;

    ctx.fillStyle = color;
    for (const point of points) {
      let px = point.x;
      let py = point.y;
      let influence = 0;
      if (strength) {
        const dx = px - x;
        const dy = py - y;
        const distance = Math.hypot(dx, dy);
        influence = Math.max(0, 1 - distance / radius) ** 2 * strength;
        const push = influence * (24 + 9 * Math.sin(distance / 13));
        px += dx / Math.max(distance, 1) * push;
        py += dy / Math.max(distance, 1) * push;
      }

      ctx.globalAlpha = Math.min(1, point.alpha + influence * .72);
      const size = point.size + influence * 2.8;
      ctx.fillRect(Math.round(px), Math.round(py), size, size);
    }
    if (strength !== target) queue();
  }

  function allowsMovement() {
    const { motion, background } = root.dataset;
    return mouse.matches && !reduced.matches && motion !== 'off' &&
      background !== 'static' && background !== 'off' && canvas.dataset.interactive !== 'off';
  }

  function refresh() {
    const rect = canvas.getBoundingClientRect();
    width = rect.width;
    height = rect.height;
    const dpr = Math.min(devicePixelRatio || 1, 2);
    canvas.width = Math.round(width * dpr);
    canvas.height = Math.round(height * dpr);
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    color = getComputedStyle(canvas).getPropertyValue('--pixel-color').trim() || color;

    const step = Math.max(12, Math.ceil(Math.sqrt(width * height / 8500)));
    points = [];
    for (let py = step / 2; py < height; py += step) {
      for (let px = step / 2; px < width; px += step) {
        const u = px / width;
        const v = py / height;
        const crest = Math.cos(v * 17 + Math.sin(u * 5 - v * 3) * 2.4 + u * 6);
        const focus = Math.max(0, 1 - Math.hypot((u - .72) * 1.15, (v - .32) * 1.05));
        points.push({
          x: px,
          y: py,
          alpha: .085 + focus * (.16 + Math.max(0, crest) ** 4 * .42),
          size: crest > .86 ? 2 : 1,
        });
      }
    }
    if (!allowsMovement()) {
      pointerActive = false;
      strength = 0;
    }
    queue();
  }

  function clearPointer() {
    if (!pointerActive) return;
    pointerActive = false;
    queue();
  }

  function move(event) {
    if (event.pointerType !== 'mouse' || !allowsMovement()) return;
    const rect = canvas.getBoundingClientRect();
    x = event.clientX - rect.left;
    y = event.clientY - rect.top;
    if (x < 0 || y < 0 || x >= width || y >= height) {
      clearPointer();
      return;
    }
    pointerActive = true;
    queue();
  }

  const sizeObserver = new ResizeObserver(refresh);
  const styleObserver = new MutationObserver(refresh);
  sizeObserver.observe(canvas);
  styleObserver.observe(root, { attributes: true, attributeFilter: ['data-theme', 'data-motion', 'data-background', 'data-console-accent', 'data-console-theme'] });
  styleObserver.observe(canvas, { attributes: true, attributeFilter: ['data-interactive'] });
  window.addEventListener('pointermove', move, { passive: true });
  window.addEventListener('scroll', clearPointer, { capture: true, passive: true });
  document.documentElement.addEventListener('pointerleave', clearPointer);
  window.addEventListener('blur', clearPointer);
  reduced.addEventListener('change', refresh);
  refresh();

  return () => {
    cancelAnimationFrame(frame);
    sizeObserver.disconnect();
    styleObserver.disconnect();
    window.removeEventListener('pointermove', move);
    window.removeEventListener('scroll', clearPointer, true);
    document.documentElement.removeEventListener('pointerleave', clearPointer);
    window.removeEventListener('blur', clearPointer);
    reduced.removeEventListener('change', refresh);
  };
}

for (const canvas of document.querySelectorAll('canvas[data-pixel-field]')) mountPixelField(canvas);
