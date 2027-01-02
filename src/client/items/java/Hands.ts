import * as THREE from 'three';
import { foldLimb, PIXEL, solveLimb } from '../../character/emotes/EmotePose';
import { actionPose, type Pose, type Motion } from './ActionPose';
import { FirstPersonHand } from './FirstPersonHand';
import { guide } from './Grip';
import { BlockMiniature, type HandBlock } from './HandBlock';
import type { GLBEmoteRig } from '../../character/emotes/GLBEmoteRig';
import type { Models } from '../../blocks/Models';
import { BowRig } from './BowRig';
import type { JavaItem } from './JavaItem';
import type { SpriteLibrary } from './Sprite';
export type { Motion } from './ActionPose';

const skinPalm = { a: 4 * PIXEL, b: 4.9 * PIXEL };
const polyPalm = { a: 0.35, b: 0.29 };

const blockEntry = { kind: 'block', id: 'java_block' };
const vertical = new THREE.Vector3(0, 1, 0);
// Restore only our own layer. A fresh animation frame may already have
// overwritten it by the time the avatar swaps items or cameras.
class JointLayer {
  private node?: THREE.Object3D;
  private base = new THREE.Quaternion();
  private applied = new THREE.Quaternion();
  set(node: THREE.Object3D, q: THREE.Quaternion) {
    this.node = node;
    this.base.copy(node.quaternion);
    node.quaternion.copy(q);
    this.applied.copy(q);
  }
  restore() {
    if (this.node?.quaternion.equals(this.applied)) this.node.quaternion.copy(this.base);
    this.node = undefined;
  }
}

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
  private readonly frame = new THREE.Quaternion();
  private readonly toStringHand = new THREE.Vector3();
  private readonly hidden = new Set<THREE.Object3D>();
  private palmLayer = new JointLayer();
  private stringLayer = new JointLayer();
  private torso = new JointLayer();
  private gaze = new JointLayer();
  private lastDraw = 0;
  private bow?: BowRig;
  private block?: BlockMiniature;
  constructor(
    private player: any,
    private game?: any,
  ) {
    this.held.name = 'Mano · Java (personaje)';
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
    this.palmLayer.restore();
    this.stringLayer.restore();
    this.torso.restore();
    this.gaze.restore();
  }
  private detach() {
    this.restoreArm();
    this.held.removeFromParent();
    const skin = this.player.polygonModelSkin;
    if (skin?.javaSwordGrip === this.held) skin.javaSwordGrip = undefined;
  }
  private resetModel() {
    this.bow?.dispose();
    this.bow = undefined;
    this.block?.clear();
    this.block = undefined;
    this.id = '';
    for (const group of [this.display, this.view.palm]) {
      group.clear();
      delete group.userData.sprite;
    }
  }
  private load(item: JavaItem, art: SpriteLibrary, action: Motion | undefined, t: number) {
    const id =
      item.key === 'bow' && action === 'draw'
        ? 'bow_pulling_' + Math.min(2, Math.floor(t * 3))
        : action === 'cast'
          ? 'fishing_rod_cast'
          : item.entry.kind === 'spear' &&
              art.resources.has('minecraft/textures/item/' + item.key + '_in_hand.png')
            ? item.key + '_in_hand'
            : item.key;
    if (this.id === id && this.library === art) return;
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
    block?: HandBlock,
    models?: Models,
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
    const equipped = !!item || !!(block && models);
    if (this.hidden.size && (!equipped || hide || !first || player.currentType !== 'skin')) this.showArms();
    this.setZoom(!!item && !hide && action === 'look');
    if (!equipped || !skin || hide) {
      this.view.hide();
      this.detach();
      if (this.id || this.bow || this.block) this.resetModel();
      this.item = undefined;
      this.previous = undefined;
      return;
    }
    const procedural = item?.key === 'bow' && skin.animationStyle === 'procedural';
    let changed = this.item !== item || this.library !== art || procedural !== !!this.bow;
    if (changed) this.resetModel();
    if (item) {
      if (procedural) {
        this.bow ??= new BowRig(art);
        const group = first ? this.view.palm : this.display;
        if (this.bow.group.parent !== group) group.add(this.bow.group);
      } else this.load(item, art, action, t);
    } else if (block && models) {
      this.block ??= new BlockMiniature();
      if (this.block.select(models, block)) {
        this.display.add(this.block.hand);
        this.view.palm.add(this.block.view);
        changed = true;
      }
    }
    this.library = art;
    if (changed) {
      this.lastDraw = 0;
      this.lift = 1;
      this.released = 1;
      this.item = item;
    } else if (this.previous === 'draw' && action !== 'draw') this.released = 0;
    this.previous = action;
    this.released += dt;
    this.lift = Math.max(0, this.lift - 4.6 * dt);
    this.time += dt;
    const release = Math.exp(-this.released * 13) * Math.sin(this.released * 32);
    const p = actionPose(action, t, !!point, item?.blade ? skin.motion?.attack : undefined);
    if (item?.key === 'bow') {
      const drawing = action === 'draw';
      if (drawing) this.lastDraw = p.draw;
      // The string springs back immediately, the arms recover more slowly.
      const hold = drawing
        ? p.draw
        : this.lastDraw * (1 - THREE.MathUtils.smoothstep(this.released, 0.04, 0.38));
      this.bow?.pose(first, drawing, p.draw, hold, release);
      p.draw = hold;
    }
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
      else this.view.pose(g, item?.entry ?? blockEntry, p, dt, this.time, this.lift, release, this.bow);
    } else {
      this.view.hide();
      this.poseAvatar(item, skin, p, point, release);
    }
  }
  private poseAvatar(
    item: JavaItem | undefined,
    skin: any,
    p: Pose,
    point: THREE.Vector3 | undefined,
    release: number,
  ) {
    const player = this.player;
    const poly = player.currentType === 'polygon' ? player.polygonModel : null;
    const glb = player.currentType === 'glb' ? player.glbModel : null;
    const dominant = poly?.polyLeftArm ?? skin.leftArmGroup;
    const support = poly?.polyRightArm ?? skin.rightArmGroup;
    const rig: GLBEmoteRig | undefined = glb?.emoteRig;
    const arm = glb
      ? ((this.bow && rig?.leftHand) ?? glb.swordHand ?? glb.model)
      : this.bow
        ? support
        : dominant;
    if (!arm?.parent) {
      this.detach();
      return;
    }
    if (this.held.parent !== arm) {
      this.detach();
      arm.add(this.held);
    }
    const info = item?.entry ?? blockEntry,
      tool = !!guide(info.id);
    const blade = !!item?.blade,
      archery = info.id === 'bow',
      place = p.place;
    const { wind, drive, follow, kick, bite, chew, thrust, draw, lift } = p;
    const spear = info.kind === 'spear',
      spade = info.kind === 'shovel',
      hoe = info.kind === 'hoe',
      axe = info.kind === 'axe';
    // Turn sideways while drawing and counter-rotate the head to keep aiming forward.
    const turn = this.bow && !glb ? 0.46 + 0.46 * draw : 0;
    const aimPitch = (skin.targetHeadPitch || 0) * draw;
    if (archery)
      this.held.rotation.set(
        -1.21 - 0.36 * draw - 0.086 * release - aimPitch,
        this.bow ? turn : 0.07 * (1 - draw),
        0.22 * (1 - draw) - 0.048 * release,
        'YXZ',
      );
    // Local +X is the shaft. Roll the sprite around it to turn the blade
    // outwards, keeping the tip and grip fixed. Blocks already use world axes.
    if (this.block) this.display.rotation.set(0, 0, 0);
    else this.display.rotation.set(Math.PI, -Math.PI / 2, 0, 'YXZ');
    this.display.scale.setScalar(
      this.block
        ? 0.34
        : archery
          ? this.bow
            ? 0.59
            : 0.66
          : spear
            ? 1.28
            : blade
              ? 0.94
              : tool
                ? 0.77
                : 0.41,
    );
    if (archery) this.display.scale.x *= 1.16;
    this.held.scale.setScalar(1);
    skin.javaSwordGrip = blade ? this.held : undefined;
    this.restoreArm();
    const lengths = poly ? polyPalm : skinPalm;
    let bend = skin.motion?.frame?.bends.elbowR ?? 0;
    if (glb) {
      if (rig?.rightHand && !glb.emotePlayer?.active) {
        if (archery) {
          const left = this.bow && rig.leftHand;
          this.target.set(
            left ? -0.19 : 0.07,
            -0.26 + 0.32 * draw + 0.21 * Math.sin(aimPitch),
            0.32 + 0.12 * draw - 0.03 * release,
          );
          rig.reachHand(left ? 'L' : 'R', this.target, true);
        } else if (this.block)
          rig.reachHand(
            'R',
            this.target.set(-0.05 + 0.07 * place, -0.29 + 0.095 * place, 0.346 + 0.17 * place),
            true,
          );
      }
      const scale = Math.max(0.0001, Math.abs(arm.getWorldScale(this.scale).x));
      if (glb.swordHand) this.held.position.set(0, 0, 0);
      else this.held.position.set(-0.4 + 0.25 * bite, 1 + 0.36 * bite + 0.18 * wind, 0.35 + 0.16 * thrust);
      this.held.position.divideScalar(scale);
      this.held.scale.divideScalar(scale);
    } else {
      if (!blade && !skin.emotePlayer?.active) {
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
        if (this.block)
          this.target.set(-0.054 + 0.07 * place, -0.29 + bob + 0.095 * place, 0.346 + 0.17 * place);
        if (archery) {
          if (this.bow) {
            this.torso.set(
              arm.parent,
              this.wrist.setFromAxisAngle(vertical, -turn).premultiply(arm.parent.quaternion),
            );
            const head = poly?.polyHead ?? (!poly && skin.headGroup);
            if (head)
              this.gaze.set(head, this.wrist.setFromAxisAngle(vertical, turn).multiply(head.quaternion));
            this.target.set(
              -0.085 - 0.039 * draw,
              -0.264 + 0.326 * draw + bob + 0.025 * release,
              0.318 + 0.151 * draw - 0.025 * release,
            );
          } else
            this.target.set(
              -0.02 + 0.105 * draw,
              -0.295 + 0.34 * draw + bob + 0.026 * release,
              0.31 + 0.155 * draw - 0.025 * release,
            );
          this.target.y += 0.24 * Math.sin(aimPitch);
        }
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
        if (this.bow) {
          // Keep the grip within reach of both shoulders even at steep aim angles.
          const offset = this.toStringHand
            .copy(this.bow.fingers)
            .multiply(this.display.scale)
            .applyQuaternion(this.display.quaternion)
            .applyQuaternion(this.held.quaternion);
          for (let i = 0; i < 3; i++) {
            this.target.sub(arm.position).clampLength(0, reach).add(arm.position);
            this.target
              .add(offset)
              .sub(dominant.position)
              .clampLength(0, reach)
              .add(dominant.position)
              .sub(offset);
          }
        }
        bend = this.reach(arm, this.target, poly, this.palmLayer, !!this.bow);
      }
      this.held.position.set(0, -lengths.a - lengths.b * Math.cos(bend), lengths.b * Math.sin(bend));
    }
    // BladeCombat layers its original joint rotations over this palm, including
    // guard, dash, attack chains and roll compensation.
    if (blade) {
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
    if (this.block) {
      pitch = 0.054 + 0.22 * place;
      yaw = -0.38 + 0.19 * place;
      roll = 0.07 - 0.11 * place;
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
    if (!archery) this.held.rotation.set(pitch, yaw, roll, 'YXZ');
    if (!glb) this.held.quaternion.premultiply(this.wrist.copy(arm.quaternion).invert());
    else if (rig) {
      this.held.quaternion.premultiply(
        arm.getWorldQuaternion(this.wrist).invert().multiply(rig.handFrame(this.frame)),
      );
      if (this.bow && rig.leftHand && !glb.emotePlayer?.active) {
        rig.reachHand('R', this.bow.group.localToWorld(this.local.copy(this.bow.fingers)));
      }
    }
    if (this.bow && !glb && !skin.emotePlayer?.active) {
      // Follow the same point used by the rendered arrow, including the
      // release overshoot and any aim pitch, in the shoulder's local frame.
      this.target
        .copy(this.held.position)
        .applyQuaternion(arm.quaternion)
        .add(arm.position)
        .add(this.toStringHand);
      this.reach(dominant, this.target, poly, this.stringLayer, false);
    }
  }
  private reach(arm: THREE.Object3D, target: THREE.Vector3, poly: any, layer: JointLayer, support: boolean) {
    const pose = solveLimb(arm, true, target, poly ? polyPalm : skinPalm);
    layer.set(arm, this.wrist.setFromEuler(pose.rotation));
    if (poly) poly.poseHand(pose.amount, support);
    else for (const mesh of arm.children.slice(0, 2)) foldLimb(mesh as THREE.Mesh, -pose.amount);
    return pose.amount;
  }
  dispose() {
    this.resetModel();
    this.setZoom(false);
    this.showArms();
    this.detach();
    this.view.dispose();
  }
}
