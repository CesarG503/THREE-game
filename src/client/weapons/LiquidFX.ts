import type { PaintSystem } from "../paint/PaintSystem";
import type { Projectile } from "./Projectile";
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
  bead = false;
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
  private readonly beads = new THREE.InstancedBufferAttribute(new Float32Array(capacity), 1).setUsage(
    THREE.DynamicDrawUsage,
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
    this.mesh.geometry.setAttribute("inkBead", this.beads);
    // Fold both rounded capsule ends into a single tapered bead on the GPU.
    // The stream keeps its cylindrical middle in the same instanced draw.
    this.mesh.material.onBeforeCompile = (shader) => {
      shader.vertexShader =
        "attribute float inkBead;\n" +
        shader.vertexShader
          .replace(
            "#include <beginnormal_vertex>",
            `
        #include <beginnormal_vertex>
        vec3 beadPosition=vec3(position.x,position.y*3.0-sign(position.y)*2.0,position.z);
        if(inkBead>.5)objectNormal=normalize(beadPosition+vec3(0.,-.18,0.));`,
          )
          .replace(
            "#include <begin_vertex>",
            `
        #include <begin_vertex>
        if(inkBead>.5){
          transformed=beadPosition;
          transformed.xz*=1.0+.26*beadPosition.y;
        }`,
          );
    };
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
    d.bead = false;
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
      d.bead = true;
      d.v.randomDirection().multiplyScalar(paint.spread * (1 + Math.random() * 2));
      d.gravity = 7;
    }
  }

  stamp(collider: RAPIER.Collider, point: THREE.Vector3, normal: THREE.Vector3, paint: ShotLiquid) {
    (this.paint ??= new PaintSurface(this.scene)).stamp(collider, point, normal, paint);
  }

  splash(
    collider: RAPIER.Collider,
    center: THREE.Vector3,
    incoming: THREE.Vector3,
    paint: ShotLiquid,
    animate: boolean,
    system?: PaintSystem,
    projectile?: Projectile,
  ) {
    const hit = surfaceContact(collider, center, incoming);
    if (!hit) return;
    if (system && projectile) system.contact(projectile, collider, hit.point, hit.normal);
    else this.stamp(collider, hit.point, hit.normal, paint);
    if (!animate) return;
    this.burst(hit.point, hit.normal, paint);
  }

  burst(point: THREE.Vector3, normal: THREE.Vector3, paint: ShotLiquid) {
    this.color.set(paint.color);
    const tangent = new THREE.Vector3()
      .crossVectors(Math.abs(normal.y) < 0.95 ? axis : this.dir.set(1, 0, 0), normal)
      .normalize();
    const bitangent = new THREE.Vector3().crossVectors(normal, tangent);
    const phase = Math.random() * Math.PI * 2;
    for (let i = 0; i < paint.droplets; i++) {
      const angle = phase + i * 2.39996;
      const mass = Math.random() ** 2;
      const speed = paint.splashPower * (1.9 + 3.45 * Math.random()) * (1 - 0.24 * mass);
      const lift = paint.splashPower * (1.1 + Math.random() * 2.9);
      const d = this.take(
        point,
        paint.dropSize * Math.min(0.072, paint.radius * 0.082) * (0.32 + 0.83 * mass),
        Math.min(0.8, normal.y > 0.9 ? lift / 7 : 0.27 + Math.random() * 0.27),
      );
      d.bead = true;
      d.v
        .copy(tangent)
        .multiplyScalar(Math.cos(angle) * speed)
        .addScaledVector(bitangent, Math.sin(angle) * speed)
        .addScaledVector(normal, lift);
      d.p.addScaledVector(normal, d.radius);
      d.gravity = 14;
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
      if (d.bead) {
        // Elongate along velocity at launch and round off near the apex.
        const stretch = 1 + Math.min(1.75, d.v.length() * 0.32) * Math.exp(-d.age * 6);
        const width = (d.radius * fade) / Math.sqrt(stretch);
        d.q.setFromUnitVectors(axis, this.dir.copy(d.v).normalize());
        this.scale.set(width, d.radius * fade * stretch, width);
      } else this.scale.set(d.radius * fade, d.length * fade, d.radius * fade);
      this.beads.setX(i, d.bead ? 1 : 0);
      this.mesh.setMatrixAt(i, this.matrix.compose(d.p, d.q, this.scale));
      this.mesh.setColorAt(i, d.color);
      d.p.addScaledVector(d.v, dt);
      d.v.y -= d.gravity * dt;
      d.age += dt;
    }
    this.mesh.visible = this.count > 0;
    this.mesh.count = this.count;
    if (!this.count) return;
    for (const attr of [this.mesh.instanceMatrix, this.mesh.instanceColor!, this.beads]) {
      attr.clearUpdateRanges();
      attr.addUpdateRange(0, this.count * attr.itemSize);
      attr.needsUpdate = true;
    }
  }
}
