import { addCityStreets, addRoundabout, cityGrid, cityMarkings, cityDimensions, cityOuterRadius, resizeCityPart, setCityDefaults, streetReplacement, type CityHit, distance, emptyCity, nearestCityStreet,
    type CityPoint, type CityStreet, type CityStreetNetwork } from './CityStreetNetwork';
import './CityStreetEditor.css';

type Tool = 'grid' | 'street' | 'roundabout' | 'erase' | 'resize' | 'detour' | 'split';
const tools: Record<Tool, [string, string]> = {
    grid: ['Cuadrícula', 'Haz clic para colocar la esquina inicial de la cuadrícula.'],
    street: ['Calle / diagonal', 'Marca dos extremos. Cada cruce crea una intersección.'],
    roundabout: ['Rotonda', 'Marca el centro sobre una calle o cruce. Puedes dibujar más salidas después.'],
    resize: ['Ancho por tramo', 'Selecciona una calle o rotonda para ajustar su calzada y aceras.'],
    detour: ['Desviar tramo', 'Selecciona el tramo y marca por dónde debe pasar. Sus extremos siguen conectados.'],
    split: ['Dividir en dos', 'Haz clic en un tramo para crear dos calzadas de la mitad del ancho.'],
    erase: ['Borrador', 'Haz clic en el tramo resaltado para quitarlo. Sobre un anillo se quita la rotonda.']
};

export class CityStreetEditor {
    city = emptyCity();
    private tool: Tool = 'grid';
    private columns = 3;
    private rows = 3;
    private radius = 12;
    private snap = true;
    private selection: CityHit | null = null;
    private panelHost: HTMLElement | null = null;
    private start: CityPoint | null = null;
    private hover: CityPoint | null = null;

    constructor(private change: (city: CityStreetNetwork) => void,
        private redraw: () => void, private message: (text: string) => void) {}

    reset(city?: CityStreetNetwork) {
        this.city = city ?? emptyCity();
        this.cancel();
    }
    cancel() { this.start = null; this.hover = null; this.selection = null; }
    leave() { this.hover = null; }
    move(p: CityPoint) { this.hover = p; }

    private target(p: CityPoint, zoom: number) {
        const city = this.city;
        const tolerance = Math.min(city.cellSize / 3, 9 / zoom);
        let best = tolerance, node: CityPoint | null = null;
        for (const street of city.streets) for (const end of [street.a, street.b]) {
            const d = distance(p, end);
            if (d < best) { node = end; best = d; }
        }
        if (node) return node;
        const snapped = this.snap ? { x: Math.round(p.x / city.cellSize) * city.cellSize,
            z: Math.round(p.z / city.cellSize) * city.cellSize } : p;
        // Close streets accept T-junctions even when the grid is disabled.
        const hit = nearestCityStreet(city, p, tolerance);
        return hit?.point ?? snapped;
    }

    private commit(next: CityStreetNetwork) {
        this.change(next);
        this.city = next;
        this.message('');
        this.redraw();
    }

