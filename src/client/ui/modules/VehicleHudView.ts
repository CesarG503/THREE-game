import type { VehicleHudLayout, VehicleHudPiece } from '../../../../server/shared/vehicleHud';
import { getAssetFileUrl } from '../../platform/api';
import { VehicleDash, type DashData } from '../../vehicles/VehicleDash';
import { getViewportMetrics } from './HUDResponsiveUtils';

type Preset = VehicleHudLayout['preset'];
type Data = VehicleHudPiece['data'];
export type HudMetrics = { width: number; height: number; edge: number; scale: number; /** Kept free above and below. */ top?: number; bottom?: number };
const piece = (type: VehicleHudPiece['type'], data: Data, x: number, y: number, width: number, height: number, color = '#ffffff', more: Partial<VehicleHudPiece> = {}): VehicleHudPiece => ({ type, data, x, y, width, height, anchor: 'bottom-right', color, opacity: 1, font: 'sans', order: 0, ...more });
const left = { anchor: 'bottom-left' } as const;
export const HUD_PRESET_NAMES: Record<Preset, string> = { clasico: 'Como siempre', compacto: 'Compacto', deportivo: 'Deportivo', pesado: 'Pesado', aeronave: 'Aeronave', barco: 'Barco', criatura: 'Criatura', fantastico: 'Fantástico', minimo: 'Mínimo', ninguno: 'Ninguno' };
export const HUD_PRESET_PIECES: Record<Preset, VehicleHudPiece[]> = {
	clasico: [], ninguno: [], minimo: [piece('numero', 'velocidad', 0, 0, 120, 62)],
	compacto: [piece('numero', 'velocidad', 0, 0, 150, 76), piece('barra', 'combustible', 0, 13, 150, 34, '#43d9d0'), piece('numero', 'marcha', 14, 0, 62, 76, '#ffb347'), piece('barra', 'revoluciones', 14, 13, 150, 34, '#ffb347')],
	deportivo: [piece('dial', 'velocidad', 0, 0, 210, 210, '#ff5a4d'), piece('barra', 'turbo', 0, 0, 170, 38, '#ffb347', left), piece('barra', 'combustible', 0, 7, 170, 38, '#ffffff', left), piece('dial', 'revoluciones', 20, 0, 170, 170, '#ffd166'), piece('numero', 'marcha', 24, 7, 76, 76)],
	pesado: [piece('dial', 'velocidad', 0, 0, 180, 180, '#ffb347'), piece('barra', 'durabilidad', 0, 0, 220, 44, '#ffb347', left), piece('barra', 'combustible', 0, 8, 220, 44, '#ffe0a8', left)],
	aeronave: [piece('dial', 'velocidad', 0, 0, 170, 170, '#8fd3ff', left), piece('dial', 'altitud', 0, 0, 170, 170, '#8fd3ff'), piece('numero', 'rumbo', 0, 0, 150, 70, '#ffffff', { anchor: 'top-left', x: 43 }), piece('barra', 'motor', 17, 0, 160, 38, '#8fd3ff')],
	barco: [piece('dial', 'rumbo', 0, 0, 180, 180, '#7be0d6'), piece('numero', 'velocidad', 18, 0, 150, 76), piece('barra', 'combustible', 18, 13, 150, 34, '#7be0d6')],
	criatura: [piece('barra', 'combustible', 0, 0, 240, 42, '#8ee68a', left), piece('numero', 'velocidad', 0, 0, 130, 66, '#eaffdf')],
	fantastico: [piece('dial', 'velocidad', 0, 0, 200, 200, '#c79aff', { font: 'serif' }), piece('barra', 'combustible', 19, 0, 190, 40, '#ffd36e', { font: 'serif' })],
};
/** What a piece can tell, in the words of who designs it. Only what a vehicle really measures. */
export const HUD_DATA_NAMES: Partial<Record<Data, string>> = { velocidad: 'Velocidad', combustible: 'Combustible', turbo: 'Turbo', durabilidad: 'Estado', altitud: 'Altura', rumbo: 'Rumbo', motor: 'Potencia', marcha: 'Marcha', revoluciones: 'RPM', avisos: 'Avisos' };
const PARTS = new Set<Data>(['combustible', 'turbo', 'durabilidad', 'motor']), COMPASS = ['N', 'NE', 'E', 'SE', 'S', 'SO', 'O', 'NO'];
const FONTS = { sans: 'var(--viper-font-display, system-ui, sans-serif)', serif: 'Georgia, "Times New Roman", serif', mono: 'ui-monospace, Consolas, monospace' };
/** The hotbar and the way out keep their place. */
const TOP = 55, BOTTOM = 100, ARC = 212, clamp = (v: number, a: number, b: number) => Math.max(a, Math.min(Math.max(a, b), v));

