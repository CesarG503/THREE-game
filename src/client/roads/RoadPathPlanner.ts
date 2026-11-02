import * as THREE from 'three';
import { evaluateHeightProfile, type RoadPoint, type RoadTrackSettings } from './RoadTrackData';

export interface RoadBridge {
    upper: number; // normalized distance, ordered by the original stroke
    lower: number;
    plateau: number; // meters on either side of the crossing
    ramp: number;
    height: number;
}
export type RoadPlan = { ok: true; settings: RoadTrackSettings } | { ok: false; message: string };
const fail = (reason: string): RoadPlan => ({ ok: false, message: `No es posible este dibujo: ${reason}` });
const distance = (a: RoadPoint, b: RoadPoint) => Math.hypot(a.x - b.x, a.z - b.z);
const MAX_SAMPLES = 4096;
const MAX_GRADE = 0.22;

/** Same curve and arc-length parameterization for preview, mesh and finish line. */
export function createRoadCurve(settings: RoadTrackSettings, offset = { x: 0, z: 0 }) {
    const curve = new THREE.CatmullRomCurve3(settings.points.map(p => new THREE.Vector3(p.x - offset.x, 0, p.z - offset.z)),
        settings.closed && settings.points.length >= 3, settings.pathVersion === 1 ? 'centripetal' : 'catmullrom', settings.tension ?? 0.5);
    curve.arcLengthDivisions = Math.min(16384, Math.max(512, settings.points.length * 32));
    return curve;
}

function arcDistance(a: number, b: number, length: number, closed: boolean) {
    const d = Math.abs(a - b);
    return closed ? Math.min(d, length - d) : d;
}
function bridgeWeight(s: number, bridge: RoadBridge, length: number, closed: boolean) {
    const signed = s - bridge.upper * length;
    const d = arcDistance(s, bridge.upper * length, length, closed);
    if (d <= bridge.plateau) return { value: 1, derivative: 0 };
    if (d >= bridge.plateau + bridge.ramp) return { value: 0, derivative: 0 };
    const t = (d - bridge.plateau) / bridge.ramp;
    const sign = closed && Math.abs(signed) > length / 2 ? -Math.sign(signed) : Math.sign(signed);
    // Quintic easing: height, grade and grade derivative join continuously.
    return { value: 1 - (6 * t ** 5 - 15 * t ** 4 + 10 * t ** 3), derivative: -30 * t * t * (t - 1) ** 2 * sign / bridge.ramp };
}
export function evaluateRoadHeight(u: number, settings: RoadTrackSettings, length: number) {
    const base = evaluateHeightProfile(u, settings.heightPoints, settings.closed);
    for (const bridge of settings.autoBridges || []) {
        const w = bridgeWeight(u * length, bridge, length, settings.closed);
        base.height += bridge.height * w.value;
        base.slope += bridge.height * w.derivative * length;
    }
    return base;
}

function resample(raw: RoadPoint[], closed: boolean, width: number): RoadPoint[] {
    const clean: RoadPoint[] = [];
    for (const p of raw) if (!clean.length || distance(p, clean[clean.length - 1]) > 0.05) clean.push({ x: p.x, y: 0, z: p.z });
    if (closed && clean.length > 2 && distance(clean[0], clean[clean.length - 1]) < Math.max(0.1, width * 0.2)) clean.pop();
    if (clean.length < 2) return clean;
    const lengths = [0];
    const segments = closed ? clean.length : clean.length - 1;
    for (let i = 0; i < segments; i++) lengths.push(lengths[i] + distance(clean[i], clean[(i + 1) % clean.length]));
    const total = lengths[lengths.length - 1];
    const count = Math.max(closed ? 8 : 2, Math.ceil(total / Math.max(2, Math.min(8, width * 0.6))));
    if (count > 768) return [];
    let seg = 0;
    return Array.from({ length: closed ? count : count + 1 }, (_, i) => {
        const s = i * total / count;
        while (seg < segments - 1 && lengths[seg + 1] < s) seg++;
        const t = (s - lengths[seg]) / Math.max(1e-8, lengths[seg + 1] - lengths[seg]);
        const a = clean[seg], b = clean[(seg + 1) % clean.length];
        return { x: a.x + (b.x - a.x) * t, y: 0, z: a.z + (b.z - a.z) * t };
    });
}

