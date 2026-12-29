import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { weatherRandom } from './DynamicWeather';
import { smooth } from '../terrain/TerrainNoise';
import type { TerrainField } from '../terrain/TerrainField';

// Wind corridors are fixed in world space, so the same rolling bush seen by
// different cameras has the same position, angle and size. No integration.
export class Tumbleweeds {
  private mesh: THREE.InstancedMesh<THREE.BufferGeometry, THREE.MeshStandardMaterial>;
  private dummy = new THREE.Object3D();
  private axis = new THREE.Vector3();
  private tick = -1;
  constructor(group: THREE.Group) {
    const twigs: THREE.BufferGeometry[] = [];
    for (let i = 0; i < 22; i++) {
      const points: THREE.Vector3[] = [];
      for (let j = 0; j < 7; j++) {
        const a = j * 0.68;
        const r = 0.68 + 0.32 * weatherRandom(i, j);
        points.push(new THREE.Vector3(Math.cos(a) * r, Math.sin(a) * r, 0.24 * Math.sin(j * i)));
      }
      const g = new THREE.TubeGeometry(new THREE.CatmullRomCurve3(points), 8, 0.024, 3);
      g.rotateX(i * 2.1).rotateY(i * 1.9);
      twigs.push(g);
    }
    this.mesh = new THREE.InstancedMesh(
      mergeGeometries(twigs)!,
      new THREE.MeshStandardMaterial({ color: 0xaf7239, roughness: 1 }),
      9,
    );
    twigs.forEach((g) => g.dispose());
    this.mesh.name = 'desert-tumbleweeds';
    this.mesh.frustumCulled = false;
    this.mesh.raycast = () => {};
    this.mesh.userData.ignorePlacementRaycast = true;
    group.add(this.mesh);
  }
  update(
    camera: THREE.Vector3,
    field: TerrainField,
    seconds: number,
    direction: number,
    force: number,
    ground: (x: number, z: number) => number | null,
  ) {
    this.mesh.visible = force > 0;
    if (!this.mesh.visible) {
      this.tick = -1;
      return;
    }
    const tick = Math.floor(seconds * 30);
    if (tick === this.tick) return;
    this.tick = tick;
    const a = (direction * Math.PI) / 180,
      dx = Math.cos(a),
      dz = Math.sin(a);
    this.axis.set(dz, 0, -dx);
    const s = field.settings;
    let count = 0;
    for (let i = Math.floor(camera.x / 30) - 1; i <= Math.floor(camera.x / 30) + 1; i++)
      for (let j = Math.floor(camera.z / 30) - 1; j <= Math.floor(camera.z / 30) + 1; j++) {
        const id = Math.imul(i, 15485863) ^ Math.imul(j, 67867967) ^ s.seed;
        const phase = (seconds * (0.086 + 0.046 * weatherRandom(id, 1)) + weatherRandom(id, 2)) % 1;
        const offset = (weatherRandom(id, 3) - 0.5) * 17;
        const travel = (phase - 0.5) * 32;
        const x = (i + 0.5) * 30 + travel * dx - offset * dz,
          z = (j + 0.5) * 30 + travel * dz + offset * dx;
        if (Math.hypot(camera.x - x, camera.z - z) > 34) continue;
        const p = field.sample(x, z);
        const desert = p.regions?.find((r) => r.profile.biome === 'desert')?.weight ?? (s.world.enabled ? 0 : 1);
        if (desert < 0.2 || (s.waterEnabled && p.water > 0.1 && p.height <= s.waterLevel)) continue;
        const y = ground(x, z);
        if (y === null) continue;
        const radius = 0.26 + weatherRandom(id, 4) * 0.28;
        const size = radius * smooth(Math.min(phase, 1 - phase) * 9) * smooth(desert) * force;
        this.dummy.position.set(x, y + size * (0.89 + 0.18 * Math.abs(Math.sin(travel * 2.5))), z);
        this.dummy.quaternion.setFromAxisAngle(this.axis, travel / radius);
        this.dummy.scale.setScalar(size);
        this.dummy.updateMatrix();
        this.mesh.setMatrixAt(count++, this.dummy.matrix);
      }
    this.mesh.count = count;
    this.mesh.instanceMatrix.needsUpdate = true;
  }
  dispose() {
    this.mesh.removeFromParent();
    this.mesh.geometry.dispose();
    this.mesh.material.dispose();
    this.mesh.dispose();
  }
}
