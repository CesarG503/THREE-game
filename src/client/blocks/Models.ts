import { axisBlock } from './Families';
import * as THREE from 'three';
import { Atlas, type Tile } from './Atlas';
import {
  directions,
  sides,
  defaults,
  shortId,
  dimensions,
  template,
  type Side,
  type State,
  type XYZ,
  type Model,
  type TextureRef,
} from './Catalog';
import { resource, Resources } from './Resources';

const V = THREE.Vector3;
const rad = Math.PI / 180;
export type Quad = {
  points: THREE.Vector3[];
  uv: number[][];
  tile: Tile;
  cull?: THREE.Vector3;
  tint: boolean;
  blend: boolean;
};
export type Shape = { faces: Quad[]; boxes: THREE.Box3[]; full: boolean; opaque: boolean };
export function matches(when: any, state: State, depth = 0): boolean {
  if (!when) return true;
  if (depth > 12) return false;
  return Object.entries(when).every(([key, v]) => {
    if (key === 'OR' || key === 'AND')
      return (
        Array.isArray(v) &&
        (key === 'OR'
          ? v.some((sub) => matches(sub, state, depth + 1))
          : v.every((sub) => matches(sub, state, depth + 1)))
      );
    const str = String(v);
    return str.replace(/^!/, '').split('|').includes(state[key]!) !== str.startsWith('!');
  });
}
function choose(value: any, seed: number) {
  if (!Array.isArray(value)) return value;
  const options = value.slice(0, 256);
  const weight = (v: any) => Math.max(1, Number(v?.weight) || 1);
  let choice = seed * options.reduce((sum, v) => sum + weight(v), 0);
  return options.find((v) => (choice -= weight(v)) < 0) || options[0];
}
export function resolveParts(def: any, state: State, seed = 0): any[] {
  if (def?.variants) {
    const entries = Object.entries(def.variants);
    const entry =
      entries.find(([k]) => k && matches(Object.fromEntries(k.split(',').map((p) => p.split('='))), state)) ??
      entries.find(([key]) => !key) ??
      entries[0];
    return [choose(entry?.[1], seed)].filter(Boolean);
  }
  if (Array.isArray(def?.multipart))
    return def.multipart
      .slice(0, 64)
      .filter((p: any) => matches(p.when, state))
      .map((p: any) => choose(p.apply, seed))
      .filter(Boolean);
  return [];
}
function resolveTexture(name: TextureRef, textures: Record<string, TextureRef>) {
  for (let i = 0; i < 24 && typeof name === 'string' && name.startsWith('#'); i++)
    name = textures[name.slice(1)]!;
  if (typeof name === 'object' && typeof name?.sprite === 'string') return name;
  return {
    sprite: typeof name === 'string' && !name.startsWith('#') ? name : 'missing',
    force_translucent: false,
  };
}
// Local texture axes, ordered right then down, with Java's origin at the top left.
const basis: Record<Side, [XYZ, XYZ]> = {
  north: [
    [-1, 0, 0],
    [0, -1, 0],
  ],
  south: [
    [1, 0, 0],
    [0, -1, 0],
  ],
  west: [
    [0, 0, 1],
    [0, -1, 0],
  ],
  east: [
    [0, 0, -1],
    [0, -1, 0],
  ],
  up: [
    [1, 0, 0],
    [0, 0, 1],
  ],
  down: [
    [1, 0, 0],
    [0, 0, -1],
  ],
};
function coords(side: Side, lo: THREE.Vector3, hi: THREE.Vector3) {
  const normal = new V(...directions[side]);
  const delta = hi.clone().sub(lo);
  const center = lo.clone().add(hi).add(normal.multiply(delta)).multiplyScalar(0.5);
  const [u, v] = basis[side].map((axis) => new V(...axis).multiply(delta).multiplyScalar(0.5)) as [
    THREE.Vector3,
    THREE.Vector3,
  ];
  const points = [
    center.clone().sub(u).sub(v),
    center.clone().sub(u).add(v),
    center.clone().add(u).add(v),
    center.clone().add(u).sub(v),
  ];
  const uv = ([a, b, c]: XYZ, p: THREE.Vector3) => a * p.x + b * p.y + c * p.z + (a + b + c < 0 ? 16 : 0);
  return {
    points,
    uv: [
      uv(basis[side][0], points[0]!),
      uv(basis[side][1], points[0]!),
      uv(basis[side][0], points[2]!),
      uv(basis[side][1], points[2]!),
    ],
  };
}
function lockTurns(side: Side, rot: THREE.Quaternion) {
  const normal = new V(...directions[side]).applyQuaternion(rot).round();
  const target = sides.find((s) => normal.equals(new V(...directions[s])));
  if (!target) return 0;
  const u = new V(...basis[side][0]).applyQuaternion(rot);
  return Math.round(
    Math.atan2(u.dot(new V(...basis[target][1])), u.dot(new V(...basis[target][0]))) / (Math.PI / 2),
  );
}
function rotateElement(r: any) {
  const m = new THREE.Matrix4();
  if (!r) return m;
  const p = Array.isArray(r.origin) ? new V().fromArray(r.origin) : new V(8, 8, 8);
  const angle = (Number(r.angle) || 0) * rad;
  const axis = ['x', 'y', 'z'].indexOf(r.axis);
  const angles = new V(Number(r.x) || 0, Number(r.y) || 0, Number(r.z) || 0).multiplyScalar(rad);
  if (axis >= 0) angles.setComponent(axis, angle);
  const scale = new V(1, 1, 1);
  if (r.rescale && axis >= 0)
    scale.setScalar(1 / Math.max(0.5, Math.abs(Math.cos(angle)))).setComponent(axis, 1);
  return m
    .makeTranslation(p)
    .multiply(new THREE.Matrix4().makeRotationFromEuler(new THREE.Euler(angles.x, angles.y, angles.z, 'ZYX')))
    .scale(scale)
    .multiply(new THREE.Matrix4().makeTranslation(-p.x, -p.y, -p.z));
}
export class Models {
  atlas: Atlas;
  private cache = new Map<string, Promise<Shape>>();
  constructor(public resources: Resources) {
    this.atlas = new Atlas(resources);
  }
  private async model(name: string, state: State, seen = new Set<string>()): Promise<Model> {
    if (typeof name !== 'string' || seen.has(name) || seen.size > 20) return {};
    seen.add(name);
    // A vanilla rail sprite cannot replace Simplista's split model textures.
    if (
      shortId(name) === 'block/rail' &&
      this.resources.files.has(resource('block/rail', 'textures')) &&
      !this.resources.files.has(resource(name, 'models'))
    )
      return template(name, state);
    const model = await this.resources.json(resource(name, 'models'));
    if (!model)
      return template(
        name,
        state,
        this.resources.has(
          resource(
            'entity/bed/' +
              shortId(name)
                .replace(/^block\//, '')
                .replace(/_bed$/, ''),
            'textures',
          ),
        ),
      );
    const parent = model.parent ? await this.model(model.parent, state, seen) : {};
    return {
      elements: model.elements ?? parent.elements,
      textures: { ...parent.textures, ...model.textures },
    };
  }
  async get(name: string, properties: State = {}, seed = 0, singleCell = false) {
    const id = shortId(name),
      state = { ...defaults(id), ...properties };
    const ref = resource(name, 'blockstates');
    const def = await this.resources.json(ref);
    const parts = [];
    const size = singleCell ? { y: 1, z: 1 } : dimensions(id);
    for (let i = 0; i < size.y * size.z; i++) {
      const local = { ...state };
      if (size.y === 2) local.half = i ? 'upper' : 'lower';
      if (size.z === 2) local.part = i ? 'foot' : 'head';
      const selected = resolveParts(def, local, seed);
      if (!selected.length) {
        let model = 'block/' + id;
        if (name.includes(':')) model = name.replace(':', ':block/');
        if (id.endsWith('_rail') && local.powered === 'true') model += '_on';
        if (id.endsWith('_door'))
          model +=
            '_' +
            (local.half === 'upper' ? 'top' : 'bottom') +
            (local.hinge === 'right' ? '_right' : '_left') +
            (state.open === 'true' ? '_open' : '');
        if (id.endsWith('_trapdoor'))
          model += state.open === 'true' ? '_open' : state.half === 'top' ? '_top' : '_bottom';
        if (
          !this.resources.has(resource(model, 'models')) &&
          (id.endsWith('_door') || id.endsWith('_trapdoor'))
        )
          model = 'block/' + id;
        const axis = local.axis;
        const direction = ['north', 'east', 'south', 'west'].indexOf(local.facing!);
        const turn = direction < 0 ? 0 : direction * 90;
        let y = turn,
          x = 0;
        if (id.endsWith('_stairs')) y = turn - 90;
        if (id.endsWith('_door'))
          y = turn - 90 + (local.open === 'true' ? (local.hinge === 'right' ? -90 : 90) : 0);
        if (id.endsWith('_sign') && properties.rotation) y = 180 + 22.5 * Number(properties.rotation);
        // Wall fixtures in the templates have their backing plane at local -Z.
        if (
          id.endsWith('_wall_sign') ||
          id.endsWith('_wall_hanging_sign') ||
          local.mount === 'wall' ||
          id === 'ladder' ||
          id.endsWith('wall_torch') ||
          local.face === 'wall' ||
          id === 'tripwire_hook'
        )
          y = turn + 180;
        if (axisBlock(id) || id.endsWith('chain')) {
          x = axis === 'y' ? 0 : 90;
          y = axis === 'x' ? 90 : 0;
        }
        if (id === 'nether_portal') y = axis === 'z' ? 90 : 0;
        if (id.endsWith('rail')) y = local.shape === 'east_west' ? 90 : 0;
        if (
          id === 'end_rod' ||
          id === 'lightning_rod' ||
          id === 'pointed_dripstone' ||
          id === 'amethyst_cluster' ||
          id.endsWith('_amethyst_bud')
        ) {
          const face = properties.vertical_direction || properties.facing || 'up';
          x = face === 'up' ? 0 : face === 'down' ? 180 : 90;
        }
        selected.push({ model, x, y });
      }
      for (const part of selected) parts.push({ part, local, i });
    }
    const key = JSON.stringify([name, state, singleCell, parts.map((p) => p.part)]);
    if (!this.cache.has(key)) this.cache.set(key, this.bake(id, parts, size));
    return this.cache.get(key)!;
  }
  private async bake(
    id: string,
    parts: { part: any; local: State; i: number }[],
    size: { y: number; z: number },
  ): Promise<Shape> {
    const faces: Quad[] = [],
      boxes: THREE.Box3[] = [];
    const blend = /(glass|ice|slime_block|honey_block|nether_portal)/.test(id) || id === 'water';
    let full = false;
    const pending: Promise<void>[] = [];
    for (const { part, local, i } of parts) {
      const model = await this.model(part.model, local);
      if (!Array.isArray(model.elements)) continue;
      const rot = new THREE.Quaternion().setFromEuler(
        new THREE.Euler(-(Number(part.x) || 0) * rad, -(Number(part.y) || 0) * rad, 0, 'YXZ'),
      );
      const offset = new V(0, size.y === 2 ? i - 0.5 : 0, size.z === 2 ? i - 0.5 : 0);
      for (const element of model.elements) {
        if (boxes.length >= 512 || pending.length >= 3072) break;
        if (!Array.isArray(element?.from) || !Array.isArray(element.to) || !element.faces) continue;
        const lo = new V().fromArray(element.from),
          hi = new V().fromArray(element.to);
        if (![...lo, ...hi].every((n) => Number.isFinite(n) && Math.abs(n) <= 128)) continue;
        const transform = rotateElement(element.rotation);
        const point = (p: THREE.Vector3) =>
          p
            .applyMatrix4(transform)
            .subScalar(8)
            .multiplyScalar(1 / 16)
            .applyQuaternion(rot)
            .add(offset);
        const bounds = new THREE.Box3();
        for (const side of sides) {
          const face = element.faces[side];
          if (!face) continue;
          const plane = coords(side, lo, hi);
          const points = plane.points.map(point);
          points.forEach((p) => bounds.expandByPoint(p));
          const [a, b, c, d] = (
            Array.isArray(face.uv) && face.uv.length === 4 && face.uv.every(Number.isFinite)
              ? face.uv
              : plane.uv
          ) as [number, number, number, number];
          const turns =
            Math.round((Number(face.rotation) || 0) / 90) - (part.uvlock ? lockTurns(side, rot) : 0);
          const corners = [
            [a, b],
            [a, d],
            [c, d],
            [c, b],
          ];
          const uv = corners.map((_, n) => corners[(((n + turns) % 4) + 4) % 4]!);
          const cull =
            face.cullface && sides.includes(face.cullface)
              ? new V(...directions[face.cullface]).applyQuaternion(rot).round()
              : undefined;
          const texture = resolveTexture(face.texture, model.textures || {});
          pending.push(
            this.atlas.tile(texture.sprite).then((tile) => {
              faces.push({
                points,
                uv,
                cull,
                tile,
                tint: (face.tintindex ?? -1) >= 0,
                blend: blend || tile.translucent || !!texture.force_translucent,
              });
            }),
          );
        }
        if (!bounds.isEmpty()) boxes.push(bounds);
        if (
          !element.rotation &&
          lo.equals(new V()) &&
          hi.equals(new V(16, 16, 16)) &&
          sides.every((s) => !!element.faces[s])
        )
          full = true;
      }
    }
    await Promise.all(pending);
    if (!faces.length) throw Error('Modelo sin caras: ' + id);
    const opaque = full && !id.endsWith('_leaves') && faces.every((f) => !f.blend && !f.tile.cutout);
    return { faces, boxes, full, opaque };
  }
}
