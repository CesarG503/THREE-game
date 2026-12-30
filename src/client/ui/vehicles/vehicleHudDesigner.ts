import { normalizeVehicleHud, type VehicleHud, type VehicleHudLayout, type VehicleHudPiece } from '../../../../server/shared/vehicleHud';
import type { VehicleDefinition } from '../../../../server/shared/vehicleContract';
import { hudFits, hudLacks, hudSample } from '../../vehicles/vehicleHudSelection';
import { button, el, field, segmented, select, slider, textField } from '../actors/actorUi';
import { HUDLayoutSystem } from '../modules/HUDLayoutSystem';
import { dropPiece, HUD_DATA_NAMES, HUD_PRESET_NAMES, HUD_PRESET_PIECES, pieceName, VehicleHudView, type HudMetrics } from '../modules/VehicleHudView';

export type HudTab = 'outside' | 'interior' | 'passenger';
type Tab = 'outside' | 'interior' | 'passenger';
const percent = (v: number) => `${Math.round(v * 100)} %`;
const KINDS = [{ id: 'dial', label: 'Dial' }, { id: 'barra', label: 'Barra' }, { id: 'numero', label: 'Número' }, { id: 'texto', label: 'Texto' }] as const;
const SHAPES: Record<VehicleHudPiece['type'], [number, number]> = { dial: [180, 180], barra: [180, 40], numero: [150, 76], texto: [180, 48], imagen: [120, 120] };

let openKeys: ((e: KeyboardEvent) => boolean) | null = null;
/** While the designer is open the keys are its own: they never reach the vehicle behind. True when it is open. */
export function hudDesignerKey(e: KeyboardEvent): { used: boolean } | null { return openKeys ? { used: openKeys(e) } : null; }

/** A small drawing of a style: where its pieces go and what they look like. */
export function hudPresetArt(preset: VehicleHudLayout['preset']) {
	const art = document.createElementNS('http://www.w3.org/2000/svg', 'svg'); art.setAttribute('viewBox', '0 0 160 90'); art.setAttribute('aria-hidden', 'true');
	const add = (name: string, attrs: Record<string, string | number>) => { const n = document.createElementNS('http://www.w3.org/2000/svg', name); for (const [k, v] of Object.entries(attrs)) n.setAttribute(k, String(v)); art.append(n); return n; };
	add('rect', { width: 160, height: 90, rx: 6, fill: '#22303f' });
	if (preset === 'clasico') { add('rect', { x: 84, y: 66, width: 68, height: 16, rx: 4, fill: '#0b111a' }); add('rect', { x: 90, y: 71, width: 18, height: 6, rx: 2, fill: '#fff' }); add('rect', { x: 116, y: 72, width: 30, height: 4, rx: 2, fill: '#43d9d0' }); }
	for (const p of HUD_PRESET_PIECES[preset]) {
		const w = p.width / 6.4, h = p.height / 5.2, x = p.anchor.endsWith('right') ? 152 - p.x * 1.6 - w : 8 + p.x * 1.6, y = p.anchor.startsWith('top') ? 8 : 82 - p.y * 0.9 - h;
		if (p.type === 'dial') { const r = w / 2 - 2; add('circle', { cx: x + w / 2, cy: 82 - w / 2, r, fill: '#0b111a', stroke: p.color, 'stroke-width': 3, 'stroke-dasharray': `${r * 3.6} 99`, transform: `rotate(135 ${x + w / 2} ${82 - w / 2})` }); }
		else { add('rect', { x, y, width: w, height: h, rx: 2, fill: '#0b111a' }); add('rect', { x: x + 3, y: y + h / 2 - (p.type === 'barra' ? 1 : 2.5), width: w * (p.type === 'barra' ? 0.7 : 0.5), height: p.type === 'barra' ? 2 : 5, rx: 1, fill: p.color }); }
	}
	return art;
}