    click(p: CityPoint, zoom: number) {
        const city = this.city;
        const target = this.target(p, zoom);
        try {
            if (this.tool === 'grid') {
                if (city.cellSize <= city.width + city.sidewalk * 2) {
                    throw new Error('Aumenta el tamaño de la manzana o reduce el ancho de calles y aceras.');
                }
                this.commit(addCityStreets(city, cityGrid(target, city.cellSize, this.columns, this.rows)));
            } else if (this.tool === 'street') {
                if (!this.start) { this.start = target; this.redraw(); return; }
                if (distance(this.start, target) < 0.1) return;
                const next = addCityStreets(city, [{ a: this.start, b: target }]);
                this.start = null;
                this.commit(next);
            } else if (this.tool === 'roundabout') {
                this.commit(addRoundabout(city, target, this.radius));
            } else if (this.tool === 'resize') {
                this.selection = nearestCityStreet(city, p, 3 / zoom, true);
                if (this.panelHost) this.panel(this.panelHost);
                this.redraw();
            } else if (this.tool === 'detour' || this.tool === 'split') {
                const hit = this.selection ?? nearestCityStreet(city, p, 3 / zoom, true);
                if (hit?.kind !== 'street') return;
                if (this.tool === 'detour' && !this.selection) {
                    this.selection = hit;
                    this.redraw();
                    return;
                }
                const replacement = streetReplacement(city, hit.index, this.tool === 'detour' ? target : undefined);
                const remaining = { ...city, streets: city.streets.filter((_, index) => index !== hit.index) };
                this.commit(addCityStreets(remaining, replacement));
                this.selection = null;
                this.redraw();
            } else {
                const hit = nearestCityStreet(city, p, 3 / zoom, true);
                if (hit?.kind === 'street') this.commit({ ...city, streets: city.streets.filter((_, i) => i !== hit.index) });
                if (hit?.kind === 'ring') this.commit({ ...city, roundabouts: city.roundabouts.filter((_, i) => i !== hit.index) });
            }
        } catch (error) {
            this.message(error instanceof Error ? error.message : 'No se pudo colocar la calle.');
        }
    }

    panel(host: HTMLElement) {
        this.panelHost = host;
        const body = document.createElement('div');
        body.className = 'city-street-panel';
        host.replaceChildren(body);
        const buttons = document.createElement('div');
        buttons.className = 'city-street-tools';
        body.append(buttons);
        for (const [id, [title]] of Object.entries(tools)) {
            const button = document.createElement('button');
            button.textContent = title;
            button.setAttribute('aria-pressed', String(id === this.tool));
            button.onclick = () => {
                this.tool = id as Tool;
                this.cancel();
                this.message('');
                this.panel(host);
                this.redraw();
            };
            buttons.append(button);
        }
        const hint = document.createElement('p');
        hint.textContent = tools[this.tool][1];
        body.append(hint);

        const fields = document.createElement('div');
        fields.className = 'city-street-fields';
        body.append(fields);
        const field = (title: string, value: number, min: number, max: number, step: number, apply: (n: number) => void) => {
            const label = document.createElement('label'), input = document.createElement('input');
            label.append(title, input);
            input.type = 'number'; input.min = String(min); input.max = String(max);
            input.step = Number.isInteger(step) ? String(step) : "any"; input.value = String(value);
            input.onchange = () => {
                if (!Number.isFinite(input.valueAsNumber) || !input.checkValidity()) {
                    input.reportValidity(); input.value = String(value); return;
                }
                try {
                    apply(input.valueAsNumber);
                    value = input.valueAsNumber;
                    this.redraw();
                } catch (err) {
                    this.message((err as Error).message);
                    input.value = String(value);
                }
            };
            fields.append(label);
        };
        if (this.tool === 'resize') {
            const hit = this.selection;
            const part = hit && (hit.kind === 'street' ? this.city.streets[hit.index] : this.city.roundabouts[hit.index]);
            if (!part || !hit) return;
            const { width, sidewalk } = cityDimensions(this.city, part);
            field('Calzada seleccionada (m)', width, 2, 32, 0.5, value =>
                this.commit(resizeCityPart(this.city, hit, { width: value })));
            field('Acera seleccionada por lado (m)', sidewalk, 0, 8, 0.5, value =>
                this.commit(resizeCityPart(this.city, hit, { sidewalk: value })));
            return;
        }
        if (this.tool === 'erase' || this.tool === 'split') return;
        field('Cuadrícula (m)', this.city.cellSize, 4, 250, 1, n => this.commit({ ...this.city, cellSize: n }));
        if (this.tool === 'grid') {
            field('Columnas', this.columns, 1, 12, 1, n => { this.columns = n; });
            field('Filas', this.rows, 1, 12, 1, n => { this.rows = n; });
        }
        if (this.tool === 'roundabout') field('Radio de rotonda (m)', this.radius, 4, 100, 1, n => { this.radius = n; });
        if (this.tool !== 'detour') {
            field('Calzada nueva (m)', this.city.width, 2, 32, 0.5, width => this.commit(setCityDefaults(this.city, { width })));
            field('Acera nueva por lado (m)', this.city.sidewalk, 0, 8, 0.5, sidewalk => this.commit(setCityDefaults(this.city, { sidewalk })));
        }
        const label = document.createElement('label'), checkbox = document.createElement('input');
        checkbox.type = 'checkbox'; checkbox.checked = this.snap;
        checkbox.onchange = () => { this.snap = checkbox.checked; this.redraw(); };
        label.append(checkbox, ' Ajustar a la cuadrícula');
        body.append(label);
    }

