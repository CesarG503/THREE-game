import { roadRingAt } from "./RoadJumps";
import { zoneResource } from "../map/MapVisualZones";
import { zoneTexture } from "../map/MapZoneTexture";
import { partitionRoad } from "./RoadSpatial";
import { bankAt } from "./RoadBanking";
import { loopLayout } from "./RoadLoops";
import * as THREE from "three";
import { mergeGeometries } from "three/addons/utils/BufferGeometryUtils.js";
import { createRoadCurve, evaluateRoadHeight, type RoadBridge } from "./RoadPathPlanner";
import type { RoadTrackSettings } from "./RoadTrackData";

export type SupportStyle = "none" | "fill" | "wall" | "square" | "round" | "bent";
export type StructureSurface = "concrete" | "stone" | "earth" | "steel";
export type TunnelStyle = "none" | "arch" | "box";
export interface RoadStructureSection {
    id: string;
    start: number;
    end: number;
    support?: SupportStyle;
    tunnel?: TunnelStyle;
    barriers?: boolean;
}
export interface RoadStructureSettings {
    sections?: RoadStructureSection[];
    support: SupportStyle;
    approach: SupportStyle;
    deck: SupportStyle;
    tunnel: TunnelStyle;
    barriers: boolean;
    spacing: number;
    supportSurface: StructureSurface;
    tunnelSurface: StructureSurface;
    barrierSurface: StructureSurface;
    supportTexture?: string;
    tunnelTexture?: string;
    barrierTexture?: string;
}

export const defaultRoadStructures: RoadStructureSettings = {
    support: "none", approach: "none", deck: "none", tunnel: "none",
    barriers: false, spacing: 12, supportSurface: "concrete",
    tunnelSurface: "concrete", barrierSurface: "steel"
};

export const supportLabels: Record<SupportStyle, string> = {
    none: "Sin soporte", fill: "Terraplén", wall: "Muro", square: "Pilar cuadrado",
    round: "Pilar circular", bent: "Doble pilar"
};
export const tunnelLabels: Record<TunnelStyle, string> = {
    none: "Sin cubierta", arch: "Bóveda", box: "Cajón rectangular"
};

export function resolveRoadStructureSpans(settings: RoadTrackSettings, length: number) {
    const config = { ...defaultRoadStructures, ...settings.structures };
    const sections = (config.sections || []).filter(section =>
        Number.isFinite(section.start) && Number.isFinite(section.end) && section.start >= 0 && section.end <= 1 && section.end > section.start);
    const bridges = settings.autoBridges || [];
    const boundaries = new Set<number>([0, 1]);
    const wrap = (u: number) => settings.closed ? ((u % 1) + 1) % 1 : THREE.MathUtils.clamp(u, 0, 1);
    const distance = (a: number, b: number) => settings.closed
        ? Math.min(Math.abs(a - b), 1 - Math.abs(a - b)) : Math.abs(a - b);
    for (const bridge of bridges) {
        for (const [at, radius] of [[bridge.upper, bridge.plateau], [bridge.upper, bridge.plateau + bridge.ramp],
            [bridge.lower, Math.min(bridge.plateau, length * 0.12)]]) {
            boundaries.add(wrap(at - radius / length));
            boundaries.add(wrap(at + radius / length));
        }
    }
    for (const section of sections) {
        boundaries.add(section.start);
        boundaries.add(section.end);
    }
    for (const j of settings.jumps ?? []) {
        boundaries.add(j.start);
        boundaries.add(j.end);
    }
    const twists = (settings.banks ?? []).filter(b => Math.abs(b.angle) > 30);
    for (const b of twists) {
        boundaries.add(b.start);
        boundaries.add(b.end);
    }
    const cuts = [...boundaries].sort((a, b) => a - b);
    return cuts.slice(0, -1).map((start, index) => {
        const end = cuts[index + 1];
        const middle = (start + end) / 2;
        const upper = bridges.find(bridge => distance(middle, bridge.upper) * length <= bridge.plateau + bridge.ramp);
        const deck = Boolean(upper && distance(middle, upper.upper) * length <= upper.plateau);
        const lower = bridges.find(bridge => distance(middle, bridge.lower) * length <= Math.min(bridge.plateau, length * 0.12));
        let support = deck ? config.deck : upper ? config.approach : config.support;
        let tunnel: TunnelStyle = lower ? config.tunnel : "none";
        let barriers = config.barriers;
        const overrides = { support: undefined, tunnel: undefined, barriers: undefined } as Record<"support" | "tunnel" | "barriers", string | undefined>;
        for (const section of sections) {
            if (middle < section.start || middle >= section.end) continue;
            if (section.support !== undefined) { support = section.support; overrides.support = section.id; }
            if (section.tunnel !== undefined) { tunnel = section.tunnel; overrides.tunnel = section.id; }
            if (section.barriers !== undefined) { barriers = section.barriers; overrides.barriers = section.id; }
        }
        // Upright piers and roofs would cut through the riding surface on a roll.
        if (twists.some(b => middle > b.start && middle < b.end)) {
            support = "none";
            tunnel = "none";
        }
        const gap = settings.jumps?.some(j => middle > j.start && middle < j.end);
        return { start, end, support, tunnel, barriers, deck, lower, overrides, gap };
    });
}

