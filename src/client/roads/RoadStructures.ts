import * as THREE from "three";
import { mergeGeometries } from "three/addons/utils/BufferGeometryUtils.js";
import { createRoadCurve, evaluateRoadHeight } from "./RoadPathPlanner";
import type { RoadTrackSettings } from "./RoadTrackData";

export type SupportStyle = "none" | "fill" | "wall" | "square" | "round" | "bent";
export type StructureSurface = "concrete" | "stone" | "earth" | "steel";
export interface RoadStructureSettings {
    support: SupportStyle;
    approach: SupportStyle;
    deck: SupportStyle;
    tunnel: "none" | "arch" | "box";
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

type Part = "support" | "tunnel" | "barrier";
const palette: Record<StructureSurface, [number, number, number]> = {
    concrete: [156, 153, 145], stone: [116, 109, 101], earth: [132, 99, 70], steel: [112, 129, 139]
};

function finish(surface: StructureSurface, url?: string) {
    const material = new THREE.MeshStandardMaterial({ side: THREE.DoubleSide, roughness: 0.92 });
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
    if (url && typeof Image !== "undefined") {
        const loader = new THREE.TextureLoader();
        let disposed = false;
        material.addEventListener("dispose", () => { disposed = true; });
        loader.load(url, texture => {
            if (disposed) { texture.dispose(); return; }
            texture.wrapS = texture.wrapT = THREE.RepeatWrapping;
            texture.colorSpace = THREE.SRGBColorSpace;
            material.map?.dispose();
            material.map = texture;
            material.color.set(0xffffff);
            material.needsUpdate = true;
        }, undefined, () => { /* Keep the built-in texture if the asset is unavailable. */ });
    }
    return material;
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

export function buildRoadStructures(road: THREE.Mesh, settings: RoadTrackSettings, terrain: THREE.Object3D | null, center: { x: number; y: number; z: number }) {
    clearRoadStructures(road);
    delete road.userData.roadGroundProfile;
    const config = { ...defaultRoadStructures, ...settings.structures };
    if (!settings.structures || settings.points.length < 2) return;
    if (config.support === "none" && config.approach === "none" && config.deck === "none" && config.tunnel === "none" && !config.barriers) return;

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
    const ray = new THREE.Raycaster();
    const down = new THREE.Vector3(0, -1, 0);
    const ground = (p: THREE.Vector3) => {
        const world = p.clone().applyMatrix4(road.matrixWorld);
        ray.set(world.clone().add(new THREE.Vector3(0, 0.02, 0)), down);
        const hit = terrain ? ray.intersectObject(terrain, true)[0] : undefined;
        return hit ? hit.point.addScaledVector(down, 0.07).applyMatrix4(inverse) : null;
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
        const bank = THREE.MathUtils.degToRad(settings.banking || 0);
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

    const boxOrPier = (top: THREE.Vector3, base: THREE.Vector3, radius: number, round: boolean) => {
        const direction = top.clone().sub(base);
        const height = direction.length();
        if (height < 0.22) return;
        const primitive = round ? new THREE.CylinderGeometry(radius, radius * 1.2, height, 12)
            : new THREE.BoxGeometry(radius * 2, height, radius * 2);
        primitive.applyQuaternion(new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), direction.normalize()));
        primitive.translate(...base.clone().lerp(top, 0.5).toArray());
        parts.support.push(primitive.toNonIndexed());
        primitive.dispose();
    };

    // Use the actual tessellated road shoulders, including banking and grade.
    const positions = road.geometry.getAttribute("position");
    const intervals = Math.max(1, positions.count / 4 - 1);
    let previous: { s: number; style: SupportStyle; fill: THREE.Vector3[] | null; rails: THREE.Vector3[][] | null } | null = null;
    const capFill = (section: THREE.Vector3[]) => {
        const [left, toeL, toeR, right] = section;
        strip(parts.support, [left, toeL], [right, toeR], left.distanceTo(right));
    };
    let lastPier = -Infinity;
    const groundProfile: { distance: number; left: number | null; right: number | null }[] = [];
    for (let i = 0; i <= intervals; i++) {
        const s = i * length / intervals;
        const left = new THREE.Vector3().fromBufferAttribute(positions, i * 4 + 2);
        const right = new THREE.Vector3().fromBufferAttribute(positions, i * 4 + 3);
        const mid = left.clone().lerp(right, 0.5);
        const side = right.clone().sub(left).setY(0).normalize();
        const leftGround = ground(left), rightGround = ground(right);
        const elevation = (edge: THREE.Vector3, foot: THREE.Vector3 | null) =>
            foot ? Math.max(0, edge.distanceTo(foot) - 0.07 + settings.curbHeight) : null;
        const leftHeight = elevation(left, leftGround), rightHeight = elevation(right, rightGround);
        groundProfile.push({ distance: s, left: leftHeight, right: rightHeight });
        const rise = Math.max(leftHeight ?? 0, rightHeight ?? 0);
        const crossing = bridges.find(b => distance(s, b.upper * length) <= b.plateau + b.ramp);
        const deck = crossing && distance(s, crossing.upper * length) <= crossing.plateau;
        const style = deck ? config.deck : crossing ? config.approach : config.support;
        const slope = style === "fill" ? Math.min(rise * 0.8, settings.width) : 0;
        let fill: THREE.Vector3[] | null = null;
        if ((style === "fill" || style === "wall") && rise > 0.12 && !hitsLower(s, mid, half + slope + 2)) {
            const toeL = slope ? ground(left.clone().addScaledVector(side, -slope)) : leftGround;
            const toeR = slope ? ground(right.clone().addScaledVector(side, slope)) : rightGround;
            if (toeL && toeR) fill = [left, toeL, toeR, right];
        }
        if (fill && previous?.fill && previous.style === style) {
            strip(parts.support, previous.fill, fill, s - previous.s);
        } else {
            if (previous?.fill) capFill(previous.fill);
            if (fill && (i !== 0 || !settings.closed)) capFill(fill);
        }
        const pierStyle = style === "round" || style === "square" || style === "bent";
        const radius = THREE.MathUtils.clamp(settings.width * 0.07, 0.35, 1.4);
        if (pierStyle && rise > 0.35 && s - lastPier >= THREE.MathUtils.clamp(config.spacing || 12, 3, 60)
            && (!settings.closed || i < intervals)) {
            const offsets = style === "bent" ? [-0.64, 0.64] : [0];
            let placed = false;
            for (const offset of offsets) {
                const top = left.clone().lerp(right, (offset + 1) / 2);
                const base = ground(top);
                if (base && !hitsLower(s, top, radius * 1.8 + 1)) {
                    boxOrPier(top, base, radius, style === "round");
                    placed = true;
                }
            }
            if (placed) lastPier = s;
        }
        const rails = config.barriers && (rise > 0.45 || deck) ? [left, right].map((shoulder, index) => {
            const edge = shoulder.clone().lerp(mid, 0.025).add(new THREE.Vector3(0, settings.curbHeight, 0));
            const outer = edge.clone().addScaledVector(side, index ? 0.18 : -0.18);
            return [edge, edge.clone().add(new THREE.Vector3(0, 0.85, 0)), outer.clone().add(new THREE.Vector3(0, 0.85, 0)), outer];
        }) : null;
        if (rails && previous?.rails) rails.forEach((rail, index) => strip(parts.barrier, previous!.rails![index], rail, s - previous!.s));
        previous = { s, style, fill, rails };
    }

    if (previous?.fill && !settings.closed) capFill(previous.fill);
    road.userData.roadGroundProfile = groundProfile;

    if (config.tunnel !== "none") for (const bridge of bridges) {
        const span = Math.min(bridge.plateau, length * 0.12);
        const upper = frame(bridge.upper * length).p;
        const lower = frame(bridge.lower * length).p;
        const roof = Math.min(5, upper.y - lower.y - settings.curbHeight - half * Math.abs(Math.sin(THREE.MathUtils.degToRad(settings.banking))) - 0.4);
        if (roof < 3.5) continue;
        let previousRing: THREE.Vector3[] | null = null;
        let previousOuter: THREE.Vector3[] | null = null;
        const rings = Math.max(2, Math.ceil(span * 2));
        for (let i = 0; i <= rings; i++) {
            const s = bridge.lower * length + (2 * i / rings - 1) * span;
            if (!settings.closed && (s < 0 || s > length)) continue;
            const { p, side } = frame(s);
            const width = half + 0.7;
            const point = (x: number, y: number) => p.clone().addScaledVector(side, x).add(new THREE.Vector3(0, y, 0));
            const shape = config.tunnel === "box" ? [point(-width, -0.35), point(-width, roof), point(width, roof), point(width, -0.35)]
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
                strip(parts.tunnel, previousRing, shape, span * 2 / rings);
                strip(parts.tunnel, previousOuter, outer, span * 2 / rings);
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
        const mesh = new THREE.Mesh(merged, finish(config[`${part}Surface`], config[`${part}Texture`]));
        mesh.name = `Road ${part}`;
        mesh.userData.roadStructure = part;
        mesh.castShadow = mesh.receiveShadow = true;
        road.add(mesh);
    }
}