export const pieceName = (p: VehicleHudPiece, creature = false) => p.data === 'combustible' && creature ? 'Energía' : HUD_DATA_NAMES[p.data] ?? p.data;
export function placePiece(p: VehicleHudPiece, m: HudMetrics) {
	const above = m.top ?? TOP, below = m.bottom ?? BOTTOM;
	const width = Math.min(p.width * m.scale, m.width - 2 * m.edge), height = Math.min(p.height * m.scale, Math.max(1, m.height - 2 * m.edge - above - below)), x = p.x / 100 * m.width, y = p.y / 100 * m.height;
	return { width, height,
		left: clamp(p.anchor === 'center' ? (m.width - width) / 2 + x : p.anchor.endsWith('right') ? m.width - m.edge - x - width : m.edge + x, m.edge, m.width - m.edge - width),
		top: clamp(p.anchor === 'center' ? (m.height - height) / 2 + y : p.anchor.startsWith('bottom') ? m.height - m.edge - below - y - height : m.edge + above + y, m.edge + above, m.height - m.edge - below - height) };
}
/** Where a piece was dropped, told from its nearest corner: on another screen it stays by it. */
export function dropPiece(p: VehicleHudPiece, at: { left: number; top: number }, m: HudMetrics) {
	const { width, height } = placePiece(p, m), right = at.left + width / 2 > m.width / 2, bottom = at.top + height / 2 > m.height / 2, above = m.top ?? TOP, below = m.bottom ?? BOTTOM, round = (v: number) => Math.round(clamp(v, 0, 100) * 100) / 100;
	p.anchor = `${bottom ? 'bottom' : 'top'}-${right ? 'right' : 'left'}`;
	p.x = round((right ? m.width - m.edge - width - at.left : at.left - m.edge) / m.width * 100); p.y = round((bottom ? m.height - m.edge - below - height - at.top : at.top - m.edge - above) / m.height * 100);
}

const CSS_TEXT = `
.vhud { position: absolute; inset: 0; overflow: hidden; pointer-events: none; }
.vhud-p { position: absolute; box-sizing: border-box; display: flex; color: #fff; font-weight: 700; font-variant-numeric: tabular-nums; line-height: 1; text-shadow: 0 1px 3px rgba(0,0,0,.65); } .vhud-p[hidden] { display: none; }
.vhud-numero, .vhud-barra, .vhud-texto { background: rgba(9,14,22,.66); border-radius: calc(var(--u) * 12); }
.vhud-numero { align-items: baseline; justify-content: flex-end; gap: calc(var(--u) * 5); padding: 0 calc(var(--u) * 12); } .vhud-numero b { font-size: calc(var(--h) * .62); line-height: var(--h); color: var(--c); } .vhud-p small { font: 600 max(var(--least, 11px), calc(var(--u) * 13)) system-ui, sans-serif; white-space: nowrap; color: #c9d4e2; }
.vhud-barra { flex-direction: column; justify-content: center; gap: calc(var(--h) * .14); padding: 0 calc(var(--u) * 11); } .vhud-barra > div { display: flex; justify-content: space-between; } .vhud-barra i { display: block; height: max(2px, calc(var(--h) * .17)); border-radius: 9px; background: rgba(255,255,255,.2); overflow: hidden; } .vhud-barra i::before { content: ""; display: block; height: 100%; background: var(--c); transform-origin: left; transform: scaleX(var(--v, 0)); }
.vhud-dial { flex-direction: column; align-items: center; justify-content: center; gap: calc(var(--h) * .03); border-radius: 50%; background: radial-gradient(circle, rgba(9,14,22,.82) 55%, rgba(9,14,22,.5)); } .vhud-dial svg { position: absolute; inset: 0; width: 100%; height: 100%; } .vhud-dial b { font-size: calc(var(--h) * .27); } .vhud-rumbo b { font-size: calc(var(--h) * .17); }
.vhud-texto { align-items: center; justify-content: center; text-align: center; padding: 0 calc(var(--u) * 10); color: var(--c); font-size: calc(var(--h) * .42); overflow: hidden; }
.vhud-imagen img { width: 100%; height: 100%; object-fit: contain; }
.vhud-low { --c: #ff6b4a !important; } .vhud-now { --c: #7dff9a !important; }
`;
const node = (tag: string, name = '', text = '') => { const n = document.createElement(tag); n.className = name; n.textContent = text; return n; };
const svg = (name: string, attrs: Record<string, string>) => { const n = document.createElementNS('http://www.w3.org/2000/svg', name); for (const [k, v] of Object.entries(attrs)) n.setAttribute(k, v); return n; };
type Entry = { piece: VehicleHudPiece; root: HTMLElement; value: HTMLElement; unit?: HTMLElement; label?: HTMLElement; arc?: Element; rose?: Element; last?: string; place?: string };

