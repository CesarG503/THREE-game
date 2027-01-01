import * as THREE from 'three';
import type { Pose } from './ActionPose';
import type { Entry } from './Catalog';
import { guide, inFront } from './Grip';

const up = new THREE.Vector3(0, 1, 0);
const clamp = THREE.MathUtils.clamp;

export class FirstPersonHand extends THREE.Group {
  readonly palm = new THREE.Group();
  private sleeve = new THREE.Group();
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
    this.add(this.sleeve, this.palm);
    this.visible = false;
  }
  private mountHand(camera: THREE.PerspectiveCamera, skin: any) {
    if (this.parent !== camera) camera.add(this);
    if (!this.armMeshes.length) {
      for (const outer of [false, true]) {
        const geo = skin.createBoxGeometryWithUVs(4, 12, 4, outer ? 48 : 32, 48);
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
        this.sleeve.add(arm);
        this.armMeshes.push(arm);
      }
    }
    for (const arm of this.armMeshes) arm.material.map = skin.leftArm.material.map;
  }
  hide() {
    this.visible = false;
    this.initialized = false;
  }
  pose(game: any, info: Entry, p: Pose, dt: number, time: number, equip: number, release: number) {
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
    } else if (info.id === 'bow') {
      x -= 0.023 * draw;
      angle = 1.5 + 0.13 * draw;
      tilt = 0.08;
      roll = 0.14 + 0.15 * draw;
    }
    const scale = spear ? 0.56 : sword ? 0.355 : info.id === 'bow' ? 0.376 : tool ? 0.308 : 0.222;
    this.palm.scale.setScalar(scale);
    this.palm.rotation.set(roll, tilt, angle, 'ZYX');
    this.palm.position.set(x, y, z);
    // The skin's -Y end is the hand. Always connect the middle of that palm
    // to an elbow outside the viewport, even at full extension or a narrow FOV.
    const span = frame / size;
    this.line.set(0.44, -span * 1.46, Math.min(0.21, (0.37 * depth) / size)).sub(this.palm.position);
    const length = this.line.length() + 0.024;
    this.line.normalize();
    this.sleeve.quaternion.setFromUnitVectors(up, this.line);
    this.sleeve.rotateY(1.12);
    this.sleeve.position.copy(this.palm.position).addScaledVector(this.line, length / 2 - 0.024);
    this.sleeve.scale.set(0.0305, length / 12, 0.0305);
  }
  dispose() {
    this.removeFromParent();
    for (const arm of this.armMeshes) {
      arm.geometry.dispose();
      arm.material.dispose();
    }
  }
}
