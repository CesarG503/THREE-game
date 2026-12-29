import { drawVpCanvasIcon, type VpIconName } from "@viper/ui-engine/core";
import { createVpButton } from "@viper/ui-components";
import { canEditMarkPath, initialMarkPath, insertMarkPoint, markPointRadius,
    markPointToLocal, markPointToWorld, validMarkPath } from './CityMarkingPath';
import { changeMarkLength, changeMarkRadius, markHandles, transformMark, type MarkHandle } from './CityMarkingControls';
import { MathUtils } from 'three';
import { cityCurveRadius, cityTransitions, curveStreet, eraseCityArea, recoverCityCurve } from './CityStreetEdits';
import { changeCityMarking, markingPieces, pointInMarkOutline, removeCityStreets, type CityDetour, type CityCurvePoint, type CityMarking, type CityMarkingKind } from './CityStreetNetwork';
import { addCityStreets, addRoundabout, cityGrid, cityMarkings, cityDimensions, cityOuterRadius, resizeCityPart, setCityDefaults, streetReplacement, type CityHit, distance, emptyCity, nearestCityStreet,
    type CityPoint, type CityStreet, type CityStreetNetwork } from './CityStreetNetwork';

export const cityMarkingDragType = 'application/x-city-marking';
const markKinds: Record<CityMarkingKind, string> = {
    solid: 'Línea continua', dashed: 'Línea discontinua', crossing: 'Paso peatonal',
    stop: 'Línea de alto', arrow: 'Flecha', double: 'Doble línea', yield: 'Ceda el paso'
};

