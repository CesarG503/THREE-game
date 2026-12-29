import R from '@dimforge/rapier3d-compat';
import { HybridFire } from '../effects/HybridFire';
import { buildFire, fireContact, fireGrid, type FireField } from '../../../server/shared/vortexFire';
import type { Vortex } from '../../../server/shared/vortex';

// One fixed-size sweep per impact, after the new trench colliders have settled.
// Horizontal coordinates and the damage envelope are never authored here.
export function fireHeights(g: any, v: Vortex) {
  const { sites } = fireGrid(v);
  const ray = new R.Ray({ x: 0, y: v.landingY + 22, z: 0 }, { x: 0, y: -1, z: 0 });
  const heights: (number | null)[] = [];
  const encode = (y: number) => (Math.abs(y - v.landingY) <= 48 ? Math.round((y - v.landingY) * 10) : null);
  for (const { x, z } of sites) {
    ray.origin.x = x;
    ray.origin.z = z;
    const hit = g.world.castRayAndGetNormal(
      ray,
      70,
      false,
      R.QueryFilterFlags.ONLY_FIXED | R.QueryFilterFlags.EXCLUDE_SENSORS,
    );
    if (!hit || hit.normal.y < 0.35) {
      heights.push(null, null);
      continue;
    }
    const y = ray.origin.y - hit.timeOfImpact;
    const floor = g.rifts.surfaceY(x, z);
    if (y > floor + 0.38) {
      heights.push(null, v.options.fireStructures ? encode(y) : null);
    } else heights.push(encode(y), null);
  }
  return heights;
}

export class GroundFire {
  private fields = new Map<string, FireField>();
  private local = new Set<FireField>();
  private meshes = new Map<string, HybridFire>();
  private cooldowns = new Map<string, number>();
  constructor(private g: any) {}
  preload() {
    HybridFire.preload();
  }
  add(f: FireField) {
    if (this.fields.has(f.id) || !f.cells.length) return;
    this.fields.set(f.id, f);
  }
  sync(list: FireField[]) {
    for (const id of this.fields.keys()) if (!list.some((f) => f.id === id)) this.remove(id);
    list.forEach((f) => this.add(f));
  }
  ignite(v: Vortex, local: boolean) {
    const heights = fireHeights(this.g, v);
    const w = this.g.proceduralTerrain?.weather?.wind.uniform.value;
    const wind = w ? [w.x, w.y] : [0, 0];
    if (local) {
      const f = buildFire(v, heights, wind);
      if (f) {
        this.local.add(f);
        this.add(f);
      }
    } else this.g.networkManager.sendPlayerAction('vortexFire', { id: v.id, heights, wind });
  }
  private remove(id: string) {
    const m = this.meshes.get(id);
    m?.dispose();
    this.meshes.delete(id);
    this.local.delete(this.fields.get(id)!);
    this.fields.delete(id);
  }
  clear() {
    for (const id of this.fields.keys()) this.remove(id);
    this.cooldowns.clear();
  }
  update(now: number) {
    if (!this.fields.size) return;
    const g = this.g;
    for (const [id, f] of this.fields) {
      if (now >= f.end) {
        this.remove(id);
        continue;
      }
      const distance = g.sceneManager.camera.position.distanceTo(f.origin) - f.radius;
      const near = !document.hidden && distance < 105;
      let mesh = this.meshes.get(id);
      if (!mesh && near) {
        mesh = new HybridFire(f);
        this.meshes.set(id, mesh);
        g.sceneManager.scene.add(mesh);
      }
      if (mesh) {
        mesh.visible = near;
        if (near) mesh.update(now, distance);
      }
    }
    if (
      !this.local.size ||
      g.networkManager?.isConnected ||
      document.hidden ||
      g.character.isDead ||
      !g.character.grounded ||
      g.character.noClip
    )
      return;
    const f = fireContact(
      this.local,
      this.cooldowns,
      g.networkManager?.playerId ?? 'self',
      g.character.getPosition(),
      now,
    );
    if (f) g.character.takeDamage(f.damage);
  }
}
