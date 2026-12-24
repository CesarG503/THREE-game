export interface PlateInput { id: string; name: string; title: string; mode: "near" | "always"; x: number; y: number; distance: number; visible: boolean; muted: boolean }
export interface PlateViewport { left: number; top: number; width: number; height: number }
export interface PlateLayout { plate: PlateInput; left: number; top: number; width: number; height: number; scale: number; opacity: number }

/** Measurements are unscaled; the returned rectangles use viewport coordinates. */
export function layoutPlates(plates: PlateInput[], viewport: PlateViewport, sizes: ReadonlyMap<string, { width: number; height: number }> = new Map()): PlateLayout[] {
 const right = viewport.left + viewport.width, bottom = viewport.top + viewport.height;
 const result: PlateLayout[] = [];
 const candidates = plates.filter(p => p.visible && !p.muted && Number.isFinite(p.x) && Number.isFinite(p.y) && Number.isFinite(p.distance) && p.distance >= 0 && p.distance < (p.mode === "near" ? 8 : 30) && p.x >= viewport.left && p.x <= right && p.y >= viewport.top && p.y <= bottom).sort((a, b) => a.distance - b.distance).slice(0, 12);
 for (const plate of candidates) {
  const scale = 1 - .25 * Math.min(1, Math.max(0, (plate.distance - 6) / 14));
  const limit = plate.mode === "near" ? 8 : 30;
  const opacity = Math.min(1, (limit - plate.distance) / (limit * .2));
  const size = sizes.get(plate.id) ?? { width: 180, height: plate.title ? 38 : 22 };
  const width = size.width * scale, height = size.height * scale;
  if (width > viewport.width || height > viewport.height) continue;
  const left = Math.max(viewport.left, Math.min(plate.x - width / 2, right - width));
  let top = plate.y - height;
  for (;;) {
   const overlaps = result.filter(r => left < r.left + r.width && left + width > r.left && top < r.top + r.height && top + height > r.top);
   if (!overlaps.length) break;
   top = Math.min(...overlaps.map(r => r.top)) - height;
  }
  if (top < viewport.top || top + height > bottom) continue;
  result.push({ plate, left, top, width, height, scale, opacity });
 }
 return result;
}

type Slot = { node: HTMLDivElement; name: HTMLDivElement; title: HTMLDivElement; id: string; width: number; height: number };
export class ActorNameplates {
 private slots: Slot[] = [];
 private disposed = false;
 constructor(private readonly host: HTMLElement = document.body) {}
 update(plates: PlateInput[], viewport: PlateViewport): void {
  if (this.disposed) return;
  const candidates = plates.filter(p => p.visible && !p.muted && Number.isFinite(p.distance) && p.distance >= 0 && p.distance < (p.mode === 'near' ? 8 : 30) && Number.isFinite(p.x) && Number.isFinite(p.y) && p.x >= viewport.left && p.x <= viewport.left + viewport.width && p.y >= viewport.top && p.y <= viewport.top + viewport.height).sort((a, b) => a.distance - b.distance).slice(0, 12);
  const sizes = new Map<string, { width: number; height: number }>();
  candidates.forEach((plate, i) => {
   let slot = this.slots[i];
   if (!slot) {
    const node = document.createElement('div'), name = document.createElement('div'), title = document.createElement('div');
    node.style.cssText = 'position:fixed;left:0;top:0;z-index:8800;pointer-events:none;text-align:center;color:#fff;text-shadow:0 1px 3px #000,0 0 5px #000;font:14px sans-serif;white-space:nowrap;transform-origin:top left;visibility:hidden';
    name.style.fontWeight = '700'; title.style.fontSize = '12px'; node.append(name, title); this.host.appendChild(node);
    slot = { node, name, title, id: '', width: 0, height: 0 }; this.slots.push(slot);
   }
   if (slot.id !== plate.id || slot.name.textContent !== plate.name || slot.title.textContent !== plate.title) {
    slot.id = plate.id; slot.name.textContent = plate.name; slot.title.textContent = plate.title;
    slot.title.style.display = plate.title ? '' : 'none';
    slot.width = slot.node.offsetWidth; slot.height = slot.node.offsetHeight;
   }
   sizes.set(plate.id, { width: slot.width, height: slot.height });
  });
  const layout = new Map(layoutPlates(candidates, viewport, sizes).map(item => [item.plate.id, item]));
  this.slots.forEach((slot, i) => {
   const item = i < candidates.length ? layout.get(candidates[i]!.id) : undefined;
   const visibility = item ? 'visible' : 'hidden';
   if (slot.node.style.visibility !== visibility) slot.node.style.visibility = visibility;
   if (!item) return;
   const transform = `translate(${item.left}px, ${item.top}px) scale(${item.scale})`, opacity = String(item.opacity);
   if (slot.node.style.transform !== transform) slot.node.style.transform = transform;
   if (slot.node.style.opacity !== opacity) slot.node.style.opacity = opacity;
  });
 }
 clear(): void { for (const slot of this.slots) if (slot.node.style.visibility !== 'hidden') slot.node.style.visibility = 'hidden'; }
 dispose(): void { if (this.disposed) return; for (const slot of this.slots) slot.node.remove(); this.slots = []; this.disposed = true; }
}