type Tool = 'grid' | 'street' | 'roundabout' | 'erase' | 'resize' | 'detour' | 'split' | 'area' | 'marks';
const tools: Record<Tool, [string, string]> = {
    grid: ['Cuadrícula', 'Haz clic para colocar la esquina inicial de la cuadrícula.'],
    street: ['Calle / diagonal', 'Marca dos extremos. Los puntos azules conectan con pistas abiertas a la misma altura.'],
    roundabout: ['Rotonda', 'Marca el centro sobre una calle o cruce. Puedes dibujar más salidas después.'],
    resize: ['Ancho por tramo', 'Selecciona una calle o rotonda para ajustar su calzada y aceras.'],
    detour: ['Desviar tramo', 'Selecciona un tramo. Añade y arrastra puntos intermedios, luego aplica la curva.'],
    area: ['Borrar por área', 'Arrastra un rectángulo para borrar los tramos, rotondas y marcas que toque.'],
    marks: ['Marcas viales', 'Selecciona y arrastra una marca, o agrega una nueva desde el panel.'],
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
    private areaStart: CityPoint | null = null;
    private areaEnd: CityPoint | null = null;
    private controls: CityCurvePoint[] = [];
    private legacyEdges: CityStreet[] = [];
    private detour: CityDetour | null = null;
    private selectedControl = -1;
    private dragControl = -1;
    private radiusDrag: { start: CityPoint; radius: number } | null = null;
    private markId: string | null = null;
    private markIds = new Set<string>();
    private markGesture: { origin: CityPoint; angle: number; mode: MarkHandle | 'move'; marks: CityMarking[] } | null = null;
    private markPreview: CityMarking[] = [];
    private editingMarkPoints = false;
    private addingMarkPoint = false;
    private markPointIds = new Set<number>();
    private pointGesture: { mark: CityMarking; start: CityPoint; radiusIndex?: number } | null = null;
    private placing: CityMarkingKind | null = null;
    private selection: CityHit | null = null;
    private panelHost: HTMLElement | null = null;
    private start: CityPoint | null = null;
    private startElevation?: number;
    private hover: CityPoint | null = null;

    constructor(private change: (city: CityStreetNetwork, elevation?: number) => void,
        private redraw: () => void, private message: (text: string) => void,
        private trackEnds: () => (CityPoint & { y: number })[] = () => []) {}

    reset(city?: CityStreetNetwork) {
        this.city = city ?? emptyCity();
        this.cancel();
    }
    cancel() { this.startElevation = undefined; this.start = null; this.hover = null; this.selection = null;
        this.areaStart = this.areaEnd = null;
        this.controls = [];
        this.detour = null;
        this.legacyEdges = [];
        this.selectedControl = -1;
        this.radiusDrag = null;
        this.dragControl = -1;
        this.markId = null;
        this.markIds.clear();
        this.markGesture = null;
        this.markPreview = [];
        this.clearMarkPoints();
        this.placing = null;
    }
    leave() { this.hover = null; }
    private selectedCurve() {
        const i = this.selectedControl;
        if (!this.detour || i < 0 || !this.controls[i]) return null;
        return cityCurveRadius(this.controls[i - 1] ?? this.detour.a, this.controls[i]!, this.controls[i + 1] ?? this.detour.b);
    }

    private radiusHandle(zoom: number) {
        const curve = this.selectedCurve();
        if (!curve) return null;
        const { entry, incoming, turn } = curve;
        const offset = 15 / zoom * Math.sign(turn);
        return { ...curve, handle: { x: entry.x + incoming.z * offset, z: entry.z - incoming.x * offset } };
    }

    private clearMarkPoints() {
        this.editingMarkPoints = this.addingMarkPoint = false;
        this.markPointIds.clear();
        this.pointGesture = null;
    }

    private primaryMark() {
        return this.selectedMarks().find(mark => mark.id === this.markId);
    }

    private pointRadiusHandles(mark: CityMarking, zoom: number) {
        const path = initialMarkPath(mark);
        return [...this.markPointIds].flatMap(index => {
            const curve = markPointRadius(path, index);
            if (!curve) return [];
            const offset = 14 / zoom * Math.sign(curve.turn);
            return [{ index, curve, point: markPointToWorld(mark, {
                x: curve.entry.x + curve.incoming.z * offset, z: curve.entry.z - curve.incoming.x * offset
            }) }];
        });
    }

    private adjustPointRadii(mark: CityMarking, value: (radius: number) => number) {
        const path = initialMarkPath(mark);
        return { ...mark, path: path.map((point, index) => {
            const curve = this.markPointIds.has(index) && markPointRadius(path, index);
            return curve ? { ...point, radius: Math.max(Math.min(0.05, curve.limit), Math.min(curve.limit, value(curve.radius))) } : point;
        }) };
    }

    private pickMarkPoint(mark: CityMarking, point: CityPoint, zoom: number, additive: boolean) {
        const local = markPointToLocal(mark, point);
        const path = initialMarkPath(mark);
        if (!this.addingMarkPoint && !additive) {
            const handle = this.pointRadiusHandles(mark, zoom).find(handle => distance(handle.point, point) <= 8 / zoom);
            if (handle) {
                this.pointGesture = { mark, start: local, radiusIndex: handle.index };
                return true;
            }
        }
        const index = path.findIndex(p => distance(p, local) <= 8 / zoom);
        if (this.addingMarkPoint) {
            const position = insertMarkPoint(path, local);
            if (position < 0) {
                this.message('Separa el punto nuevo al menos medio metro de los demás.');
                return false;
            }
            const next = [...path];
            next.splice(position, 0, local);
            this.markPointIds = new Set([position]);
            this.addingMarkPoint = false;
            this.saveMark({ ...mark, path: next });
            return false;
        }
        if (index < 0) {
            this.markPointIds.clear();
            this.refreshPanel();
            return false;
        }
        if (additive) {
            if (this.markPointIds.has(index)) this.markPointIds.delete(index);
            else this.markPointIds.add(index);
        } else {
            if (!this.markPointIds.has(index)) this.markPointIds = new Set([index]);
            this.pointGesture = { mark, start: local };
        }
        this.refreshPanel();
        return !!this.pointGesture;
    }

    move(p: CityPoint, zoom: number) {
        this.hover = p;
        if (this.areaStart) this.areaEnd = p;
        if (this.dragControl >= 0) this.controls[this.dragControl] = { ...this.controls[this.dragControl], ...p };
        const curve = this.radiusDrag && this.selectedCurve();
        if (curve && this.radiusDrag) {
            const { start, radius } = this.radiusDrag;
            const shift = (start.x - p.x) * curve.incoming.x + (start.z - p.z) * curve.incoming.z;
            this.controls[this.selectedControl]!.radius = Math.max(Math.min(0.05, curve.limit),
                Math.min(curve.limit, radius + shift / curve.factor));
        }
        const pointGesture = this.pointGesture;
        if (pointGesture) {
            const { mark, start, radiusIndex } = pointGesture;
            const local = markPointToLocal(mark, p);
            const x = local.x - start.x, z = local.z - start.z;
            if (Math.hypot(x, z) < 2 / zoom) { this.markPreview = []; return; }
            const path = initialMarkPath(mark);
            if (radiusIndex !== undefined) {
                const curve = markPointRadius(path, radiusIndex)!;
                const delta = -(x * curve.incoming.x + z * curve.incoming.z) / curve.factor;
                this.markPreview = [this.adjustPointRadii(mark, radius => radius + delta)];
            } else {
                const next = path.map((point, index) => this.markPointIds.has(index)
                    ? { ...point, x: point.x + x, z: point.z + z } : point);
                if (validMarkPath(next)) this.markPreview = [{ ...mark, path: next }];
            }
            return;
        }
        const gesture = this.markGesture;
        if (gesture) {
            const x = p.x - gesture.origin.x, z = p.z - gesture.origin.z;
            const c = Math.cos(gesture.angle), s = Math.sin(gesture.angle);
            this.markPreview = Math.hypot(x, z) < 2 / zoom ? [] : gesture.marks.map(mark =>
                gesture.mode === 'move' ? { ...mark, x: mark.x + x, z: mark.z + z }
                    : transformMark(mark, gesture.mode, gesture.mode === 'rotate'
                        ? Math.atan2(p.z - gesture.marks[0]!.z, p.x - gesture.marks[0]!.x) -
                            Math.atan2(gesture.origin.z - gesture.marks[0]!.z, gesture.origin.x - gesture.marks[0]!.x)
                        : x * c + z * s, z * c - x * s));
        }
    }

    pointerDown(p: CityPoint, zoom: number, additive = false) {
        if (this.tool === 'area') {
            this.areaStart = this.areaEnd = p;
            return true;
        }
        if (this.tool === 'marks') {
            const primary = this.primaryMark();
            if (primary && !additive && !this.placing) {
                for (const [mode, handle] of Object.entries(markHandles(primary, zoom))) {
                    if ((this.editingMarkPoints && mode !== 'rotate') || (primary.path && mode === 'curve') || distance(p, handle) > 8 / zoom) continue;
                    this.markGesture = { origin: p, angle: primary.angle, mode: mode as MarkHandle, marks: [primary, ...this.selectedMarks().filter(mark => mark.id !== primary.id)] };
                    return true;
                }
            }
            if (primary && this.editingMarkPoints) return this.pickMarkPoint(primary, p, zoom, additive);
            this.pickMark(p, zoom, additive);
            return !!this.markGesture;
        }
        if (this.tool === 'detour' && this.selection) {
            const curve = this.radiusHandle(zoom);
            if (curve && distance(p, curve.handle) < 8 / zoom) {
                this.radiusDrag = { start: p, radius: curve.radius };
                return true;
            }
            this.dragControl = this.controls.findIndex(point => distance(point, p) < 9 / zoom);
            if (this.dragControl >= 0) {
                this.selectedControl = this.dragControl;
                this.refreshPanel();
                return true;
            }
        }
        this.click(p, zoom);
        return false;
    }

    pointerUp(p: CityPoint, zoom: number) {
        const origin = this.areaStart;
        this.areaStart = this.areaEnd = null;
        if (origin && Math.abs(p.x - origin.x) > 3 / zoom && Math.abs(p.z - origin.z) > 3 / zoom) {
            this.commit(eraseCityArea(this.city, origin, p));
        }
        this.markGesture = null;
        this.pointGesture = null;
        if (this.markPreview.length) {
            const preview = this.markPreview;
            this.markPreview = [];
            this.saveMarks(preview);
        }
        const changedCurve = this.dragControl >= 0 || this.radiusDrag;
        this.dragControl = -1;
        this.radiusDrag = null;
        if (changedCurve) this.refreshPanel();
        else this.redraw();
    }

    private refreshPanel() {
        if (this.panelHost) this.panel(this.panelHost);
        this.redraw();
    }

    private selectedMarks() {
        return cityMarkings(this.city).filter(mark => this.markIds.has(mark.id));
    }

    private saveMarks(marks: CityMarking[]) {
        let next = this.city;
        const ids = new Set<string>();
        let primary = this.markId;
        for (const mark of marks) {
            const replacement = mark.id.startsWith('auto:') ? { ...mark, id: MathUtils.generateUUID() } : mark;
            next = changeCityMarking(next, mark.id, replacement);
            ids.add(replacement.id);
            if (mark.id === primary) primary = replacement.id;
        }
        this.commit(next);
        this.markIds = ids;
        this.markId = primary && ids.has(primary) ? primary : ids.values().next().value ?? null;
        this.refreshPanel();
    }

    private saveMark(mark: CityMarking) {
        this.saveMarks([mark]);
    }

    private editSelected(edit: (mark: CityMarking) => CityMarking) {
        this.saveMarks(this.selectedMarks().map(edit));
    }

    get acceptsMarkingDrop() { return this.tool === 'marks'; }

    placeMark(kind: string, p: CityPoint, zoom: number) {
        if (!Object.hasOwn(markKinds, kind) || !this.acceptsMarkingDrop) return;
        const hit = nearestCityStreet(this.city, p, 3 / zoom, true);
        if (!hit) { this.message('Haz clic sobre una calzada para colocar la marca.'); return; }
        const part = hit.kind === 'street' ? this.city.streets[hit.index]! : this.city.roundabouts[hit.index]!;
        const { width } = cityDimensions(this.city, part);
        const angle = 'a' in part ? Math.atan2(part.b.z - part.a.z, part.b.x - part.a.x)
            : Math.atan2(p.z - part.center.z, p.x - part.center.x) + Math.PI / 2;
        const sizes = { solid: [10, 0.16], dashed: [15, 0.16], crossing: [2, width * 0.85],
            stop: [0.35, width * 0.85], arrow: [3.2, Math.min(1.2, width * 0.4)], double: [10, 0.46], yield: [0.55, width * 0.85] };
        const [length, breadth] = sizes[kind as CityMarkingKind];
        this.placing = null;
        this.markId = null;
        const location = distance(hit.point, p) <= width / 2 ? p : hit.point;
        this.saveMark({ ...location, id: MathUtils.generateUUID(), kind: kind as CityMarkingKind, angle, length, width: breadth, color: '#ffffff' });
    }

    deleteSelection() {
        if (this.tool === 'marks') {
            if (this.editingMarkPoints) {
                const mark = this.primaryMark();
                if (!mark || !this.markPointIds.size) return true;
                const path = initialMarkPath(mark).filter((_, i) => !this.markPointIds.has(i));
                if (path.length < 2) { this.message('Una línea necesita al menos dos puntos.'); return true; }
                this.markPointIds.clear();
                this.saveMark({ ...mark, path });
                return true;
            }
            if (this.markId) {
                this.commit([...this.markIds].reduce((city, id) => changeCityMarking(city, id), this.city));
                this.markId = null;
                this.markIds.clear();
                this.refreshPanel();
            }
            return true;
        }
        if (this.tool === 'detour' && this.selection) {
            if (this.selectedControl >= 0) {
                this.controls.splice(this.selectedControl, 1);
                this.selectedControl = -1;
                this.refreshPanel();
            }
            return true;
        }
        return false;
    }

    private pickMark(p: CityPoint, zoom: number, additive: boolean) {
        if (this.placing) {
            this.placeMark(this.placing, p, zoom);
            return;
        }
        const mark = cityMarkings(this.city).slice().reverse().find(mark => markingPieces(mark).some(piece => {
            if (piece.outline) return pointInMarkOutline(p, piece.outline, 4 / zoom);
            const dx = p.x - piece.x, dz = p.z - piece.z;
            const c = Math.cos(piece.angle), s = Math.sin(piece.angle);
            return Math.abs(dx * c + dz * s) <= piece.length / 2 + 4 / zoom &&
                Math.abs(dz * c - dx * s) <= piece.width / 2 + 4 / zoom;
        }));
        if (additive) {
            if (mark) {
                if (this.markIds.has(mark.id)) this.markIds.delete(mark.id);
                else this.markIds.add(mark.id);
                this.markId = this.markIds.has(mark.id) ? mark.id : this.markIds.values().next().value ?? null;
            }
        } else {
            if (!mark || !this.markIds.has(mark.id)) this.markIds = new Set(mark ? [mark.id] : []);
            this.markId = mark?.id ?? null;
            if (mark) this.markGesture = { origin: p, mode: 'move', angle: mark.angle, marks: this.selectedMarks() };
        }
        this.refreshPanel();
    }

    private compatibleTrackEnds() {
        const hasCity = this.city.streets.length > 0 || this.city.roundabouts.length > 0;
        const elevation = this.startElevation ?? (hasCity ? 0 : undefined);
        return this.trackEnds().filter(end => elevation === undefined || Math.abs(end.y - elevation) <= 0.08);
    }

    private trackEndAt(p: CityPoint, zoom: number) {
        const tolerance = Math.min(this.city.cellSize / 3, 10 / zoom);
        let best: (CityPoint & { y: number }) | undefined;
        for (const end of this.compatibleTrackEnds()) {
            if (distance(p, end) <= tolerance && (!best || distance(p, end) < distance(p, best))) best = end;
        }
        return best;
    }

    private target(p: CityPoint, zoom: number) {
        const trackEnd = this.tool === 'street' && this.trackEndAt(p, zoom);
        if (trackEnd) return { x: trackEnd.x, z: trackEnd.z };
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

    private commit(next: CityStreetNetwork, elevation?: number) {
        this.change(next, elevation);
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
                const end = this.trackEndAt(p, zoom);
                if (!this.start) {
                    this.start = target;
                    this.startElevation = end?.y;
                    this.redraw();
                    return;
                }
                if (distance(this.start, target) < 0.1) return;
                const next = addCityStreets(city, [{ a: this.start, b: target }]);
                const elevation = this.startElevation ?? end?.y;
                this.start = null;
                this.startElevation = undefined;
                this.commit(next, elevation);
            } else if (this.tool === 'roundabout') {
                this.commit(addRoundabout(city, target, this.radius));
            } else if (this.tool === 'resize') {
                this.selection = nearestCityStreet(city, p, 3 / zoom, true);
                if (this.panelHost) this.panel(this.panelHost);
                this.redraw();
            } else if (this.tool === 'detour' || this.tool === 'split') {
                const hit = this.selection ?? nearestCityStreet(city, p, 3 / zoom, true);
                if (hit?.kind !== 'street') return;
                if (this.tool === 'detour') {
                    if (this.selection) {
                        this.selectedControl = this.insertControl(target);
                    } else {
                        this.selection = hit;
                        const street = city.streets[hit.index]!;
                        this.detour = city.detours?.find(detour => detour.id === street.detourId)
                            ?? { id: MathUtils.generateUUID(), a: street.a, b: street.b, controls: [] };
                        this.controls = [...this.detour.controls];
                    }
                    this.refreshPanel();
                    return;
                }
                if (city.streets[hit.index]?.detourId) throw new Error('Usa Desviar tramo para editar esta curva.');
                const replacement = streetReplacement(city, hit.index);
                const remaining = { ...city, streets: city.streets.filter((_, index) => index !== hit.index) };
                this.commit(addCityStreets(remaining, replacement));
                this.selection = null;
                this.redraw();
            } else {
                const hit = nearestCityStreet(city, p, 3 / zoom, true);
                if (hit?.kind === 'street') this.commit(removeCityStreets(city, [city.streets[hit.index]!]));
                if (hit?.kind === 'ring') this.commit({ ...city, roundabouts: city.roundabouts.filter((_, i) => i !== hit.index) });
            }
        } catch (error) {
            this.message(error instanceof Error ? error.message : 'No se pudo colocar la calle.');
        }
    }

    private insertControl(point: CityPoint) {
        const route = [this.detour!.a, ...this.controls, this.detour!.b];
        let best = Infinity, index = 0;
        for (let i = 0; i < route.length - 1; i++) {
            const a = route[i]!, b = route[i + 1]!;
            const x = b.x - a.x, z = b.z - a.z;
            const t = Math.max(0, Math.min(1, ((point.x - a.x) * x + (point.z - a.z) * z) / (x * x + z * z || 1)));
            const gap = distance(point, { x: a.x + x * t, z: a.z + z * t });
            if (gap < best) { best = gap; index = i; }
        }
        this.controls.splice(index, 0, point);
        return index;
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
            const button = createVpButton({ variant: "secondary", size: "xs" });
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
            input.type = 'number'; input.className = "vp-input"; input.min = String(min); input.max = String(max);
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
        const action = (title: string, run: () => void) => {
            const button = createVpButton({ variant: "secondary", size: "xs" });
            button.textContent = title;
            button.onclick = run;
            buttons.append(button);
        };
        if (this.tool === 'marks') {
            const palette = document.createElement('div');
            palette.className = 'city-mark-palette city-street-tools';
            for (const [id, title] of Object.entries(markKinds)) {
                const tile = createVpButton({ variant: "secondary", size: "xs" });
                tile.textContent = title;
                tile.draggable = true;
                tile.setAttribute('aria-pressed', String(this.placing === id));
                tile.ondragstart = event => {
                    event.dataTransfer?.setData(cityMarkingDragType, id);
                    if (event.dataTransfer) event.dataTransfer.effectAllowed = 'copy';
                };
                tile.onclick = () => {
                    this.markId = null;
                    this.markIds.clear();
                    this.clearMarkPoints();
                    this.placing = id as CityMarkingKind;
                    this.refreshPanel();
                };
                palette.append(tile);
            }
            body.insertBefore(palette, fields);
            const mark = cityMarkings(this.city).find(mark => mark.id === this.markId);
            hint.textContent = this.placing
                ? 'Haz clic en la calzada para colocar ' + markKinds[this.placing].toLowerCase() + '.'
                : 'Arrastra una marca del panel a la calzada. También puedes pulsarla y hacer clic en el plano.';
            const auto = document.createElement('label'), toggle = document.createElement('input');
            toggle.type = 'checkbox'; toggle.className = "vp-check";
            toggle.checked = this.city.automaticMarkings !== false;
            toggle.onchange = () => { this.commit({ ...this.city, automaticMarkings: toggle.checked }); this.refreshPanel(); };
            auto.append(toggle, ' Generar marcas automáticas');
            body.append(auto);
            if (!mark) {
                hint.textContent += ' Usa Shift + clic para seleccionar varias marcas.';
                return;
            }
            hint.textContent = this.markIds.size + ' seleccionada(s). Arrastra los tiradores en el plano o usa los controles del panel.';
            const modifiers = document.createElement('div');
            modifiers.className = 'city-street-tools city-mark-modifiers';
            body.insertBefore(modifiers, fields);
            const adjust = (icon: VpIconName, title: string, mode: MarkHandle, along: number, across: number) => {
                const button = createVpButton({ icon, label: title, size: "xs" });
                button.onclick = () => this.editSelected(item => transformMark(item, mode, along, across));
                modifiers.append(button);
            };
            adjust('moveHorizontal', 'Alargar', 'length', 0.5, 0);
            adjust('moveHorizontal', 'Acortar', 'length', -0.5, 0);
            adjust('moveVertical', 'Ensanchar', 'width', 0, 0.15);
            adjust('moveVertical', 'Estrechar', 'width', 0, -0.15);
            if (!mark.path) {
                adjust('undo', 'Curvar a la izquierda', 'curve', 0, 0.35);
                adjust('redo', 'Curvar a la derecha', 'curve', 0, -0.35);
            }
            adjust('rotateLeft', 'Girar −15°', 'rotate', -Math.PI / 12, 0);
            adjust('rotateRight', 'Girar +15°', 'rotate', Math.PI / 12, 0);
            if (this.markIds.size === 1 && canEditMarkPath(mark)) {
                action(this.editingMarkPoints ? 'Terminar edición de puntos' : 'Editar puntos de línea', () => {
                    if (this.editingMarkPoints) this.clearMarkPoints();
                    else this.editingMarkPoints = true;
                    this.refreshPanel();
                });
            }
            if (this.editingMarkPoints) {
                modifiers.hidden = true;
                hint.textContent = this.addingMarkPoint ? 'Haz clic donde quieras insertar un punto.'
                    : 'Arrastra los puntos. Usa Shift + clic para seleccionar varios y el rombo amarillo para ajustar su radio.';
                action(this.addingMarkPoint ? 'Cancelar punto nuevo' : 'Agregar punto', () => {
                    this.addingMarkPoint = !this.addingMarkPoint;
                    this.refreshPanel();
                });
                if (this.markPointIds.size) action('Borrar puntos seleccionados', () => this.deleteSelection());
                const path = initialMarkPath(mark);
                const radii = [...this.markPointIds].map(index => markPointRadius(path, index)).filter(Boolean);
                if (radii.length) field('Radio de puntos seleccionados (m)', Number(radii[0]!.radius.toFixed(2)), 0.001, 10000, 0.05,
                    radius => this.saveMark(this.adjustPointRadii(mark, () => radius)));
                return;
            }
            const selectedType = document.createElement('select');
            for (const [id, title] of Object.entries(markKinds)) {
                if (!mark.arcRadius && !mark.path || id === 'dashed' || id === 'solid' || (mark.path && id === 'double')) selectedType.add(new Option(title, id));
            }
            selectedType.setAttribute('aria-label', 'Tipo de marca seleccionada');
            selectedType.value = mark.kind;
            selectedType.onchange = () => this.saveMark({ ...mark, kind: selectedType.value as CityMarkingKind });
            fields.append(selectedType);
            const color = document.createElement('input');
            color.type = 'color'; color.className = "vp-color"; color.value = mark.color;
            color.setAttribute('aria-label', 'Color de marca');
            color.onchange = () => this.saveMark({ ...mark, color: color.value });
            fields.append(color);
            if (mark.arcRadius && (mark.kind === 'solid' || mark.kind === 'dashed')) {
                field('Radio de la línea (m)', mark.arcRadius, 0.5, 200, 0.05, arcRadius =>
                    this.editSelected(item => changeMarkRadius(item, arcRadius)));
                if (mark.kind === 'dashed') field('Separación entre trazos (m)', mark.dashSpacing ?? 5, 0.5, 50, 0.05,
                    dashSpacing => this.saveMark({ ...mark, dashSpacing }));
            } else if (!mark.path) {
                field('Radio de la línea (m)', Number((mark.bendRadius ?? 0).toFixed(2)), -10000, 10000, 0.05,
                    radius => this.editSelected(item => changeMarkRadius(item, radius)));
                const radiusHelp = document.createElement('p');
                radiusHelp.textContent = 'Radio 0 para recta. Usa un valor negativo para invertir el sentido.';
                body.append(radiusHelp);
            }
            field('Largo (m)', mark.length, 0.1, 500, 0.1, length => this.editSelected(item => changeMarkLength(item, length)));
            field('Ancho (m)', mark.width, 0.05, 40, 0.05, width => this.editSelected(item => ({ ...item, width })));
            field('Giro (°)', Math.round(mark.angle * 180 / Math.PI), -360, 360, 1,
                degrees => this.saveMark({ ...mark, angle: degrees * Math.PI / 180 }));
            action('Borrar marca', () => this.deleteSelection());
            return;
        }
        if (this.tool === 'detour' && this.selection) {
            const selected = this.city.streets[this.selection.index]!;
            if (!selected.detourId && !this.legacyEdges.length && !this.controls.length) {
                const recovered = recoverCityCurve(this.city, selected);
                if (recovered) action('Recuperar desvío anterior', () => {
                    const { a, b, controls, edges } = recovered;
                    this.detour = { ...this.detour!, a, b, controls };
                    this.legacyEdges = edges;
                    this.controls = [...controls];
                    this.refreshPanel();
                });
            }
            if (this.selectedControl >= 0) action('Borrar punto', () => this.deleteSelection());
            const curve = this.selectedCurve();
            if (curve) {
                hint.textContent = 'Arrastra el rombo amarillo para ajustar el radio. Los círculos ajustan el trazado.';
                field('Radio de curva (m)', Number(curve.radius.toFixed(2)), Math.min(0.05, curve.limit), curve.limit, 0.05, radius => {
                    this.controls[this.selectedControl]!.radius = radius;
                });
            }
            action('Aplicar desvío', () => {
                const detour = { ...this.detour!, controls: [...this.controls] };
                const street = this.city.streets[this.selection!.index]!;
                try {
                    const replacement = curveStreet({ ...street, a: detour.a, b: detour.b, detourId: detour.id }, detour.controls);
                    const remaining = { ...this.city,
                        streets: this.city.streets.filter(part => part !== street && part.detourId !== detour.id && !this.legacyEdges.includes(part)),
                        detours: [...(this.city.detours ?? []).filter(part => part.id !== detour.id), detour] };
                    this.commit(addCityStreets(remaining, replacement));
                    this.cancel();
                    this.refreshPanel();
                } catch (error) { this.message((error as Error).message); }
            });
        }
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
        if (this.tool === 'erase' || this.tool === 'split' || this.tool === 'area') return;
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
        checkbox.type = 'checkbox'; checkbox.className = "vp-check"; checkbox.checked = this.snap;
        checkbox.onchange = () => { this.snap = checkbox.checked; this.redraw(); };
        label.append(checkbox, ' Ajustar a la cuadrícula');
        body.append(label);
    }

    private drawMarkHandles(ctx: CanvasRenderingContext2D, mark: CityMarking, zoom: number) {
        const icons: Record<MarkHandle, VpIconName> = { length: 'moveHorizontal', width: 'moveVertical', curve: 'undo', rotate: 'rotateRight' };
        const size = 7 / zoom;
        ctx.save();
        ctx.font = (11 / zoom) + 'px sans-serif';
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        for (const [mode, handle] of Object.entries(markHandles(mark, zoom))) {
            if ((this.editingMarkPoints && mode !== 'rotate') || (mark.path && mode === 'curve')) continue;
            ctx.fillStyle = mode === 'curve' ? '#ffd36f' : '#70dcca';
            ctx.fillRect(handle.x - size, handle.z - size, 2 * size, 2 * size);
            ctx.fillStyle = '#152123';
            drawVpCanvasIcon(ctx, icons[mode as MarkHandle], handle.x, handle.z, 12 / zoom, 'dark');
        }
        ctx.restore();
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
            ctx.fillStyle = ctx.strokeStyle;
            for (const transition of cityTransitions(city, sidewalk)) {
                ctx.beginPath();
                transition.forEach((p, index) => index ? ctx.lineTo(p.x, p.z) : ctx.moveTo(p.x, p.z));
                ctx.closePath();
                ctx.fill();
            }
        }
        for (const mark of cityMarkings(city)) {
            const active = this.tool === 'marks' && this.markIds.has(mark.id);
            const preview = this.markPreview.find(item => item.id === mark.id);
            for (const piece of markingPieces(preview ?? mark)) {
                if (piece.outline) {
                    ctx.beginPath();
                    piece.outline.forEach((point, i) => i ? ctx.lineTo(point.x, point.z) : ctx.moveTo(point.x, point.z));
                    ctx.closePath();
                    ctx.fillStyle = piece.color;
                    ctx.fill();
                    if (active) {
                        ctx.lineWidth = 1 / zoom;
                        ctx.strokeStyle = '#70dcca';
                        ctx.stroke();
                    }
                    continue;
                }
                ctx.save();
                ctx.translate(piece.x, piece.z);
                ctx.rotate(piece.angle);
                ctx.fillStyle = piece.color;
                ctx.fillRect(-piece.length / 2, -piece.width / 2, piece.length, piece.width);
                if (active) {
                    ctx.lineWidth = 1 / zoom;
                    ctx.strokeStyle = '#70dcca';
                    ctx.strokeRect(-piece.length / 2, -piece.width / 2, piece.length, piece.width);
                }
                ctx.restore();
            }
        }
        if (this.tool === 'street') {
            ctx.fillStyle = '#85d5ff';
            for (const end of this.compatibleTrackEnds()) {
                ctx.beginPath();
                circle(end, 4 / zoom);
                ctx.fill();
            }
        }
        if (this.tool === 'marks' && this.markId) {
            const primary = this.markPreview.find(mark => mark.id === this.markId)
                ?? this.selectedMarks().find(mark => mark.id === this.markId);
            if (primary) {
                this.drawMarkHandles(ctx, primary, zoom);
                if (this.editingMarkPoints) {
                    initialMarkPath(primary).forEach((point, index) => {
                        ctx.fillStyle = this.markPointIds.has(index) ? '#ffffff' : '#70dcca';
                        const p = markPointToWorld(primary, point);
                        ctx.beginPath(); circle(p, 5 / zoom); ctx.fill();
                    });
                    for (const { point } of this.pointRadiusHandles(primary, zoom)) {
                        const size = 6 / zoom;
                        ctx.fillStyle = '#ffd36f';
                        ctx.beginPath();
                        ctx.moveTo(point.x - size, point.z);
                        ctx.lineTo(point.x, point.z - size);
                        ctx.lineTo(point.x + size, point.z);
                        ctx.lineTo(point.x, point.z + size);
                        ctx.fill();
                    }
                }
            }
        }
        if (this.areaStart && this.areaEnd) {
            const x = this.areaStart.x, z = this.areaStart.z;
            const width = this.areaEnd.x - x, height = this.areaEnd.z - z;
            ctx.fillStyle = '#f7777140'; ctx.strokeStyle = '#f77771'; ctx.lineWidth = 1.5 / zoom;
            ctx.fillRect(x, z, width, height); ctx.strokeRect(x, z, width, height);
        }
        if ((this.hover || this.start || this.selection) && this.tool !== 'area' && this.tool !== 'marks') {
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
                    if ('a' in part && part.detourId) city.streets.filter(s => s.detourId === part.detourId).forEach(line);
                    else if ('a' in part) line(part);
                    else circle(part.center, part.radius);
                    ctx.stroke();
                    ctx.beginPath();
                }
                if (hit?.kind === 'street' && (this.tool === 'split' || (this.tool === 'detour' && this.selection))) {
                    try {
                        const preview = this.tool === 'detour'
                            ? curveStreet({ ...city.streets[hit.index]!, a: this.detour!.a, b: this.detour!.b }, this.controls) : streetReplacement(city, hit.index);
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
            if (this.tool === 'detour') {
                ctx.setLineDash([]);
                if (this.detour) {
                    ctx.fillStyle = '#ffffff';
                    for (const point of [this.detour.a, this.detour.b]) {
                        ctx.beginPath(); circle(point, 3 / zoom); ctx.fill();
                    }
                }
                const radius = this.radiusHandle(zoom);
                if (radius) {
                    const { entry, handle } = radius;
                    const size = 5 / zoom;
                    ctx.lineWidth = 1.5 / zoom;
                    ctx.strokeStyle = ctx.fillStyle = '#ffd36f';
                    ctx.beginPath();
                    line({ a: entry, b: handle });
                    ctx.stroke();
                    ctx.beginPath();
                    ctx.moveTo(handle.x - size, handle.z);
                    ctx.lineTo(handle.x, handle.z - size);
                    ctx.lineTo(handle.x + size, handle.z);
                    ctx.lineTo(handle.x, handle.z + size);
                    ctx.fill();
                }
                this.controls.forEach((point, index) => {
                    ctx.fillStyle = index === this.selectedControl ? '#ffffff' : '#70dcca';
                    ctx.beginPath(); circle(point, 5 / zoom); ctx.fill();
                });
            }
        }
        ctx.restore();
    }
}
