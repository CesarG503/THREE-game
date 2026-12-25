import { LiquidFX } from "../weapons/LiquidFX";
import * as THREE from "three";
import { TransformControls } from "three/addons/controls/TransformControls.js";
import { OrbitControls } from "three/addons/controls/OrbitControls.js";
import type { GunItem } from "../items/GunItem";
import { muzzleForward, muzzleOffset, worldMuzzle } from "../weapons/Muzzle";
import { previewReady } from "../weapons/ShotVfx";
import { BallisticRibbon } from "../weapons/BallisticRibbon";

// The marker is a child of the unmodified GLB root. Store asset coordinates,
// but show distances in meters in the panel for fine adjustments.
export class MuzzleEditor {
  readonly marker = new THREE.Object3D();
  readonly gizmo: TransformControls;
  private orbit: OrbitControls;
  private inputs: HTMLInputElement[];
  private request = 0;
  private elapsed = -1;
  private lastTime = 0;
  private start = new THREE.Vector3();
  private direction = new THREE.Vector3();
  private a = new THREE.Vector3();
  private b = new THREE.Vector3();
  private length: number;
  private scale: number;

  constructor(private scene: THREE.Scene, private camera: THREE.PerspectiveCamera,
      canvas: HTMLCanvasElement, private model: THREE.Object3D, private weapon: GunItem,
      private panel: HTMLElement) {
    const size = new THREE.Box3().setFromObject(model, true).getSize(new THREE.Vector3());
    this.length = Math.max(.01, size.x, size.y, size.z);
    this.scale = model.scale.x || 1;
    model.add(this.marker);
    this.gizmo = new TransformControls(camera, canvas);
    this.gizmo.setSpace("local");
    this.gizmo.setSize(1);
    // Three shares a raycaster between TransformControls. Match the editor’s
    // picking layers without changing the raycaster for the map gizmos.
    const mask = this.gizmo.getRaycaster().layers.mask;
    this.gizmo.getHelper().traverse(node => { node.layers.mask |= mask; });
    this.gizmo.attach(this.marker);
    scene.add(this.gizmo.getHelper());
    this.orbit = new OrbitControls(camera, canvas);
    this.orbit.minDistance = this.length * .05;
    this.orbit.maxDistance = this.length * 12;
    this.gizmo.addEventListener("dragging-changed", e => { this.orbit.enabled = !e.value; });
    this.gizmo.addEventListener("objectChange", () => this.commit());
    this.inputs = Array.from(panel.querySelectorAll<HTMLInputElement>("[data-muzzle-axis]"));
    this.inputs.forEach((input, i) => {
      input.onchange = () => {
        this.stop();
        if (Number.isFinite(input.valueAsNumber)) this.marker.position.setComponent(i, input.valueAsNumber / this.scale);
        this.commit();
      };
    });
    panel.querySelector<HTMLButtonElement>("#awc-muzzle-reset")!.onclick = () => {
      this.stop();
      this.placeDefault();
      this.commit();
      this.frame();
    };
    panel.querySelector<HTMLButtonElement>("#awc-muzzle-test")!.onclick = () => this.fire();
    panel.querySelector<HTMLButtonElement>("#awc-muzzle-focus")!.onclick = () => this.frame(true);
    if (weapon.muzzleOffset) this.marker.position.copy(weapon.muzzleOffset);
    else this.placeDefault();
    this.sync();
    this.frame();
  }

  private placeDefault() {
    const fallback = muzzleOffset(this.weapon.modelPath);
    if (fallback) this.marker.position.copy(fallback);
    else this.marker.position.copy(muzzleForward(this.weapon.modelPath)).multiplyScalar(this.length / (2 * this.scale));
  }

  private sync() {
    this.inputs.forEach((input, i) => {
      input.value = (this.marker.position.getComponent(i) * this.scale).toFixed(4);
    });
  }

  private commit() {
    const p = this.marker.position;
    this.weapon.muzzleOffset = { x: p.x, y: p.y, z: p.z };
    this.sync();
  }

  private frame(close = false) {
    const dir = muzzleForward(this.weapon.modelPath);
    const side = new THREE.Vector3().crossVectors(dir, this.camera.up);
    if (close) this.marker.getWorldPosition(this.orbit.target);
    else this.orbit.target.copy(dir).multiplyScalar(.31 * this.length);
    const distance = (close ? .66 : 2.18) * this.length / Math.min(1.8, this.camera.aspect);
    this.camera.position.copy(side).addScaledVector(dir, close ? .85 : .32);
    this.camera.position.y = .17;
    this.camera.position.setLength(distance).add(this.orbit.target);
    this.orbit.update();
  }

  async fire() {
    this.stop();
    const request = this.request;
    await previewReady(this.weapon.shotStyle.flashVfx, this.weapon.shotStyle.flightVfx);
    if (this.request !== request) return;
    this.gizmo.enabled = this.gizmo.getHelper().visible = false;
    this.elapsed = this.lastTime = 0;
    worldMuzzle(this.model, this.marker.position, this.start);
    this.direction.copy(muzzleForward(this.weapon.modelPath)).transformDirection(this.model.matrixWorld);
  }

  private stop() {
    this.request++;
    if (this.elapsed < 0) return;
    this.elapsed = -1;
    LiquidFX.dispose(this.scene);
    this.gizmo.enabled = this.gizmo.getHelper().visible = true;
    const batch = BallisticRibbon.forScene(this.scene);
    batch.beginFrame(4);
    batch.finishFrame();
  }

  update() {
    if (this.elapsed < 0) return;
    const now = performance.now();
    // Slow the sample down so the opening flash and the point of emission
    // remain inspectable. Never register a real projectile in the game world.
    const dt = this.lastTime ? Math.min((now - this.lastTime) / 3000, .035) : 1 / 180;
    this.lastTime = now;
    const batch = BallisticRibbon.forScene(this.scene);
    batch.beginFrame(dt);
    const w = this.weapon;
    const speed = this.length * 5;
    const at = this.elapsed * speed;
    if (this.elapsed < .38) {
      this.a.copy(this.start).addScaledVector(this.direction, at);
      this.b.copy(this.a).addScaledVector(this.direction, dt * speed);
      if (w.projectileType === "liquid") LiquidFX.forScene(this.scene).trace(this.a,this.b,w.liquid,dt);
      batch.trace(this.a, this.b, at, dt, w.shotStyle, w.projectileType === "bullet", w.hasTrajectoryLine, w.hasTracer);
    }
    batch.finishFrame();
    LiquidFX.update(this.scene,dt);
    this.elapsed += dt;
    if (this.elapsed > .52) this.stop();
  }

  dispose() {
    this.request++;
    this.inputs.forEach(input => { input.onchange = null; });
    this.panel.querySelectorAll("button").forEach(button => { button.onclick = null; });
    this.gizmo.detach();
    this.gizmo.getHelper().removeFromParent();
    this.marker.removeFromParent();
    this.gizmo.dispose();
    this.orbit.dispose();
    LiquidFX.dispose(this.scene);
    BallisticRibbon.dispose(this.scene);
  }
}