/** The instruments a creator designed. Its nodes are made once; an update only writes what changed. */
export class VehicleHudView {
	readonly element = node('div', 'vhud');
	private entries: Entry[] = [];
	private classic?: VehicleDash;
	/** `metrics` lets the designer show it as on a real screen, at another size. */
	constructor(readonly layout: VehicleHudLayout, private metrics?: () => HudMetrics) {
		if (!document.getElementById('viper-vehicle-hud-style')) { const style = node('style', '', CSS_TEXT); style.id = 'viper-vehicle-hud-style'; document.head.append(style); }
		if (layout.preset === 'clasico' && !layout.pieces.length) { this.classic = new VehicleDash(); this.classic.element.style.cssText += ';position:absolute;right:20px;bottom:112px;'; this.element.append(this.classic.element); return; }
		for (const p of layout.pieces.length ? layout.pieces : HUD_PRESET_PIECES[layout.preset]) {
			const root = node('div', `vhud-p vhud-${p.type} vhud-${p.data}`), value = node('b'), entry: Entry = { piece: p, root, value };
			root.style.cssText = `--c:${p.color};opacity:${p.opacity};z-index:${p.order};font-family:${FONTS[p.font]};`;
			if (p.type === 'dial') {
				const ring = { cx: '50', cy: '50', r: '45', fill: 'none', 'stroke-width': '5', 'stroke-linecap': 'round', 'stroke-dasharray': `${ARC} 400`, transform: 'rotate(135 50 50)' }, art = svg('svg', { viewBox: '0 0 100 100', 'aria-hidden': 'true' });
				// A heading is not an amount: a compass turns under a mark that stays, instead of filling up.
				if (p.data === 'rumbo') {
					entry.rose = svg('g', {}); for (let a = 0; a < 360; a += 30) entry.rose.append(svg('line', { x1: '50', y1: '5', x2: '50', y2: a % 90 ? '9' : '7', stroke: a % 90 ? 'rgba(255,255,255,.45)' : '#fff', 'stroke-width': '1.6', transform: `rotate(${a} 50 50)` }));
					['N', 'E', 'S', 'O'].forEach((name, i) => { const t = svg('text', { x: '50', y: '19', 'text-anchor': 'middle', 'font-size': '12', 'font-weight': '700', style: `fill:${i ? '#fff' : 'var(--c)'}`, transform: `rotate(${i * 90} 50 50)` }); t.textContent = name; entry.rose!.append(t); });
					art.append(svg('circle', { cx: '50', cy: '50', r: '47', fill: 'none', stroke: 'rgba(255,255,255,.18)', 'stroke-width': '2' }), entry.rose, svg('path', { d: 'M50 0l5 7H45z', style: 'fill:var(--c)' }));
				} else { entry.arc = svg('circle', { ...ring, style: 'stroke:var(--c)' }); art.append(svg('circle', { ...ring, stroke: 'rgba(255,255,255,.18)' }), entry.arc); } entry.unit = node('small'); entry.label = node('small'); root.append(art, value, entry.unit, entry.label);
			} else if (p.type === 'barra') { const head = node('div'); entry.label = node('small'); entry.value = node('small'); head.append(entry.label, entry.value); root.append(head); if (p.data !== 'rumbo') root.append(node('i')); }
			else if (p.type === 'imagen') { if (p.assetId) { const img = document.createElement('img'); img.src = getAssetFileUrl(p.assetId); img.alt = ''; root.append(img); } }
			else if (p.type === 'texto') root.append(entry.value = node('span'));
			else { entry.unit = node('small'); root.append(value, entry.unit); }
			this.element.append(root); this.entries.push(entry);
		}
	}
	/** The boxes the designer lets one grab, in the order of the pieces. */
	get boxes(): readonly HTMLElement[] { return this.entries.map((e) => e.root); }
	update(d: DashData) {
		if (this.classic) { this.classic.update(d); return; }
		const m = this.metrics?.() ?? getViewportMetrics(this.element) as HudMetrics, creature = d.family === 'creature' || this.layout.preset === 'criatura';
		const values: Partial<Record<Data, number | string>> = { velocidad: Math.abs(d.speed), rumbo: d.heading, altitud: d.altitude, combustible: d.maxFuel > 0 ? d.fuel / d.maxFuel : undefined, turbo: d.turbo, durabilidad: d.durabilityEnabled && d.durability !== undefined ? d.durability / Math.max(1, d.maxDurability ?? 1) : undefined, motor: d.power, marcha: d.gear, revoluciones: d.revs, avisos: d.status || undefined };
		for (const e of this.entries) {
			const p = e.piece, at = placePiece(p, m), place = `${at.left}|${at.top}|${at.width}|${at.height}`;
			if (place !== e.place) { e.place = place; const s = e.root.style; s.left = `${at.left}px`; s.top = `${at.top}px`; s.width = `${at.width}px`; s.height = `${at.height}px`; s.setProperty('--h', `${at.height}px`); s.setProperty('--u', `${m.scale}px`); }
			const v = values[p.data], fixed = p.type === 'texto' && !!p.text, visible = p.type === 'imagen' ? !!p.assetId : fixed || v !== undefined && (typeof v !== 'number' || Number.isFinite(v)), n = typeof v === 'number' ? v : 0, part = PARTS.has(p.data);
			const shown = !visible ? '' : fixed ? p.text! : p.data === 'revoluciones' ? String(Math.round((d.rpm ?? 0) / 100) * 100) : typeof v === 'string' ? v : p.data === 'rumbo' ? `${COMPASS[Math.round(n / 45) % 8]} ${Math.round(n) % 360}°` : String(Math.round(part ? n * 100 : n)), unit = typeof v !== 'number' ? '' : part ? '%' : p.data === 'velocidad' ? 'km/h' : p.data === 'altitud' ? 'm' : '';
			const fraction = clamp(p.data === 'velocidad' ? n / Math.max(1, d.maxSpeed ?? 200) : p.data === 'rumbo' ? 1 : p.data === 'altitud' ? n / 200 : n, 0, 1), state = `${visible}|${shown}|${unit}|${fraction.toFixed(3)}|${creature}|${p.data === 'marcha' || p.data === 'revoluciones' ? d.light : ''}`;
			if (state === e.last) continue; e.last = state;
			e.root.hidden = !visible; if (!visible) continue;
			const write = (to: HTMLElement | undefined, text: string) => { if (to && to.textContent !== text) to.textContent = text; };
			write(e.value, p.type === 'barra' ? `${shown}${unit ? ` ${unit}` : ''}` : p.type === 'texto' && !fixed && unit ? `${shown} ${unit}` : shown); write(e.unit, unit); write(e.label, pieceName(p, creature));
			e.root.classList.toggle('vhud-low', p.data === 'revoluciones' && fraction > (d.red ?? 0.9) || p.data === 'marcha' && d.light === 'late' || (p.data === 'combustible' || p.data === 'durabilidad') && fraction <= 0.2);
			e.root.classList.toggle('vhud-now', (p.data === 'marcha' || p.data === 'revoluciones') && (d.light === 'now' || d.light === 'good'));
			e.rose?.setAttribute('transform', `rotate(${-Math.round(n)} 50 50)`);
			if (p.type === 'barra') e.root.style.setProperty('--v', fraction.toFixed(3));
			e.arc?.setAttribute('stroke-dasharray', `${(ARC * fraction).toFixed(1)} 400`); if (e.arc) (e.arc as SVGElement).style.opacity = fraction < 0.004 ? '0' : '1';
		}
	}
	destroy() { this.element.remove(); }
}