type Part = "support" | "tunnel" | "barrier";
const palette: Record<StructureSurface, [number, number, number]> = {
    concrete: [156, 153, 145], stone: [116, 109, 101], earth: [132, 99, 70], steel: [112, 129, 139]
};

function finish(material: THREE.MeshStandardMaterial, surface: StructureSurface) {
    const [r, g, b] = palette[surface] || palette.concrete;
    material.color.setRGB(r / 255, g / 255, b / 255, THREE.SRGBColorSpace);
    const canvas = document.createElement("canvas");
    canvas.width = canvas.height = 128;
    const ctx = canvas.getContext("2d");
    if (ctx) {
        const pixels = ctx.createImageData(128, 128);
        for (let y = 0; y < 128; y++) for (let x = 0; x < 128; x++) {
            const stagger = Math.floor(y / 32) % 2 * 32;
            const seam = surface === "stone" ? y % 32 < 2 || (x + stagger) % 64 < 2
                : surface === "steel" ? x % 32 < 2 : surface === "concrete" && x < 2;
            const noise = ((Math.imul(x + 127, 73856093) ^ Math.imul(y + 79, 19349663)) >>> 8) % 31 - 15;
            pixels.data.set([r + noise - (seam ? 35 : 0), g + noise - (seam ? 35 : 0), b + noise - (seam ? 35 : 0), 255], (y * 128 + x) * 4);
        }
        ctx.putImageData(pixels, 0, 0);
        material.map = new THREE.CanvasTexture(canvas);
        material.map.wrapS = material.map.wrapT = THREE.RepeatWrapping;
        material.map.colorSpace = THREE.SRGBColorSpace;
        material.color.set(0xffffff);
    }
    material.needsUpdate = true;
}

function strip(geometry: THREE.BufferGeometry[], a: THREE.Vector3[], b: THREE.Vector3[], distance: number) {
    for (let i = 1; i < a.length; i++) {
        const width = a[i].distanceTo(a[i - 1]) / 3;
        const uv = [0, distance / 3, width, distance / 3, 0, 0, width, distance / 3, width, 0, 0, 0];
        const mesh = new THREE.BufferGeometry();
        const vertices = [b[i - 1], b[i], a[i - 1], b[i], a[i], a[i - 1]];
        mesh.setAttribute("position", new THREE.Float32BufferAttribute(vertices.flatMap(p => p.toArray()), 3));
        mesh.setAttribute("uv", new THREE.Float32BufferAttribute(uv, 2));
        mesh.computeVertexNormals();
        geometry.push(mesh);
    }
}

export function clearRoadStructures(road: THREE.Mesh) {
    for (const child of [...road.children]) {
        if (!(child instanceof THREE.Mesh) || !child.userData.roadStructure) continue;
        road.remove(child);
        child.geometry.dispose();
        const material = child.material as THREE.MeshStandardMaterial;
        material.map?.dispose();
        material.dispose();
    }
}

