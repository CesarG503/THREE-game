import * as T from 'three';
import { BARRAGE } from '../../../server/shared/sword';
import { EnergyBladeFlyingSlashVFX } from './vendor/azure-blade-barrage.js';

// Silhouettes of the eight flying swords, including guard, grip and ridge.
// One draw for the whole volley. The exported effect supplies the wakes,
// ground cuts, anticipation and explosions.
function blades() {
  const positions: number[] = [],
    colors: number[] = [];
  const point = (x: number, y: number, z: number, color: number) => {
    positions.push(x, y, z);
    const c = new T.Color(color);
    colors.push(c.r, c.g, c.b);
  };
  function diamond(
    x: number,
    y: number,
    z: number,
    rx: number,
    ry: number,
    rz: number,
    tip: number,
    edge: number,
  ) {
    const points = [
      [x - rx, y, z],
      [x, y + ry, z],
      [x + rx, y, z],
      [x, y - ry, z],
    ];
    for (let j = 0; j < 4; j++) {
      const a = points[j]!,
        b = points[(j + 1) % 4]!;
      for (const sign of [-1, 1]) {
        point(a[0]!, a[1]!, z, j % 2 ? edge : tip);
        point(b[0]!, b[1]!, z, j % 2 ? edge : tip);
        point(x, y, z + sign * rz, tip);
      }
    }
  }
  diamond(0, 0, 0.28, 0.125, 0.045, 1.03, 0xefffff, 0x008bff);
  diamond(0, 0, -0.53, 0.36, 0.055, 0.12, 0x78ecff, 0x1455ff);
  diamond(0, 0, -0.71, 0.045, 0.045, 0.24, 0x005aff, 0xffdf9b);
  diamond(0, 0, -0.93, 0.085, 0.085, 0.1, 0xbaecff, 0x1665ff);
  const geo = new T.BufferGeometry();
  geo.setAttribute('position', new T.Float32BufferAttribute(positions, 3));
  geo.setAttribute('color', new T.Float32BufferAttribute(colors, 3));
  const mesh = new T.InstancedMesh(
    geo,
    new T.MeshBasicMaterial({ vertexColors: true, side: T.DoubleSide, toneMapped: false }),
    BARRAGE.count,
  );
  mesh.frustumCulled = false;
  mesh.instanceMatrix.setUsage(T.DynamicDrawUsage);
  return mesh;
}
export default function barrage() {
  const group = new T.Group(),
    swords = blades(),
    o = new T.Object3D();
  const fx = new EnergyBladeFlyingSlashVFX({
    quality: 'low',
    duration: 2.4,
    origin: new T.Vector3(),
    target: new T.Vector3(0, 0, BARRAGE.range),
    params: {
      slashCount: BARRAGE.count,
      stagger: BARRAGE.spacing / 2400,
      shardDensity: 0.55,
      scale: 0.72,
      glow: 0.78,
      wakeLength: 0.48,
      impactForce: 0.76,
    },
  });
  // The original black strokes extend behind a close third-person camera.
  fx.inkLinesMesh.visible = false;
  group.add(fx.root, swords);
  return {
    group,
    reset() {
      fx.trigger();
    },
    setTime(s: number) {
      fx.setProgress(s / 2.4);
      let count = 0;
      for (let i = 0; i < BARRAGE.count; i++) {
        const age = s * 1000 - BARRAGE.start - i * BARRAGE.spacing;
        if (age < -400 || age > BARRAGE.flight) continue;
        const t = Math.max(0, age / BARRAGE.flight);
        const side = i % 2 ? 1 : -1;
        const arc = 0.38 + Math.floor(i / 2) * 0.55;
        const h = 1.45 * Math.sin(arc);
        const x = side * (0.75 + Math.cos(arc) * 0.65);
        const open = T.MathUtils.smoothstep(age, -400, -90);
        o.position.set(x * (1 - 0.72 * t), 1.2 + h * (1 - t), 0.85 + BARRAGE.range * t);
        o.rotation.set(h / BARRAGE.range, -x / BARRAGE.range, side * (arc + t * 2));
        o.scale.setScalar(open * (1 - T.MathUtils.smoothstep(t, 0.88, 1)));
        o.updateMatrix();
        swords.setMatrixAt(count++, o.matrix);
      }
      swords.count = count;
      swords.instanceMatrix.needsUpdate = true;
    },
    dispose() {
      swords.dispose();
      swords.geometry.dispose();
      swords.material.dispose();
      fx.dispose();
    },
  };
}