/** Bounded smoothing preserves stroke order and endpoints; never invents a new route. */
export function planFreehandRoad(raw: RoadPoint[], settings: RoadTrackSettings): RoadPlan {
    if (raw.length > 8192 || raw.some(p => !Number.isFinite(p.x) || !Number.isFinite(p.z))) return fail('el trazado es demasiado complejo o contiene coordenadas inválidas.');
    if (raw.length < 2) return fail('dibuja un recorrido más largo.');
    if (settings.closed && distance(raw[0], raw[raw.length - 1]) > Math.max(settings.width * 2, 8)) return fail('acerca el final al inicio para cerrar el circuito, o desactiva «Cerrar bucle».');
    const anchors = resample(raw, settings.closed, settings.width);
    if (anchors.length < (settings.closed ? 4 : 2)) return fail('el trazo es muy pequeño o demasiado extenso.');
    let points = anchors;
    let result: RoadPlan = fail('las curvas son demasiado cerradas para este ancho. Amplía el dibujo o reduce el ancho.');
    for (let pass = 0; pass <= 32; pass++) {
        if ([2, 4, 8, 16, 24, 32].includes(pass)) {
            result = planRoad({ ...settings, points, crossingOrderReversed: false });
            if (result.ok) return result;
        }
        points = points.map((p, i) => {
            if (!settings.closed && (i === 0 || i === points.length - 1)) return p;
            const prev = points[(i + points.length - 1) % points.length], next = points[(i + 1) % points.length];
            const q = { x: p.x * 0.5 + (prev.x + next.x) * 0.25, y: 0, z: p.z * 0.5 + (prev.z + next.z) * 0.25 };
            const d = distance(q, anchors[i]), limit = Math.max(2, settings.width * 0.75);
            if (d > limit) { q.x = anchors[i].x + (q.x - anchors[i].x) * limit / d; q.z = anchors[i].z + (q.z - anchors[i].z) * limit / d; }
            return q;
        });
    }
    return result;
}

