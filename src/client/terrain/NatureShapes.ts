import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { rings, valleyShape } from './ValleyFoliage';
import type { ValleyKind } from './ValleyFoliage';
import type { Species } from './TreePrototypes';

export type Shape =
  | ValleyKind
  | Species
  | 'saguaro'
  | 'prickly'
  | 'agave'
  | 'palm'
  | 'bamboo'
  | 'pebble'
  | 'roots'
  | 'reeds'
  | 'lily'
  | 'wheat'
  | 'stalactite'
  | 'crystals'
  | 'basalt'
  | 'litter'
  | 'moss';
const V = THREE.Vector3;
const tau = Math.PI * 2;

// Parallel-transport frames follow a Catmull-Rom spine. Taper each ring independently.
function shoot(points: THREE.Vector3[], radius: number, steps = 7) {
  const curve = new THREE.CatmullRomCurve3(points);
  const tube = new THREE.TubeGeometry(curve, steps, radius, 5, false);
  const p = tube.getAttribute('position'),
    v = new V();
  for (let j = 0; j <= steps; j++) {
    const center = curve.getPointAt(j / steps);
    for (let i = j * 6; i < j * 6 + 6; i++) {
      v.fromBufferAttribute(p, i).lerp(center, (0.94 * j) / steps);
      p.setXYZ(i, v.x, v.y, v.z);
    }
  }
  return tube;
}

