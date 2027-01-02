import * as THREE from 'three';
import { anchor, inFront } from './Grip';
import type { SpriteLibrary } from './Sprite';

const up = new THREE.Vector3(0, 1, 0);
const rest = 8 / Math.SQRT2 / 16;
const pull = 0.39;

// In bow space +X runs along the limbs, +Y points down the arrow. Both
// cameras and the character solve the draw hand from this same nocking point.
export class BowRig {
  readonly group = new THREE.Group();
  private limbs = new THREE.Group();
  private arrow = new THREE.Group();
  private cord = new THREE.BoxGeometry(1, 1, 1);
  private cordMaterial = new THREE.MeshBasicMaterial({ color: 0xc5bba6 });
  private foreground = new THREE.MeshBasicMaterial({
    color: 0xdcd3bd,
    transparent: true,
    fog: false,
    toneMapped: false,
  });
  private strings = [
    new THREE.Mesh(this.cord, this.cordMaterial),
    new THREE.Mesh(this.cord, this.cordMaterial),
  ];
  private direction = new THREE.Vector3();
  readonly nock = new THREE.Vector3();
  readonly fingers = new THREE.Vector3();
  private sprites: { mesh: THREE.Mesh; world: THREE.Material; view: THREE.Material }[] = [];
  private closed = false;

  constructor(art: SpriteLibrary) {
    this.group.name = 'Arco · Procedural';
    this.group.add(this.limbs, this.arrow, ...this.strings);
    inFront(this.foreground);
    this.arrow.rotation.z = Math.PI / 2;
    for (const line of this.strings) this.prepare(line);
    void this.load(art);
  }

  private prepare(mesh: THREE.Mesh) {
    mesh.raycast = () => {};
    mesh.userData.ignorePlacementRaycast = mesh.userData.ignoreRaycast = true;
    mesh.frustumCulled = false;
    mesh.renderOrder = 10000;
  }
  private async load(art: SpriteLibrary) {
    const [bow, arrow] = await Promise.all([art.get('bow', true), art.get('arrow')]);
    if (this.closed || !bow) return;
    for (const part of [bow, arrow]) {
      if (!part) continue;
      const mesh = new THREE.Mesh(part.geometry, part.material);
      this.prepare(mesh);
      if (part === bow) {
        anchor(mesh, bow.grip);
        this.limbs.add(mesh);
      } else {
        mesh.rotation.z = -part.grip.angle;
        mesh.position.x = 0.55;
        this.arrow.scale.set(1.28, 0.62, 1);
        this.arrow.add(mesh);
      }
      this.sprites.push({ mesh, world: part.material, view: part.front });
    }
  }

  pose(first: boolean, drawing: boolean, draw: number, hold: number, recoil: number) {
    const material = first ? this.foreground : this.cordMaterial;
    for (const part of this.sprites) part.mesh.material = first ? part.view : part.world;
    const tension = draw - 0.15 * recoil;
    this.limbs.scale.set(1 - 0.14 * tension, 1 + 0.25 * tension, 1);
    const side = first ? 0.055 : -0.055;
    this.nock.set(0.15, -rest - pull * tension, side);
    this.fingers.set(0.112, -rest - pull * hold - 0.095 * recoil, side);
    this.arrow.position.copy(this.nock);
    this.arrow.position.z = side * 1.35;
    this.arrow.visible = drawing;
    for (const [i, line] of this.strings.entries()) {
      line.material = material;
      const tip = this.direction.set((i ? 1 : -1) * 0.44 * this.limbs.scale.x, -rest * this.limbs.scale.y, 0);
      line.position.lerpVectors(tip, this.nock, 0.5);
      const axis = tip.sub(this.nock);
      line.scale.set(0.018, axis.length() + 0.01, 0.018);
      line.quaternion.setFromUnitVectors(up, axis.normalize());
    }
    this.group.visible = this.sprites.length > 0;
  }
  dispose() {
    this.closed = true;
    this.group.removeFromParent();
    this.cord.dispose();
    this.cordMaterial.dispose();
    this.foreground.dispose();
  }
}
