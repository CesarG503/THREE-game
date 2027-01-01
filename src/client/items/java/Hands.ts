import * as THREE from 'three';
import { foldLimb, PIXEL, solveLimb } from '../../character/emotes/EmotePose';
import { actionPose, type Pose, type Motion } from './ActionPose';
import { FirstPersonHand } from './FirstPersonHand';
import { guide } from './Grip';
import type { JavaItem } from './JavaItem';
import type { SpriteLibrary } from './Sprite';
export type { Motion } from './ActionPose';

const skinPalm = { a: 4 * PIXEL, b: 4.9 * PIXEL };
const polyPalm = { a: 0.35, b: 0.29 };

export class Hands {
  private view = new FirstPersonHand();
  private held = new THREE.Group();
  private display = new THREE.Group();
  private time = 0;
  private lift = 0;
  private id = '';
  private library?: SpriteLibrary;
  private item?: JavaItem;
  private zoom?: number;
  private previous?: Motion;
  private released = 1;
  private readonly target = new THREE.Vector3();
  private readonly local = new THREE.Vector3();
  private readonly scale = new THREE.Vector3();
  private readonly wrist = new THREE.Quaternion();
  private readonly hidden = new Set<THREE.Object3D>();
  private posed?: THREE.Object3D;
  private base = new THREE.Quaternion();
  private applied = new THREE.Quaternion();
  constructor(
    private player: any,
    private game?: any,
  ) {
    this.held.name = 'Mano · Java (personaje)';
    this.display.rotation.y = -Math.PI / 2;
    this.held.add(this.display);
  }
  private showArms() {
    for (const part of this.hidden) part.visible = true;
    this.hidden.clear();
  }
  private setZoom(active: boolean) {
    if (!this.game) return;
    const camera = this.game.sceneManager.camera;
    if (active && this.zoom === undefined) {
      this.zoom = camera.zoom;
      camera.zoom = this.zoom! * 3;
      camera.updateProjectionMatrix();
    }
    if (!active && this.zoom !== undefined) {
      camera.zoom = this.zoom;
      this.zoom = undefined;
      camera.updateProjectionMatrix();
    }
  }
  private restoreArm() {
    if (this.posed?.quaternion.equals(this.applied)) this.posed.quaternion.copy(this.base);
    this.posed = undefined;
  }
  private detach() {
    this.restoreArm();
    this.held.removeFromParent();
    const skin = this.player.polygonModelSkin;
    if (skin?.javaSwordGrip === this.held) skin.javaSwordGrip = undefined;
  }
  private load(item: JavaItem, art: SpriteLibrary, action: Motion | undefined, t: number) {
    const id =
      action === 'draw'
        ? 'bow_pulling_' + Math.min(2, Math.floor(t * 3))
        : action === 'cast'
          ? 'fishing_rod_cast'
          : item.entry.kind === 'spear' &&
              art.resources.has('minecraft/textures/item/' + item.key + '_in_hand.png')
            ? item.key + '_in_hand'
            : item.key;
    if (this.id === id && this.library === art) return;
    if (this.library !== art || this.item !== item) {
      this.display.clear();
      this.view.palm.clear();
    }
    this.id = id;
    this.library = art;
    if (id === 'bow') for (let n = 0; n < 3; n++) void art.get('bow_pulling_' + n);
    void art.show(this.display, id, false, true);
    void art.show(this.view.palm, id, true, true);
  }
  update(
    dt: number,
    item: JavaItem | undefined,
    art: SpriteLibrary,
    action?: Motion,
    t = 0,
    point?: THREE.Vector3,
  ) {
    const g = this.game,
      player = this.player,
      skin = player.polygonModelSkin;
    const first = !!g?.cameraController.isFirstPerson;
    const hide =
      player.isDead ||
      g?.observerCamera?.active ||
      g?.deathManager?.isDeathCameraActive ||
      g?.actorStudio?.active;
    if (this.hidden.size && (!item || hide || !first || player.currentType !== 'skin')) this.showArms();
    this.setZoom(!!item && !hide && action === 'look');
    if (!item || !skin || hide) {
      this.view.hide();
      this.detach();
      this.item = undefined;
      this.previous = undefined;
      return;
    }
    this.load(item, art, action, t);
    if (this.item !== item) {
      this.lift = 1;
      this.released = 1;
      this.item = item;
    } else if (this.previous === 'draw' && action !== 'draw') this.released = 0;
    this.previous = action;
    this.released += dt;
    this.lift = Math.max(0, this.lift - 4.6 * dt);
    this.time += dt;
    const release = Math.exp(-this.released * 13) * Math.sin(this.released * 32);
    const p = actionPose(action, t, !!point, item.blade ? skin.motion?.attack : undefined);
    if (first) {
      this.detach();
      if (player.currentType === 'skin')
        for (const part of [skin.leftArmGroup, skin.rightArmGroup]) {
          if (part?.visible) {
            this.hidden.add(part);
            part.visible = false;
          }
        }
      if (action === 'look') this.view.hide();
      else this.view.pose(g, item.entry, p, dt, this.time, this.lift, release);
    } else {
      this.view.hide();
      this.poseAvatar(item, skin, p, point, release);
    }
  }
  private poseAvatar(item: JavaItem, skin: any, p: Pose, point: THREE.Vector3 | undefined, release: number) {
    const player = this.player;
    const poly = player.currentType === 'polygon' ? player.polygonModel : null;
    const glb = player.currentType === 'glb' ? player.glbModel : null;
    const arm = glb ? (glb.swordHand ?? glb.model) : (poly?.polyLeftArm ?? skin.leftArmGroup);
    if (!arm?.parent) {
      this.detach();
      return;
    }
    if (this.held.parent !== arm) {
      this.detach();
      arm.add(this.held);
    }
    const info = item.entry,
      tool = !!guide(item.key);
    const { wind, drive, follow, kick, bite, chew, thrust, draw, lift } = p;
    const spear = info.kind === 'spear',
      spade = info.kind === 'shovel',
      hoe = info.kind === 'hoe',
      axe = info.kind === 'axe';
    this.display.scale.setScalar(spear ? 1.28 : item.blade ? 0.94 : tool ? 0.77 : 0.41);
    this.held.scale.setScalar(1);
    skin.javaSwordGrip = item.blade ? this.held : undefined;
    this.restoreArm();
    const lengths = poly ? polyPalm : skinPalm;
    let bend = skin.motion?.frame?.bends.elbowR ?? 0;
    if (glb) {
      const scale = Math.max(0.0001, Math.abs(arm.getWorldScale(this.scale).x));
      if (glb.swordHand) this.held.position.set(0, 0, 0);
      else this.held.position.set(-0.4 + 0.25 * bite, 1 + 0.36 * bite + 0.18 * wind, 0.35 + 0.16 * thrust);
      this.held.position.divideScalar(scale);
      this.held.scale.divideScalar(scale);
    } else {
      if (!item.blade && !skin.emotePlayer?.active) {
        this.posed = arm;
        this.base.copy(arm.quaternion);
        const bob = Math.sin(this.time * 2.7) * 0.009;
        const reach = lengths.a + lengths.b;
        // Solve the centre of the palm, not the bottom edge of the sleeve.
        this.target.set(
          -0.055 - 0.12 * wind + 0.12 * draw,
          -0.34 +
            bob +
            0.33 * wind +
            0.12 * drive +
            0.17 * lift +
            0.23 * draw +
            0.18 * thrust +
            0.04 * kick -
            0.07 * release,
          0.31 + 0.19 * drive + 0.12 * lift + 0.22 * thrust - 0.11 * wind - 0.06 * draw,
        );
        if (spade) {
          this.target.y += 0.17 * follow - 0.13 * wind - 0.058 * (1 - drive);
          this.target.z += 0.045 * (1 - drive);
        }
        if (hoe) {
          this.target.z += 0.054 * (1 - drive) - 0.17 * follow;
          this.target.x -= 0.053 * (1 - drive);
        }
        if (axe) this.target.x += 0.19 * drive - 0.043 * (1 - drive);
        this.target.multiplyScalar(reach / 0.5).add(arm.position);
        if (point && drive > 0) {
          const local = arm.parent.worldToLocal(this.local.copy(point)).sub(arm.position);
          local.z = Math.max(0.04, local.z);
          local
            .normalize()
            .multiplyScalar(reach * 0.985)
            .add(arm.position);
          this.target.lerp(local, drive * (spade ? 0.8 : 0.66));
        }
        if (bite > 0) {
          const mouth = this.local.set(-0.063, 0.012 + 0.019 * chew, 0.331 + 0.017 * chew);
          if (poly) mouth.add(arm.position).add(new THREE.Vector3(0.33, 0.12, 0));
          else arm.parent.worldToLocal(skin.headGroup.localToWorld(mouth));
          this.target.lerp(mouth, bite);
        }
        const pose = solveLimb(arm, true, this.target, lengths);
        arm.rotation.copy(pose.rotation);
        this.applied.copy(arm.quaternion);
        bend = pose.amount;
        if (poly) poly.poseHand(bend);
        else {
          foldLimb(skin.leftArm, -bend);
          foldLimb(skin.leftArmGroup.children[1], -bend);
        }
      }
      this.held.position.set(0, -lengths.a - lengths.b * Math.cos(bend), lengths.b * Math.sin(bend));
    }
    // BladeCombat layers its original joint rotations over this palm, including
    // guard, dash, attack chains and roll compensation.
    if (item.blade) {
      this.held.rotation.set(-bend, 0, 0);
      return;
    }
    let pitch =
      (tool ? -0.96 : -1.28) -
      0.65 * wind +
      1.16 * drive -
      0.27 * kick +
      0.14 * follow -
      0.33 * bite -
      0.12 * chew +
      0.29 * lift;
    let yaw = -0.29 + 0.22 * drive + 0.25 * bite;
    let roll = 0.86 + 0.13 * wind - 0.31 * drive + 0.39 * bite;
    if (spade) {
      pitch += 0.27 + 0.14 * drive - 0.64 * follow;
      roll += 0.24 - 0.79 * drive;
    }
    if (hoe) {
      pitch += 0.11 + 0.18 * drive + 0.31 * follow;
      roll -= 0.43;
    }
    if (axe) {
      yaw += 0.65 * drive;
      roll -= 0.27 + 0.27 * drive;
    }
    if (spear) pitch = -0.76 + 0.82 * thrust;
    if (item.key === 'bow') {
      pitch = -1.35;
      roll = 0.38;
      yaw = 0.1;
    }
    if (point && drive > 0 && !glb && tool && !spear) {
      // Steer the working end toward the hit without stretching the wrist.
      const aim = arm.parent
        .worldToLocal(this.local.copy(point))
        .sub(arm.position)
        .sub(this.target.copy(this.held.position).applyQuaternion(arm.quaternion));
      if (aim.lengthSq() > 0.001) {
        const toward = -Math.atan2(aim.y, Math.hypot(aim.x, aim.z));
        pitch += THREE.MathUtils.clamp(toward - pitch, -0.9, 0.9) * drive * 0.85;
        yaw +=
          THREE.MathUtils.clamp(Math.atan2(aim.x, Math.max(aim.z, 0.06)) - yaw, -0.55, 0.55) * drive * 0.74;
      }
    }
    this.held.rotation.set(pitch, yaw, roll, 'YXZ');
    if (!glb) this.held.quaternion.premultiply(this.wrist.copy(arm.quaternion).invert());
  }
  dispose() {
    this.setZoom(false);
    this.showArms();
    this.detach();
    this.view.dispose();
  }
}
