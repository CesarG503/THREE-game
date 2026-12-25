type Layer = { color: string; value: number; target: number };
const { sin, cos, PI, min, max } = Math;
const motion = () => window.matchMedia("(prefers-reduced-motion: reduce)").matches;

// Both sides share a clock and a moving boundary. While the territory changes
// they interpolate by the same factor, so their sum never overshoots 100%.
export class FluidMeter {
  private ctx: CanvasRenderingContext2D;
  private layers: Layer[] = [];
  private last = 0;
  private frame = 0;
  private width = 0;
  private height = 0;
  private scale = 1;
  private quiet = false;
  private energy = 0;
  private resize: ResizeObserver;

  constructor(private canvas: HTMLCanvasElement) {
    this.ctx = canvas.getContext("2d")!;
    this.resize = new ResizeObserver(() => {
      this.width = 0;
      this.start();
    });
    this.resize.observe(canvas);
  }
  set(side: number, color: string, value: number) {
    const layer = (this.layers[side] ??= { color, value, target: value });
    this.energy = min(1, this.energy + Math.abs(layer.target - value) * 7);
    layer.target = value;
    layer.color = color;
    this.quiet = motion();
    this.start();
  }
  private start() {
    if (!this.frame) this.frame = requestAnimationFrame(this.draw);
  }
  dispose() {
    cancelAnimationFrame(this.frame);
    this.frame = 0;
    this.resize.disconnect();
  }
  private draw = (now: number) => {
    this.frame = 0;
    const canvas = this.canvas;
    if (!canvas.isConnected) {
      this.dispose();
      return;
    }
    if (canvas.closest('[data-hud-id="paintScore"]')?.getAttribute("aria-hidden") === "true") return;
    if (!this.width) {
      const w = canvas.clientWidth,
        h = canvas.clientHeight;
      if (!w || !h) return;
      this.width = w;
      this.height = h;
      this.scale = min(2, window.devicePixelRatio || 1, 1600 / w);
      canvas.width = Math.round(w * this.scale);
      canvas.height = Math.round(h * this.scale);
      this.ctx.setTransform(canvas.width / w, 0, 0, canvas.height / h, 0, 0);
    }
    const dt = min(0.1, (now - this.last) / 1000);
    if (!this.quiet && dt < 0.031) {
      this.start();
      return;
    }
    this.last = now;
    const t = this.quiet ? 0 : now * 0.001;
    const w = this.width,
      h = this.height;
    this.ctx.clearRect(0, 0, w, h);
    let visible = false;
    for (const layer of this.layers) {
      const delta = layer.target - layer.value;
      layer.value =
        this.quiet || Math.abs(delta) * w < 0.1 ? layer.target : layer.value + delta * (1 - Math.exp(-dt * 10));
      visible ||= layer.value > 0;
    }
    if (!visible) return;
    this.energy = this.quiet ? 0 : this.energy * Math.exp(-dt * 3);
    const x = w * this.layers[0].value;
    const right = w * (this.layers[1]?.value ?? 0);
    const gap = max(0, w - x - right);
    if (x > 0) this.liquid(this.layers[0].color, x, 1, gap, t);
    if (right > 0) this.liquid(this.layers[1].color, right, -1, gap, t);
    if (!this.quiet) this.start();
  };