/** Design the instruments over the vehicle itself. Nothing reaches the draft until «Guardar», and then as one step. */
export function openVehicleHudDesigner(initial: VehicleHud, onSave: (hud: VehicleHud) => void, vehicle: { definition: VehicleDefinition; logic: Record<string, any> }, onView?: (tab: HudTab | null, share: number) => void) {
	const { definition, logic } = vehicle, creature = definition.controller === 'creature', lacks = (data: VehicleHudPiece['data']) => hudLacks(definition, logic, data);
	const draft: VehicleHud = structuredClone(initial), host = document.getElementById('viper-vehicle-studio') ?? document.body, before = document.activeElement as HTMLElement | null;
	const left = el('div', { class: 'vv-side vv-left' }), right = el('div', { class: 'vv-side vv-right' }), canvas = el('div', { class: 'vhd-canvas' }), area = el('div', { class: 'vhd-area' }, canvas);
	/** The canvas is a screen of 1280 × 720 seen smaller. */
	const metrics = (): HudMetrics => { const width = canvas.clientWidth || 1280, k = width / 1280; return { width, height: canvas.clientHeight || 720, edge: 22 * k, scale: k, top: 55 * k, bottom: 100 * k }; };
	let tab: Tab = 'outside', selected = -1, view: VehicleHudView | undefined, past: string[] = [], last = JSON.stringify(draft);
	const values = hudSample(definition, logic), top = values.maxSpeed!, strong = values.maxDurability!;
	const system = new HUDLayoutSystem(canvas);
	const layout = (): VehicleHudLayout => tab === 'outside' ? draft : draft[tab] ?? { preset: tab === 'passenger' ? 'ninguno' : draft.preset, pieces: tab === 'passenger' ? [] : draft.pieces };
	/** The first change to a style turns it into pieces of one's own. */
	const own = () => { if (tab !== 'outside') draft[tab] ??= structuredClone(layout()); const l = layout(); if (!l.pieces.length) l.pieces = structuredClone(HUD_PRESET_PIECES[l.preset]); if (l.preset === 'ninguno' || l.preset === 'clasico') l.preset = 'compacto'; return l; };
	const kept = () => { const now = JSON.stringify(draft); if (now !== last) { past.push(last); if (past.length > 60) past.shift(); last = now; } };
	const undo = () => { const back = past.pop(); if (!back) return; for (const key of Object.keys(draft)) delete (draft as any)[key]; Object.assign(draft, JSON.parse(back)); last = back; selected = -1; render(); };
	const change = (edit: (p: VehicleHudPiece) => void, still = false) => { const l = own(), p = l.pieces[selected]; if (!p) return; edit(p); paint(); if (!still) { kept(); panels(); } };
	const remove = () => { const l = own(); if (!l.pieces[selected]) return; l.pieces.splice(selected, 1); if (!l.pieces.length) l.preset = 'ninguno'; selected = -1; kept(); render(); };
	const add = (from?: VehicleHudPiece) => { const l = own(); if (l.pieces.length >= 32) return; l.pieces.push(from ? { ...structuredClone(from), x: Math.min(90, from.x + 3), y: Math.min(80, from.y + 3) } : { type: 'numero', data: 'velocidad', x: 0, y: 0, width: 150, height: 76, anchor: 'top-left', color: '#ffffff', opacity: 1, font: 'sans', order: 0 }); selected = l.pieces.length - 1; kept(); render(); };

	const paint = () => {
		view?.destroy(); view = new VehicleHudView(layout(), metrics); canvas.append(view.element); view.update(values); (system as any).elements.clear();
		view.boxes.forEach((box, i) => {
			box.classList.add('vhd-box'); box.classList.toggle('on', i === selected); box.dataset.piece = String(i); if (box.hidden) return;
			const item = (layout().pieces.length ? layout().pieces : HUD_PRESET_PIECES[layout().preset])[i], fixed = item.type === 'imagen' || (item.type === 'texto' && !!item.text), why = fixed ? null : lacks(item.data); box.classList.toggle('vhd-lack', !!why); if (why) box.title = `Al manejar no se ve. ${why}`;
			const at = { left: box.style.left, top: box.style.top };
			system.registerElement(box, String(i), at, (pos: { left: string; top: string }) => { const m = metrics(), l = own(); moved = true; dropPiece(l.pieces[i], { left: parseFloat(pos.left) / 100 * m.width, top: parseFloat(pos.top) / 100 * m.height }, m); });
		});
	};
	let moved = false;
	system.setSelectionCallback((ids: string[]) => { const next = ids.length ? Number(ids.at(-1)) : -1; if (next === selected) return; selected = next; view?.boxes.forEach((box, i) => box.classList.toggle('on', i === selected)); panels(); });
	system.setDragEndCallback(() => { if (!moved) return; moved = false; kept(); paint(); });

	const panels = () => {
		const l = layout(), pieces = l.pieces.length ? l.pieces : HUD_PRESET_PIECES[l.preset], p = pieces[selected];
		left.replaceChildren(
			segmented<Tab>('Cuándo se ve', tab, [{ id: 'outside', label: 'Afuera' }, { id: 'interior', label: 'Cabina' }, { id: 'passenger', label: 'Pasajero' }], (id) => { tab = id; selected = -1; look(); render(); }),
			el('p', { class: 'vv-hint' }, tab === 'outside' ? 'Lo que ve quien maneja con la cámara de afuera.' : tab === 'interior' ? draft.interior ? 'Solo con una cámara montada en el vehículo.' : 'Es igual al de afuera hasta que lo cambies.' : draft.passenger ? 'Lo que ve quien viaja sin manejar.' : 'Quien viaja no ve tablero. Elegí un estilo para mostrarle uno.'),
			...(tab !== 'outside' && draft[tab] ? [button(tab === 'interior' ? 'Volver a usar el de afuera' : 'No mostrar nada', () => { delete draft[tab as 'interior' | 'passenger']; selected = -1; kept(); render(); }, { class: 'small' })] : []),
			el('h3', {}, 'Empezar de un estilo'), hudGallery(l.pieces.length ? null : l.preset, (preset) => { const next: VehicleHudLayout = { preset, pieces: [] }; if (tab === 'outside') Object.assign(draft, next); else draft[tab] = next; selected = -1; kept(); render(); }, hudFits(definition)),
			el('h3', {}, 'Piezas'), el('div', { class: 'vv-items' }, ...pieces.map((item, i) => el('div', { class: `vv-item ${i === selected ? 'on' : ''}` }, el('button', { key: `piece-${i}`, on: { click: () => { selected = i; render(); } } }, el('span', { class: 'vv-dot', attrs: { style: `background:${item.color}` } }), item.type === 'texto' && item.text ? item.text : `${pieceName(item, creature)} · ${KINDS.find((k) => k.id === item.type)?.label ?? 'Imagen'}`), item.type !== 'imagen' && !(item.type === 'texto' && item.text) && lacks(item.data) ? el('small', {}, 'no se ve') : null))),
			button('Agregar pieza', () => add(), { icon: 'plus', class: 'wide' }));
		const tests = el('div', { class: 'vv-section' }, el('h2', {}, 'Valores de prueba'), ...([['Velocidad', 'velocidad', 'speed', 0, top, (v: number) => `${Math.round(v)} km/h`], [creature ? 'Energía' : 'Combustible', 'combustible', 'fuel', 0, 100, (v: number) => `${Math.round(v)} %`], ['Turbo', 'turbo', 'turbo', 0, 1, percent], ['Estado', 'durabilidad', 'durability', 0, strong, (v: number) => `${Math.round(v / strong * 100)} %`], ['Rumbo', 'rumbo', 'heading', 0, 359, (v: number) => `${Math.round(v)}°`], ['Altura', 'altitud', 'altitude', 0, 200, (v: number) => `${Math.round(v)} m`]] as const).filter(([, data]) => !lacks(data)).map(([label, , key, min, max, format]) => slider({ label, min, max, step: max > 1 ? 1 : 0.05, value: values[key] as number, format, onInput: (v) => { values[key] = v; view?.update(values); }, onCommit: () => {} })));
		if (!p) { right.replaceChildren(el('p', { class: 'vv-hint' }, l.preset === 'clasico' && !l.pieces.length ? 'Este es el tablero de siempre. Elegí otro estilo o agregá una pieza para hacer el tuyo.' : 'Tocá una pieza para cambiarla. Arrastrala para moverla: se queda junto a la esquina más cercana en cualquier pantalla.'), tests); return; }
		const range = (label: string, value: number, min: number, max: number, step: number, format: (v: number) => string, set: (x: VehicleHudPiece, v: number) => void) => slider({ label, value, min, max, step, format, onInput: (v) => change((x) => set(x, v), true), onCommit: () => { kept(); panels(); } });
		const color = el('input', { key: 'piece-color', attrs: { type: 'color', 'aria-label': 'Color' } }); color.value = p.color; color.addEventListener('input', () => change((x) => { x.color = color.value; }, true)); color.addEventListener('change', () => { kept(); panels(); });
		right.replaceChildren(el('div', { class: 'vv-section' }, el('h2', {}, pieceName(p, creature)),
			p.type !== 'imagen' && field('Se ve como', segmented('Se ve como', p.type as typeof KINDS[number]['id'], [...KINDS], (type) => change((x) => { x.type = type; [x.width, x.height] = SHAPES[type]; if (type === 'texto' && !x.text) x.text = 'Texto'; }))),
			p.type === 'texto' ? field('Texto', textField({ label: 'Texto', key: 'piece-text', value: p.text ?? '', max: 80, onCommit: (v) => change((x) => { if (v) x.text = v; else delete x.text; }) }), 'Vacío muestra el dato.') : false,
			p.type !== 'imagen' && field('Muestra', select({ label: 'Muestra', key: 'piece-data', value: p.data, choices: Object.entries(HUD_DATA_NAMES).map(([value, label]) => ({ value, label: `${value === 'combustible' && creature ? 'Energía' : label}${lacks(value as VehicleHudPiece['data']) ? ' (no tiene)' : ''}` })), onPick: (v) => change((x) => { x.data = v as VehicleHudPiece['data']; }) }), p.type === 'texto' && p.text ? undefined : lacks(p.data) ? `Al manejar no se ve. ${lacks(p.data)}` : p.data === 'avisos' ? 'Aparece solo cuando hay algo que avisar.' : undefined),
			range('Tamaño', p.height, 30, 320, 2, (v) => `${Math.round(v)}`, (x, v) => { x.width = Math.max(16, Math.round(x.width * v / x.height)); x.height = v; }),
			p.type !== 'dial' && range('Ancho', p.width, 60, 520, 5, (v) => `${Math.round(v)}`, (x, v) => { x.width = v; }),
			field('Color', color), range('Opacidad', p.opacity, 0.2, 1, 0.05, percent, (x, v) => { x.opacity = v; }),
			field('Letra', segmented('Letra', p.font, [{ id: 'sans', label: 'Moderna' }, { id: 'serif', label: 'Clásica' }, { id: 'mono', label: 'Digital' }], (font) => change((x) => { x.font = font; }))),
			el('div', { class: 'vv-row' }, button('Al frente', () => change((x) => { x.order = Math.min(32, Math.max(...own().pieces.map((o) => o.order)) + 1); })), button('Al fondo', () => change((x) => { x.order = Math.max(-32, Math.min(...own().pieces.map((o) => o.order)) - 1); }))),
			el('div', { class: 'vv-row' }, button('Duplicar', () => add(p)), button('Quitar', remove))), tests);
	};
	const render = () => { paint(); panels(); };
	/** Behind the instruments, the same view as at the wheel. */
	const look = () => onView?.(tab, (canvas.clientHeight || 1) / Math.max(1, host.clientHeight));
	const resized = () => { const w = Math.min(area.clientWidth - 32, (area.clientHeight - 32) * 16 / 9); canvas.style.width = `${w}px`; canvas.style.height = `${w * 9 / 16}px`; look(); paint(); };
	const close = () => { openKeys = null; onView?.(null, 1); window.removeEventListener('resize', resized); system.disableEditMode(); host.classList.remove('vhd-open'); view?.destroy(); overlay.remove(); before?.focus?.(); };
	const save = () => { const hud = normalizeVehicleHud(draft)!; close(); onSave(hud); };
	const keys = (e: KeyboardEvent): boolean => {
		const typing = (e.target as HTMLElement)?.matches?.('input:not([type=range]):not([type=color]), textarea, select'), arrow = ({ ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] } as Record<string, number[]>)[e.key], slides = (e.target as HTMLElement)?.matches?.('input[type=range]');
		if (e.key === 'Escape') { e.preventDefault(); close(); }
		else if (typing) return false;
		else if ((e.ctrlKey || e.metaKey) && e.code === 'KeyZ') { e.preventDefault(); undo(); }
		else if ((e.ctrlKey || e.metaKey) && e.code === 'KeyS') { e.preventDefault(); save(); }
		else if (e.key === 'Delete' || e.key === 'Backspace') { e.preventDefault(); if (selected >= 0) remove(); }
		else if (arrow && selected >= 0 && !slides) { e.preventDefault(); const box = view!.boxes[selected], step = e.shiftKey ? 10 : 1; change((p) => dropPiece(p, { left: parseFloat(box.style.left) + arrow[0] * step, top: parseFloat(box.style.top) + arrow[1] * step }, metrics())); }
		return e.key !== 'Tab' && e.key !== 'Enter' && e.key !== ' ' && !slides;
	};
	const overlay = el('div', { class: 'vhd', attrs: { role: 'dialog', 'aria-modal': 'true', 'aria-label': 'Diseñar el tablero' } }, area, left, right,
		el('div', { class: 'vv-top' }, el('h2', {}, 'Diseñar el tablero'), el('span', { class: 'vv-space' }), button('Cancelar', close), button('Guardar tablero', save, { class: 'primary', key: 'hud-save' })));
	host.append(overlay); system.enableEditMode(false); openKeys = keys; window.addEventListener('resize', resized); host.classList.add('vhd-open'); resized(); panels(); (overlay.querySelector('[role=radio].on') as HTMLElement | null)?.focus();
}
/** Those made for this kind of vehicle go first. */
export function hudGallery(current: VehicleHudLayout['preset'] | null, pick: (preset: VehicleHudLayout['preset']) => void, fits: VehicleHudLayout['preset'][]) {
	const all = Object.keys(HUD_PRESET_NAMES) as VehicleHudLayout['preset'][], some = (label: string, list: typeof all) => el('div', { class: 'vhd-styles', attrs: { role: 'group', 'aria-label': label } }, ...list.map((preset) => { const b = el('button', { key: `hud-${preset}`, class: preset === current ? 'on' : '', attrs: { 'aria-pressed': String(preset === current) }, on: { click: () => pick(preset) } }, HUD_PRESET_NAMES[preset]); b.prepend(hudPresetArt(preset)); return b; }));
	return el('div', {}, some('Estilos de tablero', fits), el('h3', {}, 'Pensados para otros vehículos'), some('Pensados para otros vehículos', all.filter((x) => !fits.includes(x))));
}
