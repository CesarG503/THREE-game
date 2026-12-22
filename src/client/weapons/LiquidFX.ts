import * as THREE from "three";
import type RAPIER from "@dimforge/rapier3d-compat";
import type { ShotLiquid } from "../../../server/shared/shotLiquid";
import { PaintSurface, surfaceContact } from "./PaintSurface";

const capacity = 1024;
const axis = new THREE.Vector3(0, 1, 0);
function dropGeometry() {
  const shape = new THREE.CapsuleGeometry(1, 4, 2, 8);
  shape.scale(1, 1 / 3, 1);
  return shape;
}

class Drop {
  p = new THREE.Vector3();
  v = new THREE.Vector3();
  q = new THREE.Quaternion();
  color = new THREE.Color();
  radius = 0;
  length = 0;
  age = 0;
  life = 0;
  gravity = 0;
}

// One physical shot per pulse, one instanced draw for every visible stream.
// Droplets are cosmetic and never generate contacts, damage or further drops.
export class LiquidFX {
  private static scenes = new WeakMap<THREE.Scene, LiquidFX>();
  static forScene(scene: THREE.Scene) {
    let fx = this.scenes.get(scene);
    if (!fx) {
      fx = new LiquidFX(scene);
      this.scenes.set(scene, fx);
    }
    return fx;
  }
  static update(scene: THREE.Scene, dt: number) {
    this.scenes.get(scene)?.update(dt);
  }
  static dispose(scene: THREE.Scene) {
    const fx = this.scenes.get(scene);
    if (!fx) return;
    this.scenes.delete(scene);
    fx.paint?.dispose();
    fx.mesh.removeFromParent();
    fx.mesh.geometry.dispose();
    fx.mesh.material.dispose();
    fx.mesh.dispose();
  }

  private paint?: PaintSurface;
  private readonly mesh = new THREE.InstancedMesh(
    dropGeometry(),
    new THREE.MeshStandardMaterial({ roughness: 0.16, metalness: 0.08, emissive: 0xffffff, emissiveIntensity: 0.04 }),
    capacity,
  );
  private readonly drops: Drop[] = [];
  private count = 0;
  private replace = 0;
  private readonly dir = new THREE.Vector3();
  private readonly scale = new THREE.Vector3();
  private readonly matrix = new THREE.Matrix4();
  private readonly color = new THREE.Color();

  private constructor(private scene: THREE.Scene) {
    this.mesh.name = "Liquid jet";
    this.mesh.count = 0;
    this.mesh.visible = false;
    this.mesh.frustumCulled = false;
    this.mesh.raycast = () => {};
    this.mesh.userData.ignoreRaycast = true;
    this.mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    scene.add(this.mesh);
  }

  private take(p: THREE.Vector3, r: number, life: number) {
    const i = this.count < capacity ? this.count++ : this.replace++ % capacity;
    const d = (this.drops[i] ??= new Drop());
    d.p.copy(p);
    d.v.set(0, 0, 0);
    d.q.identity();
    d.color.copy(this.color);
    d.radius = d.length = r;
    d.age = d.gravity = 0;
    d.life = life;
    return d;
  }

  trace(a: THREE.Vector3, b: THREE.Vector3, paint: ShotLiquid, dt: number, previewScale = 1) {
    const length = this.dir.subVectors(b, a).length();
    if (length < 1e-5) return;
    this.dir.divideScalar(length);
    this.color.set(paint.color);
    const r = paint.width * 0.5 * previewScale * (0.8 + 0.02 * paint.flow);
    const life = previewScale * (paint.continuous ? Math.min(0.28, 1 / paint.flow + 0.055) : 0.13);
    const core = this.take(a, r, life);
    core.p.lerp(b, 0.5);
    core.q.setFromUnitVectors(axis, this.dir);
    core.length = length * 0.5 + r;
    if (Math.random() < 0.26) this.take(b, r * 1.12, life);
    const mist = Math.min(5, Math.floor(Math.random() + dt * paint.flow * paint.spread * 14));
    for (let i = 0; i < mist; i++) {
      const d = this.take(a, r * (0.22 + Math.random() * 0.55), life + 0.08);
      d.p.lerp(b, Math.random());
      d.v.randomDirection().multiplyScalar(paint.spread * (1 + Math.random() * 2));
      d.gravity = 7;
    }
  }

  splash(
    collider: RAPIER.Collider,
    center: THREE.Vector3,
    incoming: THREE.Vector3,
    paint: ShotLiquid,
    animate: boolean,
  ) {
    const hit = surfaceContact(collider, center, incoming);
    if (!hit) return;
    (this.paint ??= new PaintSurface(this.scene)).stamp(collider, hit.point, hit.normal, paint);
    if (!animate) return;
    this.color.set(paint.color);
    for (let i = 0; i < Math.round(19 * paint.splatter); i++) {
      const d = this.take(
        hit.point,
        Math.min(0.085, paint.radius * 0.08) * (0.3 + Math.random()),
        0.14 + Math.random() * 0.23,
      );
      d.v.randomDirection();
      d.v
        .addScaledVector(hit.normal, Math.random() * 0.65 + 0.18 - d.v.dot(hit.normal))
        .multiplyScalar(1 + Math.random() * 3);
      d.gravity = 12;
    }
  }

  private update(dt: number) {
    this.paint?.update(dt);
    for (let i = 0; i < this.count; i++) {
      const d = this.drops[i];
      if (d.age >= d.life) {
        this.drops[i] = this.drops[--this.count];
        this.drops[this.count] = d;
        i--;
        continue;
      }
      const fade = 1 - Math.pow(d.age / d.life, 3);
      this.scale.set(d.radius * fade, d.length * fade, d.radius * fade);
      this.mesh.setMatrixAt(i, this.matrix.compose(d.p, d.q, this.scale));
      this.mesh.setColorAt(i, d.color);
      d.p.addScaledVector(d.v, dt);
      d.v.y -= d.gravity * dt;
      d.age += dt;
    }
    this.mesh.visible = this.count > 0;
    this.mesh.count = this.count;
    if (!this.count) return;
    for (const attr of [this.mesh.instanceMatrix, this.mesh.instanceColor!]) {
      attr.clearUpdateRanges();
      attr.addUpdateRange(0, this.count * attr.itemSize);
      attr.needsUpdate = true;
    }
  }
}