  private liquid(ink: string, end: number, direction: number, gap: number, t: number) {
    const ctx = this.ctx,
      w = this.width,
      h = this.height;
    ctx.save();
    if (direction < 0) {
      ctx.translate(w, 0);
      ctx.scale(-1, 1);
    }
    const phase = t * 1.55 + (direction < 0 ? 3.5 : 0);
    const amplitude = min(h * (0.056 + 0.041 * this.energy), end * 0.2);
    const front = min(h * (0.115 + 0.12 * this.energy), end * 0.6, (w - end) * 0.65);
    const rise = (x: number) => {
      const swell = sin((x / h) * 4.1 - phase) + 0.38 * sin((x / h) * 6.7 + phase * 0.77);
      // The two fronts meet at the same level as the last gap closes.
      return h * 0.14 + amplitude * swell * min(1, (end - x + gap) / (0.31 * h));
    };
    // The boundary has zero mean and fixed ends, so it cannot push the
    // apparent percentage to either side when the wave changes phase.
    const boundary = (f: number) =>
      end +
      direction *
        front *
        (0.68 * sin(4 * PI * f) * cos(t * 2.2) +
          0.52 * (sin(3 * PI * f) - sin(PI * f) / 3) * sin(t * 2.2) +
          0.18 * sin(6 * PI * f));
    const top = new Path2D(),
      bottom = new Path2D(),
      edge = new Path2D();
    const body = new Path2D();
    const n = max(6, Math.ceil(end / 4));
    top.moveTo(0, rise(0));
    body.moveTo(0, rise(0));
    for (let i = 1; i <= n; i++) {
      const x = (end * i) / n,
        y = rise(x);
      top.lineTo(x, y);
      body.lineTo(x, y);
    }
    const y0 = rise(end);
    edge.moveTo(end, y0);
    for (let i = 1; i <= 32; i++) {
      const u = i / 32,
        y = y0 + (h * 0.965 - y0) * u;
      const x = boundary(u);
      edge.lineTo(x, y);
      body.lineTo(x, y);
    }
    bottom.moveTo(end, h * 0.965);
    for (let i = n - 1; i >= 0; i--) {
      const x = (end * i) / n,
        y = h * 0.965 + amplitude * 0.32 * sin(((end - x) / h) * 4.7) * cos(phase + x / h);
      bottom.lineTo(x, y);
      body.lineTo(x, y);
    }
    body.closePath();

    // Refraction through the back of the tube, then the opaque moving surface.
    ctx.save();
    ctx.translate(0, -h * 0.064);
    ctx.globalAlpha = 0.46;
    ctx.fillStyle = ink;
    ctx.fill(body);
    ctx.restore();
    ctx.fillStyle = ink;
    ctx.fill(body);
    ctx.save();
    ctx.clip(body);
    const shade = ctx.createLinearGradient(0, 0, 0, h);
    shade.addColorStop(0, "#091634a6");
    shade.addColorStop(0.25, "#111d3c55");
    shade.addColorStop(0.56, "#14225116");
    shade.addColorStop(0.78, "#06133436");
    shade.addColorStop(0.94, "#050d284f");
    shade.addColorStop(1, "#ffffff48");
    ctx.fillStyle = shade;
    ctx.fillRect(0, 0, w, h);
    ctx.lineJoin = "round";
    ctx.lineCap = "round";
    const stroke = (path: Path2D, color: string | CanvasGradient, size: number, dy = 0) => {
      ctx.save();
      ctx.translate(0, dy * h);
      ctx.strokeStyle = color;
      ctx.lineWidth = max(0.65, h * size);
      ctx.stroke(path);
      ctx.restore();
    };
    const reflection = ctx.createLinearGradient(0, 0, end, 0);
    for (let i = 0; i <= 12; i++)
      reflection.addColorStop(i / 12, `rgba(255,255,255,${0.35 + 0.32 * cos(i * 1.8 - phase)})`);
    stroke(top, "#ffffff2f", 0.19);
    stroke(top, reflection, 0.075, 0.039);
    stroke(top, "#ffffffda", 0.025);
    stroke(top, reflection, 0.032, 0.108);
    stroke(bottom, "#ffffff26", 0.18);
    stroke(bottom, reflection, 0.066, -0.041);
    stroke(bottom, "#ffffff9c", 0.035);
    stroke(edge, "#08143446", 0.115);
    stroke(edge, "#ffffff85", 0.046);
    const bubbles = min(14, Math.ceil((end / h) * 1.6));
    for (let i = 0; i < bubbles; i++) {
      const life = (i * 0.618 + t * (0.085 + (i % 4) * 0.023)) % 1;
      const bx = h * (i * 0.625 + 0.23 + 0.06 * sin(phase + 4 * i));
      const by = h * (0.99 - 0.78 * life);
      const r = h * (0.032 + 0.056 * (1 + sin(i * 41.5)) * 0.5);
      ctx.globalAlpha = 0.88 * sin(life * PI);
      ctx.beginPath();
      ctx.arc(bx, by, r, 0, 2 * PI);
      ctx.fillStyle = "#14274b39";
      ctx.fill();
      ctx.lineWidth = max(0.65, h * 0.014);
      ctx.strokeStyle = "#ffffff99";
      ctx.stroke();
      ctx.beginPath();
      ctx.arc(bx, by, r * 0.76, 0.15 * PI, 0.78 * PI);
      ctx.strokeStyle = "#ffffffb3";
      ctx.stroke();
      ctx.beginPath();
      ctx.arc(bx - r * 0.28, by - r * 0.33, r * 0.29, 0, 2 * PI);
      ctx.fillStyle = "white";
      ctx.fill();
    }
    ctx.restore();
    // Small beads can detach from the front while it is advancing.
    if (gap > h * 0.12 && end > h * 0.3) {
      for (let i = 0; i < 3; i++) {
        const u = (t * 0.54 + i * 0.333) % 1;
        const bx = end + min(0.43 * gap, h * 0.36) * (0.37 + u * 0.62);
        const by = h * (0.81 - u * 0.59 + 0.085 * sin(phase + i * 3));
        const r = h * (0.034 + this.energy * 0.038) * sin(PI * u);
        ctx.beginPath();
        ctx.arc(bx, by, r, 0, 2 * PI);
        ctx.fillStyle = ink;
        ctx.fill();
        ctx.beginPath();
        ctx.arc(bx - r * 0.28, by - r * 0.33, r * 0.34, 0, 2 * PI);
        ctx.fillStyle = "#ffffffcd";
        ctx.fill();
      }
    }
    ctx.restore();
  }
}