export function natureShape(kind: Shape, mid = false) {
  if (!mid && (kind === 'fir' || kind === 'tree' || kind === 'stone' || kind === 'flowers' || kind === 'bush'))
    return valleyShape(kind);
  const parts: THREE.BufferGeometry[] = [];
  const add = (
    source: THREE.BufferGeometry,
    color: number,
    x = 0,
    y = 0,
    z = 0,
    sx = 1,
    sy = 1,
    sz = 1,
    tilt = 0,
    spin = 0,
  ) => {
    const g = source.index ? source.toNonIndexed() : source;
    g.deleteAttribute('uv');
    g.scale(sx, sy, sz).rotateZ(tilt).rotateY(spin).translate(x, y, z);
    g.computeVertexNormals();
    const base = new THREE.Color(color),
      p = g.getAttribute('position'),
      c = new Float32Array(p.count * 3);
    for (let i = 0; i < p.count; i++) {
      const m = 0.78 + 0.16 * Math.min(1, p.getY(i) * 0.58) + 0.08 * Math.sin(Math.floor(i / 3) * 33);
      c.set([base.r * m, base.g * m, base.b * m], i * 3);
    }
    g.setAttribute('color', new THREE.BufferAttribute(c, 3));
    parts.push(g);
  };
  const crown = (c: number, x: number, y: number, z: number, w: number, h: number) =>
    add(new THREE.IcosahedronGeometry(1, mid ? 0 : 1), c, x, y, z, w, h, w, 0.12, x + z);
  switch (kind) {
    case 'saguaro': {
      const stem = (x: number, y: number, height: number, r: number) => {
        add(new THREE.CylinderGeometry(r, r * 0.92, height, mid ? 5 : 10), 0x608050, x, y + height / 2, 0);
        crown(0x719751, x, y + height, 0, r, r);
        if (!mid)
          for (let i = 0; i < 7; i++)
            add(
              new THREE.CylinderGeometry(0.014, 0.018, height, 3),
              0x92ac63,
              x + r * Math.sin((i * tau) / 7),
              y + height / 2,
              r * Math.cos((i * tau) / 7),
            );
      };
      stem(0, -0.14, 2.45, 0.19);
      for (const side of [-1, 1]) {
        const y = 1.02 + side * 0.25;
        add(new THREE.CylinderGeometry(0.115, 0.12, 0.53, 5), 0x62804b, 0.26 * side, y, 0, 1, 1, 1, Math.PI / 2);
        stem(0.485 * side, y - 0.095, 0.8, 0.119);
      }
      if (!mid) crown(0xf67c5e, 0, 2.51, 0, 0.074, 0.1);
      break;
    }
    case 'prickly':
      for (let i = 0; i < (mid ? 3 : 8); i++) {
        const x = [0, -0.24, 0.24, -0.54, 0.49, 0.16, -0.29, 0.7][i]!,
          y = [0.19, 0.56, 0.53, 0.76, 0.84, 0.93, 0.98, 1.14][i]!;
        add(
          new THREE.IcosahedronGeometry(1, mid ? 0 : 1),
          i % 2 ? 0x93a448 : 0x76964e,
          x,
          y,
          0.08 * Math.sin(i),
          0.154,
          0.28,
          0.075,
          -x * 0.92,
          i * 0.33,
        );
        if (i >= 5) crown(0xe05647, x * 1.1, y + 0.264, 0, 0.067, 0.08);
      }
      break;
    case 'agave':
      for (let i = 0; i < (mid ? 5 : 15); i++) {
        const t = i * 2.4,
          r = 0.12 + 0.16 * Math.cos(i * 1.2);
        add(
          new THREE.ConeGeometry(0.083, 0.64, 4),
          i % 3 === 0 ? 0x99ae74 : 0x6d975f,
          r * Math.cos(t),
          0.21,
          -r * Math.sin(t),
          1,
          1,
          0.48,
          -r * 4,
          t,
        );
      }
      break;
    case 'palm':
      add(new THREE.CylinderGeometry(0.105, 0.235, 3.7, mid ? 4 : 8), 0x895c39, -0.25, 1.7, 0, 1, 1, 1, 0.14);
      for (let i = 0; i < (mid ? 6 : 13); i++) {
        const a = i * 2.4;
        const leaf = new THREE.PlaneGeometry(0.58, 2.35, mid ? 1 : 2, mid ? 2 : 22);
        const pos = leaf.getAttribute('position');
        for (let j = 0; j < pos.count; j++) {
          const f = pos.getY(j) / 2.35 + 0.5;
          const edge = pos.getX(j),
            width = 0.07 + Math.sin(f * Math.PI);
          const tooth = !mid && Math.round(f * 22) % 2 ? 0.48 : 1;
          pos.setXYZ(
            j,
            2.35 * f + Math.abs(edge) * 0.33 * width,
            Math.sin(f * 3.0) * 0.54 + ((i % 3) - 0.9) * f - 0.41 * f * f - Math.abs(edge) * 0.35 * width,
            edge * width * tooth,
          );
        }
        add(leaf, i % 2 ? 0x7fa344 : 0x57823b, -0.49, 3.5, 0, 1, 1, 1, 0, a);
        if (!mid && i < 4) crown(0x79532e, -0.49 + 0.15 * Math.cos(a), 3.35, 0.15 * Math.sin(a), 0.115, 0.14);
      }
      break;
    case 'flowers':
      crown(0xeacc5c, 0, 0.27, 0, 0.17, 0.11);
      break;
    case 'bamboo':
      for (let i = 0; i < 3; i++) {
        const angle = i * 2.4,
          x = 0.25 * Math.cos(angle),
          z = 0.26 * Math.sin(angle),
          h = 3.45 + 0.68 * i;
        const stalk = new THREE.CylinderGeometry(0.048, 0.078, h, mid ? 4 : 7);
        add(stalk, i === 1 ? 0x789b37 : 0x548431, x, h * 0.5 - 0.08, z);
        for (let j = 1; j < 9; j++) {
          const y = (h * j) / 9;
          if (!mid) add(new THREE.CylinderGeometry(0.082, 0.075, 0.047, 6), 0xb7be69, x, y, z);
          if (j < 4 || (mid && j % 2 === 0)) continue;
          const spin = angle + j * 2.3;
          for (let k = 0; k < (mid ? 1 : 3); k++) {
            const a = spin + k * 0.46;
            add(
              new THREE.OctahedronGeometry(1),
              k ? 0x749c34 : 0x9db842,
              x + 0.29 * Math.cos(a),
              y + 0.08,
              z - 0.29 * Math.sin(a),
              0.41,
              0.018,
              0.063,
              0.43 - k * 0.29,
              a,
            );
          }
        }
      }
      break;
    case 'roots':
      for (let i = 0; i < (mid ? 3 : 7); i++) {
        const a = (tau * i) / (mid ? 3 : 7),
          r = 1.4 + 0.64 * Math.cos(i * 4);
        const root = shoot(
          [
            new V(0, 1.55, 0),
            new V(0.44, 0.62, 0.12),
            new V(r * 0.69, 0.32, -0.15),
            new V(r, -0.19, 0.19),
            new V(r + 0.6, -0.7, 0),
          ],
          0.31,
          mid ? 3 : 7,
        );
        add(root, i % 2 ? 0x664535 : 0x4f4230, 0, 0, 0, 1, 1, 1, 0, a);
      }
      break;
    case 'acacia':
    case 'cypress':
    case 'autumn':
    case 'tree':
    case 'fir': {
      const flat = kind === 'acacia',
        tall = kind === 'cypress',
        pine = kind === 'fir';
      const h = flat ? 3.58 : tall ? 6.7 : pine ? 5.6 : 4.2;
      add(
        new THREE.CylinderGeometry(0.1, tall ? 0.47 : 0.24, h + 0.6, 7),
        0x614534,
        0,
        h / 2 - 0.26,
        0,
        1,
        1,
        1,
        tall ? 0.09 : 0,
      );
      if (pine) {
        for (let j = 0; j < 4; j++) add(new THREE.ConeGeometry(1.8 - 0.26 * j, 2.95, 7), 0x35724d, 0, 2.5 + j, 0);
        break;
      }
      const count = mid ? 5 : 11;
      for (let i = 0; i < count; i++) {
        const a = i * 2.4,
          r = (1 - i / count) * (flat ? 3.1 : tall ? 2.35 : 1.77);
        const x = r * Math.cos(a),
          z = r * Math.sin(a),
          y = h + ((flat ? 0.36 : 1.47) * i) / count + 0.28 * Math.sin(i * 13);
        if (!mid)
          add(
            shoot(
              [new V(tall ? -0.28 : 0, h * 0.52, 0), new V(x * 0.32, h * 0.77, z * 0.34), new V(x, y, z)],
              tall ? 0.21 : 0.15,
              4,
            ),
            0x6f4532,
          );
        const c =
          kind === 'autumn'
            ? [0xc25220, 0xe17727, 0xf5a333]
            : tall
              ? [0x244333, 0x3d673b, 0x547441]
              : [0x638630, 0x88ad3a, 0xa1c348];
        crown(
          c[Math.floor((3 * i) / count)]!,
          x,
          y,
          z,
          (flat ? 1.95 : 1.32) * (mid ? 1.28 : 1),
          flat ? 0.56 : tall ? 1.78 : 1.15,
        );
      }
      break;
    }
    case 'lily':
      for (let i = 0; i < (mid ? 2 : 4); i++)
        add(
          new THREE.CircleGeometry(0.28, 10, 0.14, 5.94).rotateX(-Math.PI / 2),
          i === 0 ? 0x789839 : 0x446d38,
          Math.cos(i * 2) * 0.4,
          i * 0.009,
          Math.sin(i * 2) * 0.4,
          1,
          1,
          0.8,
          0,
          i,
        );
      for (let i = 0; i < (mid ? 1 : 6); i++)
        add(
          new THREE.OctahedronGeometry(1),
          0xffc1ca,
          0.4 + Math.cos(i) * 0.055,
          0.065,
          Math.sin(i) * 0.055,
          0.067,
          0.1,
          0.037,
          -0.72,
          -i,
        );
      break;
    case 'reeds':
    case 'wheat': {
      const crop = kind === 'wheat';
      for (let i = 0; i < (mid ? 3 : crop ? 8 : 13); i++) {
        const a = i * 2.4,
          r = i % 2 ? 0.18 : 0.09;
        const h = (0.92 + Math.sin(i * 44) * 0.18) * (crop ? 0.92 : 1.42);
        const stem = mid
          ? new THREE.ConeGeometry(0.105, h, 3, 1, true).translate(0, h / 2, 0)
          : crop
            ? new THREE.PlaneGeometry(0.036, h + 0.12).rotateZ(-0.11).translate(0.05, h / 2 - 0.06, 0)
            : shoot([new V(0, -0.16, 0), new V(0.03, h * 0.6, 0), new V(0.21, h, 0)], 0.052, 3);
        add(stem, crop ? 0xbd902c : 0x6a902e, r * Math.cos(a), 0, r * Math.sin(a), 1, 1, 1, 0, -a);
        if (crop || i % 4 === 0)
          add(
            new THREE.OctahedronGeometry(1),
            crop ? 0xf2c75e : 0x86471c,
            Math.cos(a) * (r + (crop ? 0.1 : 0.21)),
            h,
            Math.sin(a) * (r + (crop ? 0.1 : 0.21)),
            mid ? 0.092 : 0.048,
            0.17,
            0.047,
            -0.26,
            -a,
          );
      }
      break;
    }
    case 'crystals':
    case 'basalt':
    case 'stalactite': {
      const crystal = kind === 'crystals',
        ceiling = kind === 'stalactite';
      for (let j = 0; j < (mid ? 2 : 5); j++) {
        const a = j * 2.4,
          r = j ? 0.45 : 0,
          size = j ? 0.48 + 0.22 * Math.cos(4 * j) : 1;
        const geo = crystal
          ? new THREE.CylinderGeometry(0.19, 0.25, 1.23, 6).translate(0, 0.55, 0)
          : rings(
              7,
              [
                [0, -0.24],
                [0.48, -0.21],
                [0.29, 0.43],
                [0.18, 1.1],
                [0.015, 1.86],
                [0, 1.87],
              ],
              71 + j,
            );
        if (crystal) {
          const cap = new THREE.ConeGeometry(0.19, 0.32, 6).translate(0, 1.325, 0);
          add(
            mergeGeometries([geo, cap])!,
            0xffffff,
            r * Math.cos(a),
            -0.08,
            r * Math.sin(a),
            size,
            size,
            size,
            -r,
            -a,
          );
        } else
          add(
            geo,
            ceiling ? 0xae8e68 : 0x393136,
            r * Math.cos(a),
            0,
            r * Math.sin(a),
            size,
            ceiling ? -size : size,
            size,
            -r * 0.45,
            -a,
          );
      }
      break;
    }
    case 'litter':
      for (let j = 1; j < (mid ? 5 : 15); j++)
        add(
          new THREE.OctahedronGeometry(1),
          j % 3 ? 0xe97923 : 0xffc44a,
          Math.sin(53 * j) * 0.58,
          0.036,
          Math.cos(j) * 0.58,
          0.095,
          0.012,
          0.056,
          -0.12,
          j * 2,
        );
      break;
    case 'moss':
    case 'bush':
      crown(0x719041, 0, 0, 0, 0.86, kind === 'moss' ? 0.27 : 0.68);
      break;
    default:
      return valleyShape(kind === 'pebble' ? 'stone' : kind);
  }
  const result = mergeGeometries(parts)!;
  for (const g of parts) g.dispose();
  return result;
}
