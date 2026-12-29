import * as T from 'three';
import { riftStart, type RiftCast } from '../../../server/shared/rift';

// Attenuate from the closest point of the travelling fracture, not only the caster.
export function shakeAt(c: RiftCast, p: T.Vector3) {
  const x = p.x - c.x,
    z = p.z - c.z;
  const d = T.MathUtils.clamp(x * c.dx + z * c.dz, 0, c.length + riftStart);
  const distance = Math.hypot(x - c.dx * d, z - c.dz * d, p.y - c.y);
  return c.shake * 0.01 * (1 - T.MathUtils.smoothstep(distance, 0, c.shakeRadius));
}
export class RiftShake {
  power = 0;
  private position = new T.Vector3();
  private orientation = new T.Quaternion();
  private applied = false;
  add(c: RiftCast, p: T.Vector3, weight: number) {
    if (c.shake && weight > 0) this.power = Math.max(this.power, shakeAt(c, p) * weight);
  }
  before(camera: T.Camera, time: number) {
    if (this.power < 0.001 || this.applied) return;
    this.applied = true;
    this.position.copy(camera.position);
    this.orientation.copy(camera.quaternion);
    const a = Math.min(this.power, 1);
    const x = 0.67 * Math.sin(time * 79) + 0.33 * Math.cos(time * 113);
    const y = 0.72 * Math.sin(time * 97) + 0.28 * Math.sin(time * 151);
    camera.translateX(0.042 * x * a);
    camera.translateY(0.064 * y * a);
    camera.rotateX(0.016 * y * a);
    camera.rotateY(0.012 * x * a);
    camera.rotateZ(0.008 * Math.sin(time * 63) * a);
    camera.updateMatrixWorld();
  }
  after(camera: T.Camera) {
    if (!this.applied) return;
    this.applied = false;
    camera.position.copy(this.position);
    camera.quaternion.copy(this.orientation);
    camera.updateMatrixWorld();
  }
}