/** Validate the entire finite-width ribbon, including the closing seam and bridge ramps. */
export function planRoad(input: RoadTrackSettings): RoadPlan {
    const settings: RoadTrackSettings = { ...input, pathVersion: 1, tension: 0.5, autoBridges: [], points: input.points.map(p => ({ ...p })) };
    if (!Number.isFinite(settings.width) || settings.width < 1 || settings.width > 100 || !Number.isFinite(settings.curbHeight) || settings.curbHeight < 0 || !Number.isFinite(settings.banking) || Math.abs(settings.banking) > 30) return fail('el ancho, espesor o peralte no es válido.');
    if (settings.points.length < (settings.closed ? 3 : 2) || settings.points.length > 1024 || settings.points.some(p => !Number.isFinite(p.x) || !Number.isFinite(p.z))) return fail('faltan puntos o el trazado es demasiado complejo.');
    if (settings.heightPoints?.some(p => !Number.isFinite(p.height) || !Number.isFinite(p.distanceNorm))) return fail('el perfil de alturas no es válido.');
    const curve = createRoadCurve(settings), length = curve.getLength();
    const count = Math.max(32, Math.ceil(length / Math.min(1, settings.width / 6)));
    if (!Number.isFinite(length) || length < settings.width * 2 || count > MAX_SAMPLES) return fail('el recorrido es demasiado corto para su ancho o supera el tamaño admitido.');
    const ds = length / count, points = curve.getSpacedPoints(count);
    const tangents = points.map((_, i) => curve.getTangentAt(i / count));
    for (let i = 0; i < count; i++) {
        const angle = Math.acos(THREE.MathUtils.clamp(tangents[i].dot(tangents[i + 1]), -1, 1));
        if (!Number.isFinite(angle) || angle * settings.width / (2 * ds) > 0.72 || points[i].distanceTo(points[i + 1]) < ds * 0.5) return fail('una curva es demasiado cerrada para este ancho. Amplía esa curva o reduce el ancho.');
    }
    const overlaps: [number, number][] = [];
    const bridges = settings.autoBridges!;
    const cell = settings.width + 2 * ds;
    const grid = new Map<string, number[]>();
    const cross = (a: THREE.Vector3, b: THREE.Vector3) => a.x * b.z - a.z * b.x;
    // Spatial hash bounds the work on long roads; sample spacing is <= 1 m.
    for (let j = 0; j < count; j++) {
        const b = points[j], gx = Math.floor(b.x / cell), gz = Math.floor(b.z / cell);
        for (let dx = -1; dx <= 1; dx++) for (let dz = -1; dz <= 1; dz++) {
            for (const i of grid.get(`${gx + dx},${gz + dz}`) || []) {
                if (arcDistance(i * ds, j * ds, length, settings.closed) < settings.width * 2.5) continue;
                if (points[i].distanceTo(b) > cell) continue;
                overlaps.push([i, j]);
                if (overlaps.length > 80000) return fail('hay demasiados tramos superpuestos. Simplifica el dibujo.');
                const r = points[i + 1].clone().sub(points[i]), s = points[j + 1].clone().sub(b), delta = b.clone().sub(points[i]);
                const denom = cross(r, s);
                if (Math.abs(denom) < 1e-8) continue;
                const t = cross(delta, s) / denom, u = cross(delta, r) / denom;
                if (t < -1e-6 || t > 1 + 1e-6 || u < -1e-6 || u > 1 + 1e-6) continue;
                const norm = (v: number) => settings.closed && v > 1 - 1e-6 ? 0 : THREE.MathUtils.clamp(v, 0, 1);
                const aNorm = norm((i + t) / count), bNorm = norm((j + u) / count);
                const lower = settings.crossingOrderReversed ? Math.max(aNorm, bNorm) : Math.min(aNorm, bNorm);
                const upper = settings.crossingOrderReversed ? Math.min(aNorm, bNorm) : Math.max(aNorm, bNorm);
                if (bridges.some(v => Math.abs(v.upper - upper) * length < ds * 2 && Math.abs(v.lower - lower) * length < ds * 2)) continue;
                const sin = Math.abs(denom) / (r.length() * s.length());
                if (sin < 0.3 || bridges.length >= 12) return fail('los cruces son demasiado paralelos o numerosos. Sepáralos y deja espacio para las rampas.');
                const clearance = 5 + settings.curbHeight + settings.width * Math.abs(Math.sin(settings.banking * Math.PI / 180)) + 0.5;
                const plateau = (settings.width + 2 * ds) / sin;
                const ramp = clearance * 1.875 / 0.14;
                if (plateau + ramp > length / 2 || (!settings.closed && (upper * length < plateau + ramp || (1 - upper) * length < plateau + ramp))) return fail('no hay recorrido suficiente para subir y bajar suavemente en el cruce. Alarga las aproximaciones.');
                bridges.push({ lower, upper, plateau, ramp, height: clearance });
            }
        }
        const key = `${gx},${gz}`;
        if (!grid.has(key)) grid.set(key, []);
        grid.get(key)!.push(j);
    }
    // Solve crossing constraints in stroke order, accounting for nearby ramps and manual heights.
    const clearance = 5 + settings.curbHeight + settings.width * Math.abs(Math.sin(settings.banking * Math.PI / 180)) + 0.5;
    for (let pass = 0; pass < 8; pass++) {
        for (const bridge of bridges) {
            const high = evaluateRoadHeight(bridge.upper, settings, length).height;
            const low = evaluateRoadHeight(bridge.lower, settings, length).height;
            const deficit = clearance - (high - low);
            if (deficit > 0.001) {
                const gain = 1 - bridgeWeight(bridge.lower * length, bridge, length, settings.closed).value;
                if (gain < 0.25) return fail('los cruces están demasiado juntos para mantener libre el paso inferior.');
                bridge.height += deficit / gain;
            }
        }
    }
    const heights = points.map((_, i) => evaluateRoadHeight(i / count, settings, length));
    if (heights.some(h => !Number.isFinite(h.height) || Math.abs(h.slope / length) > MAX_GRADE)) return fail('las pendientes serían demasiado fuertes. Separa los cruces o alarga las rampas.');
    for (const bridge of bridges) {
        if (evaluateRoadHeight(bridge.upper, settings, length).height - evaluateRoadHeight(bridge.lower, settings, length).height < clearance - 0.01) return fail('no se puede mantener el orden de los pasos superiores. Separa los cruces.');
    }
    // Check both surface triangles at the same (or finer) spacing as the mesh.
    // This also catches folds caused by combined banking and height changes.
    const bank = settings.banking * Math.PI / 180;
    const edges = points.map((p, i) => {
        const tangent = tangents[i].clone();
        tangent.y = heights[i].slope / length;
        tangent.normalize();
        const lateral = new THREE.Vector3(-tangent.z, 0, tangent.x).normalize();
        const normal = lateral.clone().cross(tangent).normalize();
        const offset = lateral.multiplyScalar(Math.cos(bank)).addScaledVector(normal, Math.sin(bank)).multiplyScalar(settings.width / 2);
        const center = new THREE.Vector3(p.x, heights[i].height, p.z);
        return [center.clone().sub(offset), center.clone().add(offset)];
    });
    for (let i = 0; i < count; i++) {
        const [a, b] = edges[i], [c, d] = edges[i + 1];
        if (b.clone().sub(a).cross(c.clone().sub(a)).y <= 1e-6 || d.clone().sub(b).cross(c.clone().sub(b)).y <= 1e-6) return fail('el ancho y la inclinación doblarían los bordes. Reduce el peralte o amplía la curva.');
    }
    for (const [i, j] of overlaps) {
        if (Math.abs(heights[j].height - heights[i].height) < clearance - 0.1) return fail('hay tramos que se solapan sin espacio para un paso inferior. Separa las líneas o amplía el recorrido.');
    }
    return { ok: true, settings };
}
