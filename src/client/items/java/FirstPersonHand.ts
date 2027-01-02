import * as THREE from 'three';
import type { Pose } from './ActionPose';
import type { BowRig } from './BowRig';
import { guide, inFront } from './Grip';

const up = new THREE.Vector3(0, 1, 0);
const clamp = THREE.MathUtils.clamp;

export class FirstPersonHand extends THREE.Group {
  readonly palm = new THREE.Group();
  private sleeve = new THREE.Group();
  private support = new THREE.Group();
  private fingers = new THREE.Vector3();
  private line = new THREE.Vector3();
  private walking = 0;
  private lastCamera = new THREE.Quaternion();
  private delta = new THREE.Quaternion();
  private sway = new THREE.Vector2();
  private initialized = false;
  private armMeshes: THREE.Mesh<THREE.BufferGeometry, THREE.MeshBasicMaterial>[] = [];

  constructor() {
    super();
    this.name = 'Mano · Java';
    this.support.name = 'Brazo del arco';
    this.add(this.sleeve, this.palm, this.support);
    this.visible = false;
  }
  private mountHand(camera: THREE.PerspectiveCamera, skin: any) {
    if (this.parent !== camera) camera.add(this);
    if (!this.armMeshes.length) {
      for (const sleeve of [this.sleeve, this.support])
        for (const outer of [false, true]) {
          const geo =
            sleeve === this.support
              ? skin.createBoxGeometryWithUVs(4, 12, 4, 40, outer ? 32 : 16)
              : skin.createBoxGeometryWithUVs(4, 12, 4, outer ? 48 : 32, 48);
          const mat = new THREE.MeshBasicMaterial({
            alphaTest: 0.28,
            transparent: true,
            fog: false,
            toneMapped: false,
          });
          inFront(mat);
          const shade = [];
          for (let i = 0; i < geo.attributes.normal.count; i++) {
            const n = geo.attributes.normal;
            const value = 0.77 - 0.2 * n.getX(i) - 0.14 * n.getY(i) + 0.06 * n.getZ(i);
            shade.push(value, value, value);
          }
          geo.setAttribute('color', new THREE.Float32BufferAttribute(shade, 3));
          mat.vertexColors = true;
          const arm = new THREE.Mesh(geo, mat);
          arm.name = outer ? 'Manga' : 'Antebrazo';
          arm.renderOrder = outer ? 9999 : 9998;
          arm.raycast = () => {};
          arm.userData.ignorePlacementRaycast = arm.userData.ignoreRaycast = true;
          arm.scale.setScalar(outer ? 1.036 : 1);
          sleeve.add(arm);
          this.armMeshes.push(arm);
        }
    }
    for (const arm of this.armMeshes) arm.material.map = skin.leftArm.material.map;
  }
  hide() {
    this.visible = false;
    this.initialized = false;
  }
  pose(
    game: any,
    info: { id: string; kind: string },
    p: Pose,
    dt: number,
    time: number,
    equip: number,
    release: number,
    bow?: BowRig,
  ) {
    const cam = game.sceneManager.camera,
      player = game.character;
    if (!cam.parent) game.sceneManager.scene.add(cam);
    this.mountHand(cam, player.polygonModelSkin);
    this.visible = true;
    const keys = game.inputManager?.keys;
    this.walking = THREE.MathUtils.damp(
      this.walking,
      keys && (keys.forward || keys.backward || keys.left || keys.right) ? 1 : 0,
      12,
      dt,
    );
    const phase = time * (player.isRunning ? 13 : 9);
    if (this.initialized) {
      this.delta.copy(this.lastCamera).invert().multiply(cam.quaternion);
      this.sway.x = THREE.MathUtils.damp(
        this.sway.x,
        clamp((this.delta.y / Math.max(dt, 0.001)) * 0.015, -0.038, 0.038),
        14,
        dt,
      );
      this.sway.y = THREE.MathUtils.damp(
        this.sway.y,
        clamp((-this.delta.x / Math.max(dt, 0.001)) * 0.013, -0.03, 0.03),
        14,
        dt,
      );
    } else this.sway.set(0, 0);
    this.lastCamera.copy(cam.quaternion);
    this.initialized = true;
    const depth = Math.max(0.48, cam.near * 3.8);
    const frame = (Math.tan(THREE.MathUtils.degToRad(cam.fov / 2)) * depth) / cam.zoom;
    const size = (frame / 0.35) * Math.min(1, cam.aspect / 1.13);
    this.scale.setScalar(size);
    this.position.set(0, 0, -depth);
    const { wind, drive, follow, kick, bite, chew, lift, draw, thrust, side, guard, dash } = p;
    const archery = info.id === 'bow';
    this.sleeve.visible = !archery || !!bow;
    this.support.visible = !!bow;
    const sword = info.kind === 'sword',
      spade = info.kind === 'shovel',
      hoe = info.kind === 'hoe',
      axe = info.kind === 'axe',
      spear = info.kind === 'spear';
    const tool = !!guide(info.id) || spear;
    const bob = 0.003 * Math.sin(time * 2.8) + 0.011 * this.walking * Math.cos(phase * 2);
    const baseX =
      Math.min(0.26, ((cam.aspect * frame) / size) * 0.55) +
      this.sway.x +
      0.013 * this.walking * Math.sin(phase);
    const baseY = -0.195 + bob + this.sway.y - 0.25 * equip * equip;
    let x = baseX + 0.052 * wind - 0.132 * drive + 0.025 * kick - 0.185 * bite - 0.136 * draw - 0.11 * thrust;
    let y =
      baseY +
      0.113 * wind +
      0.084 * drive +
      0.035 * kick +
      0.105 * bite +
      0.015 * chew +
      0.085 * draw +
      0.053 * lift +
      0.044 * thrust -
      0.046 * release;
    let z =
      0.045 * wind -
      0.082 * drive +
      0.048 * kick +
      0.065 * bite -
      0.129 * thrust +
      0.024 * draw +
      0.047 * release;
    let angle =
      (tool ? 1.22 : 1.62) -
      0.52 * wind +
      1.05 * drive -
      0.31 * kick +
      0.15 * follow +
      0.56 * bite +
      0.11 * chew +
      0.26 * lift;
    let tilt = 0.22 + 0.49 * drive + 0.13 * draw - 0.3 * bite + 0.92 * thrust;
    let roll = -0.24 + 0.15 * wind + 0.35 * draw;
    if (sword) {
      x =
        baseX +
        0.075 * wind * side -
        (side > 0 ? 0.35 : 0.13) * drive -
        0.15 * guard +
        0.03 * kick -
        0.07 * side * follow;
      y = baseY + 0.15 * wind + 0.132 * drive - 0.042 * follow + 0.147 * guard - 0.06 * dash + 0.023 * kick;
      z = 0.04 * wind - 0.068 * drive + 0.04 * kick - 0.045 * guard;
      angle = 2.24 - 1.05 * wind * side + 1.27 * drive * side - 0.26 * kick + 0.65 * guard - 0.94 * dash;
      tilt = 0.23 + 0.34 * drive - 0.22 * guard;
      roll = -0.3 + 0.5 * drive;
    } else if (spade) {
      x -= 0.045 * drive;
      y += 0.09 * follow - 0.043 * wind - 0.022 * (1 - drive);
      z -= 0.048 * drive;
      angle = 1.02 - 0.34 * wind + 1.34 * drive - 0.67 * follow - 0.29 * kick;
      roll += 0.55 * drive;
    } else if (hoe) {
      y -= 0.044 * drive;
      z += 0.095 * follow;
      roll += 0.37;
      angle = 1.32 - 0.55 * wind + 1.12 * drive - 0.24 * kick;
      x += 0.062 * follow;
    } else if (axe) {
      x -= 0.095 * drive;
      roll += 0.45 * drive;
      angle += 0.12 + 0.16 * drive;
    } else if (spear) {
      angle = 1.03 + 1.36 * thrust;
      tilt = 0.65 + 0.58 * thrust;
    } else if (archery) {
      if (bow) {
        // The bow moves toward the sight line as the draw hand approaches the cheek.
        x = -0.161 + 0.045 * draw + this.sway.x - 0.022 * release;
        y = baseY + 0.05 + 0.009 * draw + 0.026 * release;
        z = -0.13 - 0.09 * draw - 0.034 * release;
        angle = 1.16 + 0.13 * draw + 0.075 * release;
        tilt = -0.12 + 0.14 * draw;
        roll = -0.52 - 0.38 * draw + 0.12 * release;
      } else {
        x = baseX + 0.024 - 0.092 * draw + 0.035 * release;
        y = baseY + 0.061 + 0.094 * draw + 0.018 * release;
        z = -0.02 - 0.042 * draw + 0.042 * release;
        angle = 1.22 + 0.34 * draw + 0.11 * release;
        tilt = 0.07;
        roll = -0.44 - 0.23 * draw;
      }
    } else if (info.kind === 'block') {
      x = baseX - 0.013 - 0.057 * p.place;
      y = baseY - 0.026 - 0.045 * p.place;
      z = -0.038 - 0.12 * p.place;
      roll = 0.39 + 0.14 * p.place;
      tilt = -0.91 + 0.18 * p.place;
      angle = -0.045 - 0.12 * p.place;
    }
    const scale = spear
      ? 0.56
      : sword
        ? 0.355
        : archery
          ? bow
            ? 0.545
            : 0.57
          : info.kind === 'block'
            ? 0.19
            : tool
              ? 0.308
              : 0.222;
    this.palm.scale.setScalar(scale);
    this.palm.rotation.set(roll, tilt, angle, 'ZYX');
    this.palm.position.set(x, y, z);
    // The skin's -Y end is the hand. Always connect the middle of that palm
    // to an elbow outside the viewport, even at full extension or a narrow FOV.
    const span = frame / size;
    const elbow = Math.min(0.21, (0.37 * depth) / size);
    if (bow) {
      this.fingers
        .copy(bow.fingers)
        .multiplyScalar(scale)
        .applyQuaternion(this.palm.quaternion)
        .add(this.palm.position);
      this.connect(this.support, this.palm.position, -0.43, -span * 1.43, elbow);
      this.connect(this.sleeve, this.fingers, 0.46 + 0.08 * draw, -span * (1.46 - 0.28 * draw), elbow);
    } else if (!archery) this.connect(this.sleeve, this.palm.position, 0.44, -span * 1.46, elbow);
  }
  private connect(sleeve: THREE.Group, palm: THREE.Vector3, x: number, y: number, z: number) {
    this.line.set(x, y, z).sub(palm);
    const length = this.line.length() + 0.024;
    this.line.normalize();
    sleeve.quaternion.setFromUnitVectors(up, this.line);
    sleeve.rotateY(x > 0 ? 1.12 : -1.12);
    sleeve.position.copy(palm).addScaledVector(this.line, length / 2 - 0.024);
    sleeve.scale.set(0.0305, length / 12, 0.0305);
  }
  dispose() {
    this.removeFromParent();
    for (const arm of this.armMeshes) {
      arm.geometry.dispose();
      arm.material.dispose();
    }
  }
}
