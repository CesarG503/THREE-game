import type { PrefabThumbnails } from "../prefabs/PrefabThumbnails";
import type { PlatformPrefabDto } from "../prefabs/PrefabTypes";
import { payloadBounds } from "../prefabs/placePayload";
import { openRowMenu, type RowMenuItem } from "./RowMenu";

export const normalize = (s: string) => (s || "").normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase().trim();
export function categoryOf(value: string): string {
 const v = normalize(value);
 const groups: Record<string, string[]> = { Edificios: ["edificios", "building", "buildings", "ciudades"], Arquitectura: ["arquitectura", "architecture", "defensas"], Mobiliario: ["muebles", "mobiliario", "furniture", "decoracion", "procedural"], Vegetación: ["naturaleza", "vegetacion", "nature"], Iluminación: ["iluminacion", "lighting", "luces"], Interactivos: ["interactivos", "interactive", "vehiculos"], Personajes: ["personajes", "characters"] };
 return Object.keys(groups).find(k => groups[k].includes(v)) || "Otros";
}
export function readRecents(storage?: Storage): string[] {
 try { const v = JSON.parse(storage?.getItem("viper-prefab-recents") || "[]"); return Array.isArray(v) ? v.filter(x => typeof x === "string").slice(0, 8) : []; } catch { return []; }
}
function storage(): Storage | undefined { try { return localStorage; } catch { return undefined; } }
type Callbacks = { place: (p: PlatformPrefabDto) => void; export: (p: PlatformPrefabDto) => void; delete: (p: PlatformPrefabDto) => void; saveVersion: (p: PlatformPrefabDto) => void; reroll: (p: PlatformPrefabDto) => void; refresh: () => void; sync: (p: PlatformPrefabDto) => void; load: (p: PlatformPrefabDto) => Promise<PlatformPrefabDto>; canReroll: (p: PlatformPrefabDto) => boolean; isBuiltIn: (p: PlatformPrefabDto) => boolean; isSceneDrop: (x: number, y: number) => boolean };
export class PrefabLibrary {
 private list: PlatformPrefabDto[] = []; private key = ""; private selected = "Todos"; private query = ""; private recents = readRecents(storage()); private bounds = new Map<string, string>();
 private chips = document.createElement("div"); private grid = document.createElement("div"); private input = document.createElement("input");
 constructor(private container: HTMLElement, private cb: Callbacks, private thumbnails?: PrefabThumbnails, private seed: (p: PlatformPrefabDto) => number = () => 0) {
  const bar = document.createElement("div"); bar.style.cssText = "padding:8px;display:flex;gap:6px";
  this.input.placeholder = "Buscar prefabs"; this.input.style.cssText = "min-width:0;flex:1"; this.input.oninput = () => { this.query = this.input.value; this.render(true); };
  const refresh = document.createElement("button"); refresh.textContent = "Actualizar"; refresh.onclick = () => cb.refresh(); bar.appendChild(this.input); bar.appendChild(refresh);
  this.chips.style.cssText = "display:flex;flex-wrap:wrap;gap:4px;padding:0 8px 8px";
  this.grid.style.cssText = "overflow:auto;min-height:0;flex:1;display:grid;grid-template-columns:repeat(auto-fit,minmax(125px,1fr));align-content:start;gap:8px;padding:8px";
  for (const part of [bar, this.chips, this.grid]) container.appendChild(part);
 }
 setPrefabs(list: PlatformPrefabDto[]) { const key = JSON.stringify(list); if (key === this.key) return; this.key = key; this.list = list; this.bounds.clear(); this.render(true); }
 recordPlacement(id: string) { this.recents = [id, ...this.recents.filter(item => item !== id)].slice(0, 8); try { storage()?.setItem("viper-prefab-recents", JSON.stringify(this.recents)); } catch {} this.render(true); }
 private place(p: PlatformPrefabDto) { this.cb.place(p); }
 private render(force = false) {
  if (!force) return;
  this.thumbnails?.reset(); this.chips.replaceChildren(); this.grid.replaceChildren();
  const categories = ["Todos", "Edificios", "Arquitectura", "Mobiliario", "Vegetación", "Iluminación", "Interactivos", "Personajes", "Míos", "Recientes", ...(this.list.some(p => categoryOf(p.category) === "Otros") ? ["Otros"] : [])];
  const matches = (p: PlatformPrefabDto, c: string) => c === "Todos" || (c === "Míos" ? !this.cb.isBuiltIn(p) : c === "Recientes" ? this.recents.includes(p.id) : categoryOf(p.category) === c);
  for (const c of categories) { if (c !== "Todos" && c !== this.selected && !this.list.some(p => matches(p, c))) continue; const b = document.createElement("button"); b.textContent = `${c} (${this.list.filter(p => matches(p,c)).length})`; b.setAttribute("aria-pressed", String(c === this.selected)); b.style.cssText = `border:1px solid #555;border-radius:12px;padding:3px 6px;color:white;background:${c === this.selected ? "#356b7b" : "#292f35"};font-size:11px;cursor:pointer`; b.onclick = () => { this.selected = c; this.render(true); this.chips.querySelector<HTMLElement>('[aria-pressed="true"]')?.focus(); }; this.chips.appendChild(b); }
  const q = normalize(this.query); let filtered = this.list.filter(p => matches(p, this.selected) && [p.name, p.description || "", p.category || "", ...(p.tags || [])].some(s => normalize(s).includes(q)));
  if (this.selected === "Recientes") filtered = filtered.sort((a,b) => this.recents.indexOf(a.id) - this.recents.indexOf(b.id));
  if (!filtered.length) { const empty = document.createElement("div"); empty.textContent = q ? `Sin resultados para «${this.query}».` : `No hay prefabs en ${this.selected}.`; const clear = document.createElement("button"); clear.textContent = "Limpiar"; clear.onclick = () => { this.query = this.input.value = ""; this.selected = "Todos"; this.render(true); }; empty.appendChild(clear); this.grid.appendChild(empty); return; }
  for (const p of filtered) this.card(p);
 }
 private card(p: PlatformPrefabDto) {
  const card = document.createElement("div"); card.style.cssText = "min-width:0;border:1px solid #4b5563;border-radius:7px;padding:8px;display:flex;flex-direction:column;gap:6px;color:white"; card.draggable = true;
  card.ondblclick = e => { if (!(e.target as HTMLElement).closest("button")) this.place(p); };
  card.ondragstart = e => { e.dataTransfer?.setData("text/plain", p.id); if (e.dataTransfer) e.dataTransfer.effectAllowed = "copy"; };
  card.ondragend = e => { if (this.cb.isSceneDrop(e.clientX, e.clientY)) this.place(p); };
  const thumb = document.createElement("div"); thumb.dataset.prefabThumb = p.id; thumb.style.cssText = "aspect-ratio:3/2;border:1px solid #697580;border-radius:4px;background:#252d34;display:grid;place-items:center;color:#89949c"; thumb.style.backgroundImage = "linear-gradient(160deg, #33414d, #252d34)";
  const title = document.createElement("strong"); title.textContent = p.name; title.style.cssText = "overflow-wrap:anywhere;font-size:13px";
  const desc = document.createElement("div"); desc.textContent = p.description || ""; desc.style.cssText = "font-size:11px;color:#cbd5e1;display:-webkit-box;-webkit-line-clamp:2;-webkit-box-orient:vertical;overflow:hidden;flex-shrink:0";
  const meta = document.createElement("div"); meta.style.cssText = "font-size:11px;color:#b9c5ce";
  // A city brings its own picture and size: reading its pieces only to show its card would stop the editor for a second.
  const data = p.preview ? undefined : p.data || p.currentVersion?.data; const count = data?.objects?.length ?? p.objectCount ?? 0;
  const updateMeta = (full: PlatformPrefabDto) => { const objects = p.preview ? undefined : (full.data || full.currentVersion?.data)?.objects; let size = p.preview?.size ?? this.bounds.get(`${p.id}:${p.version}`); if (!size && objects?.length) { const b = payloadBounds(objects); size = `${Math.round((b.max.x-b.min.x)*10)/10} × ${Math.round((b.max.z-b.min.z)*10)/10} m`; this.bounds.set(`${p.id}:${p.version}`, size); } const n = objects?.length ?? count; meta.textContent = `${size ? size + " · " : ""}${n} piezas${n >= 800 ? " · Pesado" : ""}${p.storageStatus && p.storageStatus !== "server" && !this.cb.isBuiltIn(p) ? " · Solo en este equipo" : ""}`; };
  updateMeta(p); if (p.preview) { thumb.style.background = `center / cover url("${p.preview.image}")`; } else this.thumbnails?.observe(thumb, JSON.stringify([p.id, p.version, this.seed(p)]), data?.objects); if (!p.preview && !data?.objects && this.cb.isBuiltIn(p)) void this.cb.load(p).then(full => { updateMeta(full); this.thumbnails?.update(thumb, (full.data || full.currentVersion?.data)?.objects); }).catch(() => {});
  const actions = document.createElement("div"); actions.style.cssText = "display:flex;gap:5px;margin-top:auto"; const place = document.createElement("button"); place.textContent = "Colocar"; place.style.cssText = "flex:1;cursor:pointer"; place.onclick = () => this.place(p);
  const more = document.createElement("button"); more.textContent = "⋯"; more.setAttribute("aria-label", `Más opciones para ${p.name}`); more.onclick = () => { const items: RowMenuItem[] = [{ label: "Exportar JSON", run: () => this.cb.export(p) }]; if (this.cb.canReroll(p)) items.push({ label: "Otra variación", run: () => this.cb.reroll(p) }); if (!this.cb.isBuiltIn(p)) { items.push({ label: "Guardar versión", run: () => this.cb.saveVersion(p) }); if (p.storageStatus && p.storageStatus !== "server") items.push({ label: "Sincronizar", run: () => this.cb.sync(p) }); items.push({ label: "Eliminar", danger: true, run: () => this.cb.delete(p) }); } const r = more.getBoundingClientRect(); openRowMenu({ x:r.left, y:r.bottom, items, returnFocus:more }); };
  actions.append(place, more); card.append(thumb, title, desc, meta, actions); this.grid.appendChild(card);
 }
}
