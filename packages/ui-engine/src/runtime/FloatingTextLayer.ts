import type { WorldProjector } from "../types/index";

const STYLE_ID = "vp-floating-text-style";

interface FloatingEntry<TWorldPos> {
  el: HTMLDivElement;
  pos: TWorldPos;
  life: number;
  maxLife: number;
  riseSpeed: number;
}

export interface FloatingTextLayerOptions<TWorldPos = { x: number; y: number; z: number }> {
  projector: WorldProjector<TWorldPos>;
  parent?: HTMLElement;
  zIndex?: number;
  riseSpeed?: number;
}

/**
 * Engine-agnostic floating text overlay projected from world coordinates to 2D.
 * Accepts any `WorldProjector` so it never imports Three.js or a scene manager.
 */
export class FloatingTextLayer<TWorldPos extends { x: number; y: number; z: number }> {
  readonly container: HTMLDivElement;
  private readonly projector: WorldProjector<TWorldPos>;
  private readonly defaultRiseSpeed: number;
  private readonly entries: FloatingEntry<TWorldPos>[] = [];
  private isDestroyed = false;

  constructor(options: FloatingTextLayerOptions<TWorldPos>) {
    this.projector = options.projector;
    this.defaultRiseSpeed = options.riseSpeed ?? 1.5;

    this.container = document.createElement("div");
    this.container.dataset.hudRole = "floating-text";
    this.container.dataset.hudSuppressible = "true";
    this.container.style.cssText = `
      position: fixed;
      inset: 0;
      pointer-events: none;
      overflow: hidden;
      z-index: ${options.zIndex ?? 50};
    `;
    (options.parent ?? document.body).appendChild(this.container);
    this.ensureStyles();
  }

  private ensureStyles(): void {
    if (typeof document === "undefined" || !document.head) return;
    if (document.getElementById(STYLE_ID)) return;
    const style = document.createElement("style");
    style.id = STYLE_ID;
    style.textContent = `
      @keyframes vpDamageFloat {
        0% { transform: translate(-50%, -50%) scale(0.5); opacity: 0; }
        20% { transform: translate(-50%, -100%) scale(1.5); opacity: 1; }
        100% { transform: translate(-50%, -200%) scale(1); opacity: 0; }
      }
      .vp-floating-text {
        position: absolute;
        font-family: var(--vp-font-display, system-ui, sans-serif);
        font-weight: 900;
        font-size: 32px;
        text-align: center;
        user-select: none;
        text-shadow:
          -2px -2px 0 #000,
           2px -2px 0 #000,
          -2px  2px 0 #000,
           2px  2px 0 #000,
           0px  4px 8px rgba(0, 0, 0, 0.5);
        animation: vpDamageFloat 1s forwards var(--vp-ease, cubic-bezier(0.2, 0.8, 0.2, 1));
      }
    `;
    document.head.appendChild(style);
  }

  spawn(
    text: string | number,
    worldPos: TWorldPos,
    color = "var(--vp-danger, #ff415d)",
    duration = 1.0,
    riseSpeed?: number,
  ): void {
    if (this.isDestroyed) return;
    const el = document.createElement("div");
    el.className = "vp-floating-text";
    el.textContent = String(text);
    el.style.color = color;
    el.style.animationDuration = `${duration}s`;
    this.container.appendChild(el);

    this.entries.push({
      el,
      pos: { ...worldPos },
      life: duration,
      maxLife: duration,
      riseSpeed: riseSpeed ?? this.defaultRiseSpeed,
    });
  }

  update(dt: number): void {
    if (this.isDestroyed) return;
    for (let i = this.entries.length - 1; i >= 0; i--) {
      const entry = this.entries[i];
      if (!entry) continue;
      entry.life -= dt;
      if (entry.life <= 0) {
        entry.el.remove();
        this.entries.splice(i, 1);
        continue;
      }

      entry.pos.y += dt * entry.riseSpeed;
      const point = this.projector(entry.pos);
      if (point.visible) {
        entry.el.style.left = `${point.x}px`;
        entry.el.style.top = `${point.y}px`;
        entry.el.style.display = "block";
      } else {
        entry.el.style.display = "none";
      }
    }
  }

  clear(): void {
    for (const entry of this.entries) entry.el.remove();
    this.entries.length = 0;
  }

  destroy(): void {
    if (this.isDestroyed) return;
    this.isDestroyed = true;
    this.clear();
    this.container.remove();
  }
}
