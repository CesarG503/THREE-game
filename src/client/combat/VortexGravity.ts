import type { RigidBody, World } from '@dimforge/rapier3d-compat';
import { vortexField, vortexPoint, type Vortex } from '../../../server/shared/vortex';

// Never change world gravity or persistent body flags. Sample broadphase near
// the field at 12 Hz, then apply a bounded velocity correction once per body.
export class VortexGravity {
  private bodies = new Set<RigidBody>();
  private last = 0;
  private ejected = false;
  update(world: World, v: Vortex, now: number, after: number) {
    if (!world || !v.options.objects || this.ejected || (after < 0 && now - this.last < 80)) return;
    this.ejected = after >= 0;
    if (after > 300) return;
    const dt = Math.min(0.12, (now - this.last) / 1000);
    this.last = now;
    const c = vortexPoint(v, now),
      r = v.radius * (this.ejected ? 1.35 : 1);
    this.bodies.clear();
    world.collidersWithAabbIntersectingAabb(c, { x: r, y: r / 0.55, z: r }, (collider) => {
      if (collider.isSensor()) return true;
      const b = collider.parent();
      if (b?.isDynamic() && b.isEnabled()) this.bodies.add(b);
      return this.bodies.size < 32;
    });
    for (const b of this.bodies) {
      const f = vortexField(v, now, b.translation(), 0, this.ejected);
      if (!f) continue;
      const velocity = b.linvel();
      const w = v.options.objects / 100;
      const k = this.ejected ? 1 : Math.min(1, dt * 4 * f.intensity);
      const mass = b.mass();
      const lift = this.ejected
        ? 0
        : -world.gravity.y *
          dt *
          (1 - v.options.gravity / 100) *
          Math.min(1, 2 * f.intensity) *
          b.gravityScale();
      const drag = this.ejected ? 0 : k;
      const offset = this.ejected ? 1 : dt * 4;
      const cap = this.ejected ? 28 : 4;
      const impulse = (x: number) => mass * Math.max(-cap, Math.min(cap, x * w));
      b.applyImpulse(
        {
          x: impulse(f.x * offset - velocity.x * drag),
          y: impulse(f.y * offset - velocity.y * drag + lift),
          z: impulse(f.z * offset - velocity.z * drag),
        },
        true,
      );
    }
    this.bodies.clear();
  }
}