export function buildRoadStructures(
    road: THREE.Mesh,
    settings: RoadTrackSettings,
    terrain: THREE.Object3D | null,
    center: { x: number; y: number; z: number },
    surfaceHeight?: ((x: number, z: number) => number | null) | null,
    scene?: THREE.Scene
) {
    clearRoadStructures(road);
    delete road.userData.roadGroundProfile;
    const config = { ...defaultRoadStructures, ...settings.structures };
    if (!settings.structures || settings.points.length < 2) return;
    if (config.support === "none" && config.approach === "none" && config.deck === "none" && config.tunnel === "none" && !config.barriers && !config.sections?.length) return;

    if (!road.geometry.getAttribute("position")) return;
    road.updateWorldMatrix(true, false);
    terrain?.updateWorldMatrix(true, true);
    const inverse = road.matrixWorld.clone().invert();
    const curve = createRoadCurve(settings, center);
    const length = curve.getLength();
    if (!Number.isFinite(length) || length < 1) return;
    const wrap = (s: number) => settings.closed ? ((s % length) + length) % length : THREE.MathUtils.clamp(s, 0, length);
    const distance = (a: number, b: number) => settings.closed ? Math.min(Math.abs(a - b), length - Math.abs(a - b)) : Math.abs(a - b);
    const half = settings.width / 2;
    const bridges = settings.autoBridges || [];
    const layout = loopLayout(settings, length);
    // Keep piers, retaining walls and tunnel roofs out of the loop's driving envelope.
    const spans = resolveRoadStructureSpans(settings, length).flatMap(span => {
        if (span.gap) return [];
        let parts = [span];
        for (const { base, loop } of layout.spans) {
            const a = (base - loop.entry) / length, b = (base + loop.exit) / length;
            parts = parts.flatMap(p => p.end <= a || p.start >= b ? [p] : [
                ...(p.start < a ? [{ ...p, end: a }] : []),
                { ...p, start: Math.max(a, p.start), end: Math.min(b, p.end), barriers: false, support: "none" as const, tunnel: "none" as const },
                ...(p.end > b ? [{ ...p, start: b }] : [])
            ]);
        }
        return parts;
    });
    const ray = new THREE.Raycaster();
    const down = new THREE.Vector3(0, -1, 0);
    const ground = (p: THREE.Vector3) => {
        const world = p.clone().applyMatrix4(road.matrixWorld);
        ray.set(world.clone().add(new THREE.Vector3(0, 0.02, 0)), down);
        const hit = terrain ? ray.intersectObject(terrain, true)[0] : undefined;
        let bestY = hit ? hit.point.y : -Infinity;
        if (surfaceHeight) {
            const procY = surfaceHeight(world.x, world.z);
            if (procY !== null && Number.isFinite(procY) && procY > bestY) {
                // A buried shoulder closes the exposed wall at the road underside.
                bestY = Math.min(world.y, procY);
            }
        }
        return bestY > -Infinity ? new THREE.Vector3(world.x, bestY - 0.07, world.z).applyMatrix4(inverse) : null;
    };
    const parts: Record<Part, THREE.BufferGeometry[]> = { support: [], tunnel: [], barrier: [] };
    const frame = (s: number) => {
        const u = wrap(s) / length;
        const p = curve.getPointAt(u);
        const t = curve.getTangentAt(u);
        const profile = evaluateRoadHeight(u, settings, length);
        p.y = profile.height - center.y;
        const side = new THREE.Vector3(-t.z, 0, t.x).normalize();
        t.y = profile.slope / length;
        t.normalize();
        const normal = side.clone().cross(t).normalize();
        const bank = THREE.MathUtils.degToRad(bankAt(u, settings).degrees);
        const across = side.clone().multiplyScalar(Math.cos(bank)).addScaledVector(normal, Math.sin(bank));
        return { p, side, across };
    };
    const lowerCorridors = bridges.map(bridge => {
        const span = bridge.plateau + settings.width;
        const count = Math.min(181, Math.ceil(span) + 1);
        return Array.from({ length: count }, (_, i) =>
            frame(bridge.lower * length + (2 * i / (count - 1) - 1) * span).p);
    });
    const hitsLower = (s: number, point: THREE.Vector3, margin: number) => bridges.some((bridge, i) =>
        distance(s, bridge.upper * length) < bridge.plateau + settings.width * 2 &&
        lowerCorridors[i].some(p => Math.hypot(p.x - point.x, p.z - point.z) < half + margin));

    const boxOrPier = (top: THREE.Vector3, base: THREE.Vector3, radius: number, round: boolean, normal?: THREE.Vector3) => {
        const direction = top.clone().sub(base);
        const height = direction.length();
        if (height < 0.22) return;
        const primitive = round ? new THREE.CylinderGeometry(radius, radius * 1.2, height, 12)
            : new THREE.BoxGeometry(radius * 2, height, radius * 2);
        primitive.applyQuaternion(new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), direction.normalize()));
        primitive.translate(...base.clone().lerp(top, 0.5).toArray());
        // A horizontal pier cap can protrude through a steep launch ramp.
        // Project only the upper vertices onto the underside of the deck.
        if (normal && normal.dot(direction) > 0.25) {
            const pos = primitive.getAttribute("position");
            const vertex = new THREE.Vector3(), delta = new THREE.Vector3();
            for (let i = 0; i < pos.count; i++) {
                vertex.fromBufferAttribute(pos, i);
                if (delta.subVectors(vertex, base).dot(direction) < height / 2) continue;
                const shift = delta.subVectors(top, vertex).dot(normal) / normal.dot(direction);
                vertex.addScaledVector(direction, Math.max(-height + 0.01, shift));
                pos.setXYZ(i, vertex.x, vertex.y, vertex.z);
            }
            primitive.computeVertexNormals();
        }
        parts.support.push(primitive.toNonIndexed());
        primitive.dispose();
    };

    // Use the actual tessellated road shoulders, including banking and grade.
    const positions = road.geometry.getAttribute("position");
    const intervals = Math.max(1, (road.geometry.userData.roadRings ?? positions.count / 4) - 1);
    let previous: { s: number; style: SupportStyle; fill: THREE.Vector3[] | null; rails: THREE.Vector3[][] | null } | null = null;
    const capFill = (section: THREE.Vector3[]) => {
        const [left, toeL, toeR, right] = section;
        strip(parts.support, [left, toeL], [right, toeR], left.distanceTo(right));
    };
    let lastPier = -Infinity;
    const groundProfile: { distance: number; left: number | null; right: number | null }[] = [];
    const samples = spans.flatMap(span => {
        const count = Math.max(1, Math.ceil((span.end - span.start) * intervals));
        return Array.from({ length: count + 1 }, (_, i) => ({ span, u: THREE.MathUtils.lerp(span.start, span.end, i / count) }));
    });
    const shoulder = (u: number, offset: number) => {
        const ring = roadRingAt(layout.travelU(u),intervals,road.geometry.userData.jumpStations);
        const first = Math.floor(ring);
        return new THREE.Vector3().fromBufferAttribute(positions, first * 4 + offset)
            .lerp(new THREE.Vector3().fromBufferAttribute(positions, Math.min(first + 1, intervals) * 4 + offset), ring - first);
    };
    for (const { u, span } of samples) {
        const s = u * length;
        if (previous && settings.jumps?.some(j => Math.abs(u-j.end)<1e-8)) {
            if (previous.fill) capFill(previous.fill);
            previous = null;
            lastPier = -Infinity;
        }
        const left = shoulder(u, 2);
        const right = shoulder(u, 3);
        const mid = left.clone().lerp(right, 0.5);
        const side = right.clone().sub(left).setY(0).normalize();
        const leftGround = ground(left), rightGround = ground(right);
        const elevation = (edge: THREE.Vector3, foot: THREE.Vector3 | null) =>
            foot ? Math.max(0, edge.distanceTo(foot) - 0.07 + settings.curbHeight) : null;
        const leftHeight = elevation(left, leftGround), rightHeight = elevation(right, rightGround);
        groundProfile.push({ distance: s, left: leftHeight, right: rightHeight });
        const rise = Math.max(leftHeight ?? 0, rightHeight ?? 0);
        const { support: style, deck } = span;
        if (previous && previous.style !== style) lastPier = -Infinity;
        const slope = style === "fill" ? Math.min(rise * 0.8, settings.width) : 0;
        let fill: THREE.Vector3[] | null = null;
        if ((style === "fill" || style === "wall") && rise > 0.12 && !hitsLower(s, mid, half + slope + 2)) {
            const toeL = slope ? ground(left.clone().addScaledVector(side, -slope)) : leftGround;
            const toeR = slope ? ground(right.clone().addScaledVector(side, slope)) : rightGround;
            const footL = toeL ?? leftGround, footR = toeR ?? rightGround;
            if (footL && footR && (left.distanceTo(footL) > 0.08 || right.distanceTo(footR) > 0.08)) {
                fill = [left, footL, footR, right];
            }
        }
        if (fill && previous?.fill && previous.style === style) {
            if (s > previous.s + 1e-6) strip(parts.support, previous.fill, fill, s - previous.s);
        } else {
            if (previous?.fill) capFill(previous.fill);
            if (fill && (u > 0 || !settings.closed)) capFill(fill);
        }
        const pierStyle = style === "round" || style === "square" || style === "bent";
        const radius = THREE.MathUtils.clamp(settings.width * 0.07, 0.35, 1.4);
        if (pierStyle && s - lastPier >= THREE.MathUtils.clamp(config.spacing || 12, 3, 60)
            && !settings.jumps?.some(j => Math.min(Math.abs(u-j.start), Math.abs(u-j.end))*length < radius*1.5 + settings.curbHeight)
            && (!settings.closed || u < 1)) {
            const onRamp = settings.jumps?.some(j => u >= j.start - j.launch.run/length && u <= j.end + j.landing.run/length);
            const normal = onRamp ? shoulder(u, 0).sub(left).normalize() : undefined;
            const offsets = style === "bent" ? [-0.64, 0.64] : [0];
            let placed = false;
            for (const offset of offsets) {
                const top = left.clone().lerp(right, (offset + 1) / 2);
                const base = ground(top);
                if (base && top.distanceTo(base) >= 0.22 && !hitsLower(s, top, radius * 1.8 + 1)) {
                    boxOrPier(top, base, radius, style === "round", normal);
                    placed = true;
                }
            }
            if (placed) lastPier = s;
        }
        const rails = span.barriers && (rise > 0.45 || deck || span.overrides.barriers !== undefined ||
            settings.banks?.some(b => u >= b.start && u <= b.end)) ? [left, right].map((base, index) => {
            const top = shoulder(u, index);
            const across = right.clone().sub(left).normalize();
            const normal = top.clone().sub(base).normalize();
            if (!normal.lengthSq()) normal.crossVectors(across, curve.getTangentAt(u)).normalize();
            const edge = top.addScaledVector(across, (index ? -1 : 1) * half * 0.025);
            const outer = edge.clone().addScaledVector(across, index ? 0.18 : -0.18);
            return [edge, edge.clone().addScaledVector(normal, 0.85), outer.clone().addScaledVector(normal, 0.85), outer];
        }) : null;
        if (rails && previous?.rails && s > previous.s + 1e-6) rails.forEach((rail, index) => strip(parts.barrier, previous!.rails![index], rail, s - previous!.s));
        previous = { s, style, fill, rails };
    }

    if (previous?.fill && !settings.closed) capFill(previous.fill);
    road.userData.roadGroundProfile = groundProfile;

    // Merge adjacent intervals of the same cover before making the tube, so
    // edits to supports or guardrails do not create extra portals.
    const covers: { start: number; end: number; tunnel: TunnelStyle; lower?: RoadBridge }[] = [];
    for (const span of spans) {
        if (span.tunnel === "none") continue;
        const last = covers[covers.length - 1];
        if (last && last.end === span.start && last.tunnel === span.tunnel && last.lower === span.lower) last.end = span.end;
        else covers.push({ start: span.start, end: span.end, tunnel: span.tunnel, lower: span.lower });
    }
    if (settings.closed && covers.length > 1) {
        const first = covers[0], last = covers[covers.length - 1];
        if (first.start === 0 && last.end === 1 && first.tunnel === last.tunnel && first.lower === last.lower) {
            last.end += first.end;
            covers.shift();
        }
    }
    for (const cover of covers) {
        const bridge = cover.lower;
        const bankMargin = half * Math.abs(Math.sin(THREE.MathUtils.degToRad(settings.banking)));
        const gap = bridge ? frame(bridge.upper * length).p.y - frame(bridge.lower * length).p.y : Infinity;
        const roof = Math.min(5, gap - settings.curbHeight - bankMargin - 0.4);
        if (roof < 3.5) continue;
        let previousRing: THREE.Vector3[] | null = null;
        let previousOuter: THREE.Vector3[] | null = null;
        const coverLength = (cover.end - cover.start) * length;
        const rings = Math.max(2, Math.min(4096, Math.ceil(coverLength)));
        for (let i = 0; i <= rings; i++) {
            const s = cover.start * length + coverLength * i / rings;
            const { p, side } = frame(s);
            const width = half + 0.7;
            const point = (x: number, y: number) => p.clone().addScaledVector(side, x).add(new THREE.Vector3(0, y, 0));
            const shape = cover.tunnel === "box" ? [point(-width, -0.35), point(-width, roof), point(width, roof), point(width, -0.35)]
                : [point(-width, -0.35), ...Array.from({ length: 13 }, (_, j) => {
                    const angle = Math.PI * j / 12;
                    return point(-width * Math.cos(angle), roof - 0.9 + 0.9 * Math.sin(angle));
                }), point(width, -0.35)];
            const outer = shape.map(v => {
                const offset = v.clone().sub(p);
                return v.clone().addScaledVector(side, offset.dot(side) / width * 0.28)
                    .add(new THREE.Vector3(0, Math.max(0, offset.y) / roof * 0.28, 0));
            });
            if (previousRing && previousOuter) {
                strip(parts.tunnel, previousRing, shape, coverLength / rings);
                strip(parts.tunnel, previousOuter, outer, coverLength / rings);
            } else {
                strip(parts.tunnel, shape, outer, 0.28);
            }
            previousRing = shape;
            previousOuter = outer;
        }
        if (previousRing && previousOuter) strip(parts.tunnel, previousRing, previousOuter, 0.28);
    }

    for (const part of ["support", "tunnel", "barrier"] as const) {
        const geometries = parts[part];
        if (!geometries.length) continue;
        const merged = mergeGeometries(geometries);
        geometries.forEach(geometry => geometry.dispose());
        if (!merged) continue;
        const mesh = new THREE.Mesh(merged, new THREE.MeshStandardMaterial({ side: THREE.DoubleSide, roughness: 0.92 }));
        const surface = config[`${part}Surface`];
        zoneResource(scene, mesh, "base", signal => {
            finish(mesh.material, surface);
            const map = mesh.material.map;
            signal.addEventListener("abort", () => {
                if (mesh.material.map === map) {
                    mesh.material.map = null;
                    mesh.material.needsUpdate = true;
                    map?.dispose();
                }
            }, { once: true });
        });
        const url = config[`${part}Texture`];
        if (url) zoneTexture(scene, mesh, "structure", url, texture => {
            const map = texture.clone();
            mesh.material.map?.dispose();
            mesh.material.map = map;
            mesh.material.color.set(0xffffff);
            mesh.material.needsUpdate = true;
            return () => {
                if (mesh.material.map === map) { mesh.material.map = null; mesh.material.needsUpdate = true; }
                map.dispose();
            };
        });
        mesh.name = `Road ${part}`;
        mesh.userData.roadStructure = part;
        mesh.castShadow = mesh.receiveShadow = true;
        partitionRoad(mesh);
        road.add(mesh);
    }
}
