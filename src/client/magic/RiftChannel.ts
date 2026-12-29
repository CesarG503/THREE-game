import { basin, triangles } from './RiftBasin';
import type { Pair } from 'polygon-clipping';
import * as T from 'three';
import { riftPoint, riftWidth, riftStart, type RiftCast } from '../../../server/shared/rift';
import { meshCollider } from './RiftGround';

const flow = /*glsl*/ `
uniform float clock;
varying vec2 st;
varying float falls;
void main(){
  float u=st.x, v=st.y;
  float a=sin(u*22.+sin(v*4.-clock*2.))*.5+.5;
  float b=sin(u*68.+sin(v*23.-clock*8.)*.9)*.5+.5;
  float warp=sin(u*6.+cos(v*.75-clock))+.64*sin(u*16.+v*2.1+clock*.8);
  float wave=sin(v*9.+warp*2.1+clock*3.)*.5+.5;
  float curl=sin(v*3.4-clock*1.8+u+3.*sin(u*7.-clock+warp*.4))*.5+.5;
  float froth=smoothstep(.82,.98,curl*.48+b*.14+wave*.38);
  vec3 water=mix(vec3(.009,.09,.13),vec3(.05,.39,.44),wave*.26+curl*.4);
  water+=vec3(.24,.52,.61)*froth;
  if(falls<.5){
    water+=vec3(.14,.26,.32)*pow(wave*curl,7.)+.018*sin(v*1.3+warp);
  }
  if(falls>1.5){
    float r=length(vec2(st.x,st.y*1.5));
    float f=r+.09*warp+.08*sin(27.*u+clock*4.);
    if(f>.98)discard;
    vec3 foam=vec3(.8,.96,1.);
    float k=sin(f*34.-clock*7.)*.5+.5;
    water=mix(water,foam,(1.-smoothstep(.25,.93,f))*(.53+.47*k));
  }else if(falls>.5){
    float jet=sin(v*58.-clock*21.+a*4.)*.5+.5;
    float ribbon=.5+.5*sin(u*34.+warp*.43+sin(clock*2.+v));
    if(abs(u)>.89+.074*ribbon+.046*a || (ribbon<.09 && abs(u)>.49 && v>.21))discard;
    water=mix(vec3(.047,.24,.37),vec3(.8,.98,1.),.05+.37*a+.13*b+.13*jet+.13*ribbon+.53*smoothstep(.64,1.,v));
  }
  gl_FragColor=vec4(water,1.);
  #include <colorspace_fragment>
}`;
type Point = [number, number, number];
function buffer(positions: number[], idx: number[]) {
  const geo = new T.BufferGeometry();
  geo.setAttribute('position', new T.Float32BufferAttribute(positions, 3));
  geo.setIndex(idx);
  return geo;
}
export function makeChannel(g: any, input: RiftCast | RiftCast[], clock: T.IUniform<number>) {
  const cuts = Array.isArray(input) ? input : [input];
  const { walls, water } = basin(g, cuts);
  const terrain = g.proceduralTerrain,
    procedural = terrain.settings.enabled;
  const root = new T.Group();
  root.name = 'RIFT · cauce';
  const e = g.environmentConfig,
    cell = e.customCellSize || 10;
  const grid = e.shapeType === 'custom' ? new Set(e.customGrid) : null;
  const inMap = (x: number, z: number) => {
    if (procedural) {
      const b = terrain.bounds;
      return !b || (x >= b.minX && x <= b.maxX && z >= b.minZ && z <= b.maxZ);
    }
    if (grid) return grid.has(Math.round(x / cell) + ',' + Math.round(z / cell));
    if (e.shapeType === 'circle') return Math.hypot(x, z) <= (e.mapSizeX || 100) / 2;
    return Math.abs(x) <= (e.mapSizeX || 100) / 2 && Math.abs(z) <= (e.mapSizeZ || 100) / 2;
  };
  const land = (x: number, z: number) => {
    if (!procedural) return 0;
    const p = terrain.field.sample(x, z);
    return p.height + p.fracture;
  };
  const pos: number[] = [],
    colors: number[] = [],
    idx: number[] = [];
  const wet: number[] = [],
    uv: number[] = [],
    kind: number[] = [],
    waterIdx: number[] = [];
  function quad(out: number[], ids: number[], corners: Point[], shade: number) {
    const base = out.length / 3;
    for (const pt of corners) {
      out.push(...pt);
      if (out === pos) colors.push(shade * 1.12, shade * 0.85, shade * 0.71);
    }
    ids.push(base, base + 1, base + 2, base, base + 2, base + 3);
  }
  function stream(corners: Point[], v: number, next: number, falls = 0, left = -1, right = 1) {
    quad(wet, waterIdx, corners, 0);
    kind.push(falls, falls, falls, falls);
    uv.push(left, v, right, v, right, next, left, next);
  }
  // Triangulate each horizontal layer once, including holes (intact islands).
  for (const layer of walls) {
    const { top, bottom } = layer;
    for (const floor of layer.floor)
      triangles(floor, (a, b, c) => {
        for (const [x, z] of [a, b, c]) {
          idx.push(pos.length / 3);
          pos.push(x, bottom, z);
          colors.push(0.071, 0.051, 0.046);
        }
      });
    const rows = Math.max(1, Math.ceil((top - bottom) / 1.5));
    for (const polygon of layer.outline)
      for (const ring of polygon) {
        for (let j = 1; j < ring.length; j++) {
          const [x, z] = ring[j - 1],
            dx = ring[j][0] - x,
            dz = ring[j][1] - z;
          const len = Math.hypot(dx, dz);
          if (len < 0.000001) continue;
          const steps = Math.ceil(len / 0.86);
          const at = (i: number, row: number): Point => {
            const t = i / steps,
              f = row / rows;
            const u = x + dx * t,
              v = z + dz * t;
            // Endpoints of adjacent panels and the horizontal seams stay welded.
            const k = Math.sin(u * 8.33 + v * 13.1 + row * 2.46);
            const amp =
              i === 0 || i === steps || !row || row === rows ? 0 : Math.sin(Math.PI * f) * (0.26 + 0.22 * k);
            return [u - (dz * amp) / len, T.MathUtils.lerp(top, bottom, f) + amp * 0.54 * k, v + (dx * amp) / len];
          };
          for (let i = 0; i < steps; i++)
            for (let r = 0; r < rows; r++) {
              const shade =
                0.09 +
                0.15 * Math.exp((top - ((top - bottom) * r) / rows) * 0.23) +
                0.034 * Math.sin(r * 12.14 + x + i * 0.62);
              quad(pos, idx, [at(i, r), at(i + 1, r), at(i + 1, r + 1), at(i, r + 1)], shade);
            }
        }
      }
  }
  // One continuous sheet per connected body. Long terrain faces need extra elevation samples.
  const levels = new Map<RiftCast, number>();
  for (const { poly, level, sources } of water) {
    for (const c of sources) levels.set(c, level);
    const cache = new Map<string, number>();
    const vertex = ([x, z]: Pair) => {
      const key = x + ',' + z;
      let i = cache.get(key);
      if (i === undefined) {
        i = wet.length / 3;
        cache.set(key, i);
        wet.push(x, land(x, z) + level, z);
        uv.push(x * 0.19 + z * 0.04, z * 0.53 - x * 0.17);
        kind.push(0);
      }
      return i;
    };
    function sheet(a: Pair, b: Pair, c: Pair) {
      if (procedural) {
        const length = (p: Pair, q: Pair) => (p[0] - q[0]) ** 2 + (p[1] - q[1]) ** 2;
        const ab = length(a, b),
          bc = length(b, c),
          ca = length(c, a);
        const longest = Math.max(ab, bc, ca);
        if (longest > 6.25) {
          if (longest === bc) [a, b, c] = [b, c, a];
          else if (longest === ca) [a, b, c] = [c, a, b];
          const m: Pair = [(a[0] + b[0]) * 0.5, (a[1] + b[1]) * 0.5];
          sheet(a, m, c);
          sheet(m, b, c);
          return;
        }
      }
      waterIdx.push(vertex(a), vertex(b), vertex(c));
    }
    triangles(poly, sheet);
  }
  const springs: Pair[] = [];
  // Rock ledges are decorative and share one draw, including on flat ground.
  const pieces = new T.InstancedMesh(
    new T.DodecahedronGeometry(1),
    new T.MeshStandardMaterial({ flatShading: true, roughness: 0.96 }),
    cuts.reduce((sum, c) => sum + 2 * Math.ceil(c.length * 1.6), 0),
  );
  const block = new T.Object3D();
  let count = 0;
  // Coincident casts share a single decorative rim. Prefer the wet source.
  const rims = new Map<string, RiftCast>();
  for (const c of cuts) {
    const key = [c.x, c.z, c.dx, c.dz, c.width, c.length].join(',');
    if (!rims.has(key) || levels.has(c)) rims.set(key, c);
  }
  const distinct = [...rims.values()];
  for (const c of distinct) {
    function point(d: number, s: number, h: number): Point {
      const { x, z } = riftPoint(c, d, s);
      return [x, h, z];
    }
    const occupied = (x: number, z: number, pad: number) =>
      distinct.some((other) => {
        if (c === other) return false;
        const d = (x - other.x) * other.dx + (z - other.z) * other.dz - riftStart;
        const side = (z - other.z) * other.dx - (x - other.x) * other.dz;
        return d >= -pad && d <= other.length + pad && Math.abs(side) <= riftWidth(other, d) + pad;
      });
    const sections = Math.ceil(c.length * 1.6);
    const level = levels.get(c);
    let best = Infinity,
      source = -1;
    if (level != null)
      for (let i = 0; i < sections; i++) {
        const d = (i * c.length) / sections;
        const score = Math.abs(d / c.length - 0.53);
        if (
          score < best &&
          d > 2 &&
          d < c.length - 2 &&
          [-2, 0, 2].every((offset) => {
            const lip = riftPoint(c, d + offset, (riftWidth(c, d + offset) + 0.75) * (c.tilt > 0 ? -1 : 1));
            const foot = riftPoint(c, d + offset, 0);
            return (
              inMap(foot.x, foot.z) &&
              inMap(lip.x, lip.z) &&
              !occupied(lip.x, lip.z, 1.15) &&
              springs.every(([x, z]) => (lip.x - x) ** 2 + (lip.z - z) ** 2 > 25)
            );
          })
        ) {
          source = d;
          best = score;
        }
      }
    if (source > 1) {
      const side = c.tilt > 0 ? -1 : 1;
      const spring = riftPoint(c, source, side * riftWidth(c, source));
      springs.push([spring.x, spring.z]);
      const sample = (d: number, t: number) => {
        const w = riftWidth(c, d);
        const throwDistance = Math.min(w * 0.86, 3.5) * (0.83 + 0.17 * Math.cos((d - source) * 1.56));
        const s = side * (w + (procedural ? 0.5 : 0) - Math.sin(t * 1.6) * throwDistance);
        const high = riftPoint(c, d, side * (w + 0.75)),
          low = riftPoint(c, d);
        const top = procedural ? terrain.field.height(high.x, high.z) : 0;
        return point(d, s, T.MathUtils.lerp(top + 0.09, land(low.x, low.z) + level - 0.25, t * t));
      };
      // Rising foam at the foot of the falling sheet. One GPU point batch.
      const pts = [];
      const at = sample(source, 1);
      const landing =
        side * (riftWidth(c, source) + (procedural ? 0.5 : 0) - Math.min(riftWidth(c, source) * 0.86, 3.5));
      const foamAt = (l: number, r: number) => point(source + l, landing + r, at[1] + 0.29);
      if (
        [-2, 2].every((l) =>
          [-1.4, 1.4].every((r) => {
            const [x, , z] = foamAt(l, r);
            return inMap(x, z);
          }),
        )
      )
        stream([foamAt(-2, -1.4), foamAt(2, -1.4), foamAt(2, 1.4), foamAt(-2, 1.4)], -1, 1, 2);
      for (let i = 0; i < 96; i++)
        pts.push(at[0] + Math.sin(i * 13.3) * 1.38, at[1] + 0.36, at[2] + Math.cos(i * 4.9) * 1.38);
      const spray = new T.BufferGeometry();
      spray.setAttribute('position', new T.Float32BufferAttribute(pts, 3));
      root.add(
        new T.Points(
          spray,
          new T.ShaderMaterial({
            uniforms: { clock },
            depthWrite: false,
            transparent: true,
            vertexShader: `uniform float clock;varying float strength;
      void main(){float n=float(gl_VertexID);float t=fract(n*.618+clock*(.73+.19*sin(n)));
        vec3 p=position+vec3(.54*cos(n)*t,4.3*t*(1.-t),.57*sin(n)*t);
        vec4 eye=modelViewMatrix*vec4(p,1.);gl_Position=projectionMatrix*eye;
        strength=(1.-t)*.79;gl_PointSize=clamp((.42+t)*245./max(.2,-eye.z),1.,46.);}`,
            fragmentShader: `varying float strength;void main(){
        float v=1.-smoothstep(.0,.5,length(gl_PointCoord-.5));gl_FragColor=vec4(.78,.96,1.,v*strength);}`,
          }),
        ),
      );
      for (let i = 0; i < 18; i++) {
        const t = i / 18,
          n = (i + 1) / 18,
          left = source - 1.46 - 0.35 * t,
          right = source + 1.46 + 0.45 * t;
        const middle = source + 0.12 * Math.sin(t * 3.14);
        stream([sample(left, t), sample(middle, t), sample(middle, n), sample(left, n)], t, n, 1, -1, 0);
        stream([sample(middle, t), sample(right, t), sample(right, n), sample(middle, n)], t, n, 1, 0, 1);
      }
    }
    // Broken strata sit just inside the lip. Sample once and batch all visible faces.
    for (let i = 0; i < sections; i++)
      for (const side of [-1, 1]) {
        const d = ((i + 0.5) * c.length) / sections;
        if (
          d < 1.4 ||
          c.length - d < 1.4 ||
          (source > 0 && Math.abs(d - source) < 1.8 && side === (c.tilt > 0 ? -1 : 1))
        )
          continue;
        const variation = Math.sin((i + 31 * side) * 3.89 + c.x) * 0.5 + 0.5;
        if (variation < (procedural ? 0.13 : 0.28)) continue;
        const lip = riftPoint(c, d, side * (riftWidth(c, d) - (procedural ? 0.72 : 0.08) + 0.34 * variation));
        if (!inMap(lip.x, lip.z) || occupied(lip.x, lip.z, 1.4)) continue;
        const floor = land(lip.x, lip.z);
        const h = Math.min(c.depth * 0.47, procedural ? 1.7 + variation * 4 : 0.85 + 1.85 * variation);
        block.position.set(lip.x, floor - h * (procedural ? 1 : 0.81) + 0.21 * variation, lip.z);
        block.rotation.set(
          0.26 * Math.sin(i * 2.89),
          Math.atan2(c.dx, c.dz) + 0.3 * variation,
          side * (0.08 + 0.15 * Math.cos(i * 4.35)),
          'YXZ',
        );
        block.scale.set(0.61 + 0.57 * variation, h, 0.72 + Math.cos(i) * 0.33);
        block.updateMatrix();
        pieces.setMatrixAt(count, block.matrix);
        pieces.setColorAt(count++, new T.Color(0x655450).multiplyScalar(0.62 + 0.79 * variation));
      }
  }
  if (count) {
    pieces.count = count;
    pieces.receiveShadow = true;
    root.add(pieces);
  } else {
    pieces.geometry.dispose();
    pieces.material.dispose();
    pieces.dispose();
  }
  let collider: ReturnType<typeof meshCollider>;
  if (pos.length) {
    const geo = buffer(pos, idx);
    geo.setAttribute('color', new T.Float32BufferAttribute(colors, 3));
    geo.computeVertexNormals();
    const rock = new T.Mesh(
      geo,
      new T.MeshStandardMaterial({ vertexColors: true, side: T.DoubleSide, flatShading: true, roughness: 0.97 }),
    );
    rock.receiveShadow = true;
    root.add(rock);
    collider = meshCollider(g, geo);
  }
  if (wet.length) {
    const geo = buffer(wet, waterIdx);
    geo.setAttribute('uv', new T.Float32BufferAttribute(uv, 2));
    geo.setAttribute('fall', new T.Float32BufferAttribute(kind, 1));
    root.add(
      new T.Mesh(
        geo,
        new T.ShaderMaterial({
          side: T.DoubleSide,
          uniforms: { clock },
          vertexShader: `attribute float fall;varying float falls;varying vec2 st;void main(){st=uv;falls=fall;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}`,
          fragmentShader: flow,
        }),
      ),
    );
  }
  root.traverse((m) => {
    m.userData.ignorePlacementRaycast = true;
    m.raycast = () => {};
  });
  g.sceneManager.scene.add(root);
  return () => {
    if (collider?.isValid()) g.world.removeCollider(collider, true);
    root.removeFromParent();
    root.children.forEach((obj: T.Mesh) => {
      if (obj instanceof T.InstancedMesh) obj.dispose();
      obj.geometry.dispose();
      (obj.material as T.Material).dispose();
    });
  };
}
