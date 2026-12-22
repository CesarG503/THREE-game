import { teamColor } from "../../../server/shared/PaintGrid";
import { LiquidFX } from "../weapons/LiquidFX";
import * as THREE from "three";
import type { GunItem } from "../items/GunItem";
import { BallisticRibbon } from "../weapons/BallisticRibbon";
import { displacement, dropScale, flightLife, flightSpeed } from "../weapons/Ballistics";

// A side-on sample in the existing weapon renderer. The graph shows the
// numerical scale; this view fits the arc to the panel to inspect the shader.
export class ShotPreview {
  private scene = new THREE.Scene();
  private camera = new THREE.PerspectiveCamera(45, 1, 0.01, 100);
  private a = new THREE.Vector3();
  private b = new THREE.Vector3();
  private gravity = new THREE.Vector3();
  private velocity = new THREE.Vector3();
  private progress = 0;
  private distance = 0;
  private lastFrame = 0;

  constructor() {
    const key = new THREE.DirectionalLight(0xffffff,2.4);
    key.position.set(-1,3,2);
    this.scene.add(new THREE.HemisphereLight(0xffffff,0xcad6ff,1.8),key);
  }

  reset() {
    LiquidFX.dispose(this.scene);
    this.progress = this.distance = this.lastFrame = 0;
    const batch = BallisticRibbon.forScene(this.scene);
    batch.beginFrame(4);
    batch.finishFrame();
  }

  render(renderer: THREE.WebGLRenderer, weapon: GunItem, aspect: number, gravityY: number, profile?: unknown) {
    const now = performance.now() / 1000;
    const dt = this.lastFrame ? Math.min(now - this.lastFrame, 0.08) : 1 / 60;
    this.lastFrame = now;
    this.camera.aspect = aspect;
    this.camera.position.z = Math.max(5, 8.5 / aspect);
    this.camera.updateProjectionMatrix();

    const batch = BallisticRibbon.forScene(this.scene);
    batch.beginFrame(dt);
    if (this.progress < 1) {
      const speed = flightSpeed(weapon.projectileType, weapon.shotSpeed);
      const flight = Math.min(flightLife, 100 / Math.max(speed, 1));
      this.gravity.set(0, gravityY * dropScale(weapon.bulletDrop), 0);
      this.velocity.set(speed, 0, 0);
      const scale = 6 / Math.max(1, speed * flight, Math.abs(this.gravity.y) * flight * flight);
      const start = this.progress * flight;
      const end = Math.min(1, this.progress + dt) * flight;
      const x = -speed * flight * scale / 2;
      const y = -this.gravity.y * flight * flight * scale / 4;
      displacement(this.a, this.velocity, this.gravity, start).multiplyScalar(scale);
      displacement(this.b, this.velocity, this.gravity, end).multiplyScalar(scale);
      this.a.x += x; this.a.y += y;
      this.b.x += x; this.b.y += y;
      if (weapon.projectileType === "liquid") {
        const ink = weapon.liquid;
        const paint=ink.useRoleColor ? {...ink,color:teamColor(profile)} : ink;
        const fx=LiquidFX.forScene(this.scene);
        fx.trace(this.a,this.b,paint,dt,2);
        if(this.progress+dt>=1)fx.burst(this.b,new THREE.Vector3(-1,0,0),paint);
      }
      batch.trace(this.a, this.b, this.distance, dt, weapon.shotStyle, weapon.projectileType === "bullet",
        weapon.hasTrajectoryLine, weapon.hasTracer);
      this.distance += this.a.distanceTo(this.b);
    }
    this.progress += dt;
    if (this.progress > 1.45) this.progress = this.distance = 0;
    batch.finishFrame();
    LiquidFX.update(this.scene,dt);
    renderer.render(this.scene, this.camera);
  }
}
