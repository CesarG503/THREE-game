import { addCityStreets, addRoundabout, cityGrid, cityMarkings, distance, emptyCity, nearestCityStreet,
    type CityPoint, type CityStreet, type CityStreetNetwork } from './CityStreetNetwork';
import './CityStreetEditor.css';

type Tool = 'grid' | 'street' | 'roundabout' | 'erase';
const tools: Record<Tool, [string, string]> = {
    grid: ['Cuadrícula', 'Haz clic para colocar la esquina inicial de la cuadrícula.'],
    street: ['Calle / diagonal', 'Marca dos extremos. Cada cruce crea una intersección.'],
    roundabout: ['Rotonda', 'Marca el centro sobre una calle o cruce. Puedes dibujar más salidas después.'],
    erase: ['Borrador', 'Haz clic en el tramo resaltado para quitarlo. Sobre un anillo se quita la rotonda.']
};

export class CityStreetEditor {
    city = emptyCity();
    private tool: Tool = 'grid';
    private columns = 3;
    private rows = 3;
    private radius = 12;
    private snap = true;
    private start: CityPoint | null = null;
    private hover: CityPoint | null = null;

    constructor(private change: (city: CityStreetNetwork) => void,
        private redraw: () => void, private message: (text: string) => void) {}

    reset(city?: CityStreetNetwork) {
        this.city = city ?? emptyCity();
        this.cancel();
    }
    cancel() { this.start = null; this.hover = null; }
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
            } else {
                const hit = nearestCityStreet(city, p, city.width / 2 + city.sidewalk + 3 / zoom);
                if (hit?.kind === 'street') this.commit({ ...city, streets: city.streets.filter((_, i) => i !== hit.index) });
                if (hit?.kind === 'ring') this.commit({ ...city, roundabouts: city.roundabouts.filter((_, i) => i !== hit.index) });
            }
        } catch (error) {
            this.message(error instanceof Error ? error.message : 'No se pudo colocar la calle.');
        }
    }

    panel(host: HTMLElement) {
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
            input.step = String(step); input.value = String(value);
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
        const dimension = (key: 'width' | 'sidewalk' | 'cellSize', value: number) => {
            const next = { ...this.city, [key]: value };
            const border = next.width / 2 + next.sidewalk;
            if (next.roundabouts.some((r, i) => r.radius <= border + 1 ||
                next.roundabouts.slice(i + 1).some(other => distance(other.center, r.center) < other.radius + r.radius + 2 * border))) {
                throw new Error('Este ancho dejaría sin espacio la isla o las aceras de una rotonda.');
            }
            this.commit(next);
        };
        field('Cuadrícula (m)', this.city.cellSize, 4, 250, 1, n => dimension('cellSize', n));
        if (this.tool === 'grid') {
            field('Columnas', this.columns, 1, 12, 1, n => { this.columns = n; });
            field('Filas', this.rows, 1, 12, 1, n => { this.rows = n; });
        }
        if (this.tool === 'roundabout') field('Radio de rotonda (m)', this.radius, 4, 100, 1, n => { this.radius = n; });
        field('Ancho de calle (m)', this.city.width, 2, 32, 0.5, n => dimension('width', n));
        field('Acera por lado (m)', this.city.sidewalk, 0, 8, 0.5, n => dimension('sidewalk', n));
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
        ctx.beginPath();
        city.streets.forEach(line);
        city.roundabouts.forEach(r => circle(r.center, r.radius));
        ctx.strokeStyle = '#b3ada2'; ctx.lineWidth = city.width + 2 * city.sidewalk; ctx.stroke();
        ctx.strokeStyle = '#494e55'; ctx.lineWidth = city.width; ctx.stroke();
        ctx.fillStyle = '#dbdcd5';
        for (const mark of cityMarkings(city)) {
            ctx.save();
            ctx.translate(mark.x, mark.z);
            ctx.rotate(mark.angle);
            ctx.fillRect(-mark.length / 2, -mark.width / 2, mark.length, mark.width);
            ctx.restore();
        }
        if (this.hover || this.start) {
            const p = this.target(this.hover ?? this.start!, zoom);
            ctx.beginPath();
            ctx.strokeStyle = '#70dcca'; ctx.lineWidth = Math.max(1.5 / zoom, city.width * 0.12);
            if (this.tool === 'erase') {
                const hit = nearestCityStreet(city, this.hover!, city.width / 2 + city.sidewalk + 3 / zoom);
                ctx.strokeStyle = '#f77771'; ctx.lineWidth = city.width;
                if (hit?.kind === 'street') line(city.streets[hit.index]!);
                if (hit?.kind === 'ring') { const r = city.roundabouts[hit.index]!; circle(r.center, r.radius); }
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
