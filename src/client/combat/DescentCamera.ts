import * as T from 'three';
import { blastTime, landingTime, vortexPoint, type Vortex } from '../../../server/shared/vortex';

export const RETURN_MS = 1550;

// Borrow the render camera only during the world pass. Input orientation,
// spectator mode and any camera sequence continue independently underneath.
export class DescentCamera {
  private eye = new T.Vector3();
  private rotation = new T.Quaternion();
  private target = new T.Vector3();
  private frame?: T.PerspectiveCamera;

  apply(camera: T.PerspectiveCamera, v: Vortex, now: number, reduced: boolean) {
    const shot = v.descent!;
    const landing = landingTime(v),
      blast = blastTime(v);
    const t = T.MathUtils.smoothstep(now, v.stamp, landing);
    const dive = T.MathUtils.smoothstep(t, 0.44, 1);
    const after = T.MathUtils.smoothstep(now, blast + 850, blast + RETURN_MS);
    this.eye.copy(camera.position);
    this.rotation.copy(camera.quaternion);
    this.frame = camera;
    const angle = Math.atan2(v.dx, v.dz) + 2.32 + (reduced ? 0 : t * 1.04);
    const scale = shot.scale;
    const explosion = T.MathUtils.smoothstep(now, landing - 360, blast + 390);
    const reach =
      (reduced ? 63 : 39 + 14 * dive + explosion * 25) *
      scale *
      Math.max(1, Math.min(2, 1.5 / camera.aspect));
    const y = reduced ? 14 : 9 + 13 * Math.sin(Math.PI * t) - 3 * dive + explosion * 21;
    const tip = vortexPoint(v, now);
    camera.position.set(
      v.origin.x + Math.sin(angle) * reach,
      v.origin.y + y * scale,
      v.origin.z + Math.cos(angle) * reach,
    );
    const focus = reduced
      ? 24 * scale
      : Math.min(44 * scale, tip.y - v.landingY + (10 + explosion * 4) * scale);
    camera.lookAt(this.target.set(v.origin.x, v.landingY + focus, v.origin.z));
    const weight = T.MathUtils.smoothstep(now, v.stamp, v.stamp + 260) * (1 - after);
    camera.position.lerp(this.eye, 1 - weight);
    camera.quaternion.slerp(this.rotation, 1 - weight);
    camera.updateMatrixWorld();
  }
  restore() {
    if (!this.frame) return;
    this.frame.position.copy(this.eye);
    this.frame.quaternion.copy(this.rotation);
    this.frame.updateMatrixWorld();
    this.frame = undefined;
  }
}
