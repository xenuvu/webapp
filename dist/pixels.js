class AtlasPixels extends HTMLElement {
  static observedAttributes = ["pattern", "reactive", "palette"];

  connectedCallback() {
    this.canvas = document.createElement("canvas");
    this.replaceChildren(this.canvas);
    this.context = this.canvas.getContext("2d");
    if (!this.context) return;

    this.abort = new AbortController();
    const options = {signal: this.abort.signal};
    this.motion = matchMedia("(prefers-reduced-motion: reduce)");
    this.mouse = matchMedia("(any-pointer: fine) and (any-hover: hover)");
    this.visibility = new IntersectionObserver(([entry]) => {
      this.visible = entry.isIntersecting;
      if (!this.visible) this.target = null;
      this.schedule();
    });
    this.visibility.observe(this);
    this.resize = new ResizeObserver(() => this.schedule());
    this.resize.observe(this);
    this.motion.addEventListener("change", () => this.clearPointer(), options);
    this.mouse.addEventListener("change", () => this.clearPointer(), options);
    document.addEventListener("pointermove", event => {
      if (event.pointerType !== "mouse" || !this.canReact()) return;
      this.target = {x: event.clientX, y: event.clientY};
      this.schedule();
    }, {...options, passive: true});
    document.addEventListener("pointerout", event => {
      if (!(event.relatedTarget instanceof Node) || !document.documentElement.contains(event.relatedTarget)) {
        this.clearPointer();
      }
    }, options);
    window.addEventListener("blur", () => this.clearPointer(), options);
    window.addEventListener("scroll", () => this.schedule(), {...options, capture: true, passive: true});
    this.observeTheme = new MutationObserver(() => this.clearPointer());
    this.observeTheme.observe(document.documentElement, {
      attributes: true, attributeFilter: ["data-motion", "data-theme", "data-atlas-pixels"]
    });
    this.schedule();
  }

  disconnectedCallback() {
    this.abort?.abort();
    this.visibility?.disconnect();
    this.resize?.disconnect();
    this.observeTheme?.disconnect();
    cancelAnimationFrame(this.frame);
    this.frame = 0;
    this.visible = false;
    this.target = null;
    this.strength = 0;
  }

  attributeChangedCallback() {
    this.clearPointer();
  }

  canReact() {
    return this.visible && !this.motion.matches && this.mouse.matches &&
      this.getAttribute("reactive") !== "off" && document.documentElement.dataset.motion !== "off" &&
      !["still", "off"].includes(document.documentElement.dataset.atlasPixels);
  }

  clearPointer() {
    this.target = null;
    this.schedule();
  }

  schedule() {
    if (this.context && this.isConnected && !this.frame) {
      this.frame = requestAnimationFrame(() => this.draw());
    }
  }

  draw() {
    this.frame = 0;
    if (!this.visible) return;
    const {width, height, left, top} = this.getBoundingClientRect();
    if (!width || !height) return;
    const ratio = Math.min(devicePixelRatio || 1, 2);
    const pixelWidth = Math.round(width * ratio);
    const pixelHeight = Math.round(height * ratio);
    if (this.canvas.width !== pixelWidth) this.canvas.width = pixelWidth;
    if (this.canvas.height !== pixelHeight) this.canvas.height = pixelHeight;
    const ctx = this.context;
    ctx.setTransform(ratio, 0, 0, ratio, 0, 0);
    ctx.clearRect(0, 0, width, height);

    const target = this.target;
    const nearby = target && target.x >= left && target.x <= left + width &&
      target.y >= top && target.y <= top + height;
    const canReact = this.canReact();
    const goal = canReact && nearby ? 1 : 0;
    this.strength = canReact ? (this.strength || 0) * .78 + goal * .22 : 0;
    if (nearby) {
      this.point ??= {...target};
      this.point.x += (target.x - this.point.x) * .28;
      this.point.y += (target.y - this.point.y) * .28;
    }
    const px = (this.point?.x ?? -1000) - left;
    const py = (this.point?.y ?? -1000) - top;
    const grid = this.getAttribute("pattern") === "grid";
    const step = grid ? 21 : 18;
    const colors = {
      blue: ["#6d9cff", "#55d4c2"],
      teal: ["#58cba7", "#e7b66b"],
      violet: ["#b491ff", "#61b8e4"],
      gold: ["#e6b66e", "#8fd9ac"],
      atlas: ["#77af86", "#d4aa60"]
    };
    const [main, second] = colors[this.getAttribute("palette")] || colors.atlas;
    const light = document.documentElement.dataset.theme === "light";
    for (let x = step / 2; x < width; x += step) {
      for (let y = step / 2; y < height; y += step) {
        const ridge = height * (.38 + .17 * Math.sin(x / width * 6.5 + y / height));
        const wave = grid ? .5 : Math.exp(-Math.abs(y - ridge) / (height * .22));
        const dx = x - px;
        const dy = y - py;
        const distance = Math.hypot(dx, dy);
        const influence = Math.max(0, 1 - distance / 145) ** 2 * this.strength;
        const size = 1.15 + wave * 1.65 + influence * 2.8;
        ctx.globalAlpha = Math.min(.95, (light ? .12 : .08) + wave * .43 + influence * .8);
        ctx.fillStyle = (x + y) % (step * 5) === 0 ? second : main;
        ctx.fillRect(x + dx * influence * .42, y + dy * influence * .42, size, size);
      }
    }
    ctx.globalAlpha = 1;
    const traveling = nearby && this.point &&
      Math.hypot(target.x - this.point.x, target.y - this.point.y) > .3;
    if (canReact && (Math.abs(goal - this.strength) > .012 || (goal && traveling))) {
      this.schedule();
    }
  }
}

customElements.define("atlas-pixels", AtlasPixels);