    draw(ctx: CanvasRenderingContext2D, zoom: number, origin: { x: number; y: number }) {
        const city = this.city;
        ctx.save();
        ctx.translate(origin.x, origin.y);
        ctx.scale(zoom, zoom);
        ctx.lineCap = 'round';
        const line = ({ a, b }: CityStreet) => { ctx.moveTo(a.x, a.z); ctx.lineTo(b.x, b.z); };
        const circle = (c: CityPoint, r: number) => { ctx.moveTo(c.x + r, c.z); ctx.arc(c.x, c.z, r, 0, Math.PI * 2); };
        for (const sidewalk of [true, false]) {
            ctx.strokeStyle = sidewalk ? '#b3ada2' : '#494e55';
            for (const part of [...city.streets, ...city.roundabouts]) {
                ctx.beginPath();
                ctx.lineWidth = sidewalk ? 2 * cityOuterRadius(city, part) : cityDimensions(city, part).width;
                if ('a' in part) line(part);
                else circle(part.center, part.radius);
                ctx.stroke();
            }
        }
        ctx.fillStyle = '#dbdcd5';
        for (const mark of cityMarkings(city)) {
            ctx.save();
            ctx.translate(mark.x, mark.z);
            ctx.rotate(mark.angle);
            ctx.fillRect(-mark.length / 2, -mark.width / 2, mark.length, mark.width);
            ctx.restore();
        }
        if (this.hover || this.start || this.selection) {
            const p = this.target(this.hover ?? this.start ?? this.selection!.point, zoom);
            ctx.beginPath();
            ctx.strokeStyle = '#70dcca'; ctx.lineWidth = Math.max(1.5 / zoom, city.width * 0.12);
            if (this.tool === 'erase' || this.tool === 'resize' || this.tool === 'split' || this.tool === 'detour') {
                const hit = this.selection ?? (this.hover && nearestCityStreet(city, this.hover, 3 / zoom, true));
                const part = hit && (hit.kind === 'street' ? city.streets[hit.index] : city.roundabouts[hit.index]);
                if (part) {
                    ctx.strokeStyle = this.tool === 'erase' ? '#f77771' : '#70dcca';
                    ctx.globalAlpha = 0.55;
                    ctx.lineWidth = cityDimensions(city, part).width;
                    if ('a' in part) line(part);
                    else circle(part.center, part.radius);
                    ctx.stroke();
                    ctx.beginPath();
                }
                if (hit?.kind === 'street' && (this.tool === 'split' || (this.tool === 'detour' && this.selection && this.hover))) {
                    try {
                        const preview = streetReplacement(city, hit.index, this.tool === 'detour' ? p : undefined);
                        ctx.lineWidth = Math.max(2 / zoom, 0.35);
                        ctx.setLineDash([5 / zoom, 4 / zoom]);
                        preview.forEach(line);
                    } catch {
                        // Invalid previews keep the selected segment highlighted.
                    }
                }
            } else {
                ctx.setLineDash([5 / zoom, 4 / zoom]);
                if (this.tool === 'grid') cityGrid(p, city.cellSize, this.columns, this.rows).forEach(line);
                if (this.tool === 'roundabout') circle(p, this.radius);
                if (this.tool === 'street' && this.start) line({ a: this.start, b: p });
                circle(p, 4 / zoom);
            }
            ctx.stroke();
        }
        ctx.restore();
    }
}
