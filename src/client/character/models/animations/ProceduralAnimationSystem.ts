import { Euler } from "three";
import { SWORD_ID } from "../../../../../server/shared/sword";
import { writePose, limbTip, PIXEL } from "../../emotes/EmotePose";
import type { PolygonModelSkin } from "../polygon/PolygonModelSkin";
import {
  AnimationRegistry,
  type AnimationState,
  type IAnimationSystem,
  type LimbParts,
} from "./AnimationSystem";
import { ActionMotion, type Contact, type MotionFrame, type SwordMotion } from "./ActionMotion";

export const PROCEDURAL = "procedural";

// The three representations use the block rig's local frame. This driver
// belongs to the avatar, never the registry or a particular equipment slot.
export class AvatarMotion {
  private solver?: ActionMotion;
  private look = new Euler(0, 0, 0, "YXZ");
  frame?: MotionFrame;
  contact?: Contact;
  attack?: SwordMotion;
  cinematicWalk?: { progress: number; distance: number };
  autoSword = true;
  needsPose = false; // Static GLBs have no locomotion clips of their own.
  private resetSkin = false;
  private jumpSequence = 0;
  jump = 0;

  // Advance on a physics impulse, including held Space and extra air jumps.
  // Only one small pose index needs to cross the network.
  takeOff(moving: boolean) {
    this.jump = moving ? (this.jumpSequence = (this.jumpSequence % 6) + 1) : 0;
  }

  enabled(skin: PolygonModelSkin) {
    return (
      this.needsPose ||
      skin.animationStyle === PROCEDURAL ||
      (this.autoSword && skin.heldItem?.id === SWORD_ID)
    );
  }
  update(
    skin: PolygonModelSkin,
    dt: number,
    moving: boolean,
    crouch: boolean,
    attacking: boolean,
    grounded: boolean,
    vertical: number,
    flying: boolean,
    running: boolean,
  ) {
    const sword = skin.heldItem?.id === SWORD_ID;
    if (this.cinematicWalk) {
      const { progress, distance } = this.cinematicWalk;
      this.frame = (this.solver ??= new ActionMotion()).walk(progress, distance, sword);
      return;
    }
    if (!sword) this.attack = undefined;
    // Keep view models, jetpacks and dedicated gun/RIFT aim rigs authoritative.
    if (
      !skin.model ||
      !this.enabled(skin) ||
      (!this.needsPose && (skin.isFirstPerson || flying || (!sword && skin.isHoldingWeapon)))
    ) {
      this.solver?.reset();
      this.frame = undefined;
      return;
    }
    this.look.setFromQuaternion(skin.model.quaternion);
    this.frame = (this.solver ??= new ActionMotion()).sample(dt, {
      position: skin.model.position,
      orientation: skin.model.quaternion,
      rotation: this.look.y - Math.PI,
      pitch: skin.targetHeadPitch,
      grounded,
      vertical,
      moving,
      running,
      crouch,
      attacking,
      sword,
      action: this.attack,
      contact: this.contact,
      jump: this.jump,
    });
  }
  // Never give a legacy animation the previous procedural frame as its rest pose.
  beforeBase(parts: LimbParts) {
    if (!this.frame && !this.resetSkin) return;
    parts.pivotGroup.position.set(0, 0.9, 0);
    parts.upperBodyGroup.position.set(0, 0, 0);
    parts.body.position.y = 1.3 - 6 * PIXEL;
    parts.headGroup.position.y = 1.3;
    parts.leftArmGroup.position.set(-6 * PIXEL, 1.3 - 2 * PIXEL, 0);
    parts.rightArmGroup.position.set(6 * PIXEL, 1.3 - 2 * PIXEL, 0);
    parts.leftLegGroup.position.y = parts.rightLegGroup.position.y = 1.3 - 12 * PIXEL;
    for (const node of [
      parts.pivotGroup,
      parts.upperBodyGroup,
      parts.body,
      parts.headGroup,
      parts.leftArmGroup,
      parts.rightArmGroup,
      parts.leftLegGroup,
      parts.rightLegGroup,
    ])
      node.rotation.set(0, 0, 0);
    this.resetSkin = !!this.frame;
  }
}

class ProceduralAnimationSystem implements IAnimationSystem {
  id = PROCEDURAL;
  name = "Procedural · Combate";
  getAnimations() {
    return [
      { name: "Guardia y mirada", description: "Respiración y cambios de apoyo sin desviar la mirada." },
      { name: "Paso direccional", description: "Camina, retrocede o cruza de lado con rotación de cadera." },
      { name: "Carrera", description: "Impulso, inclinación en curva y frenado." },
      {
        name: "Saltos encadenados",
        description:
          "Alterna la pierna de impulso, recoge las rodillas y equilibra el cuerpo según la dirección.",
      },
      { name: "Voltereta", description: "Flexión, impulso, giro y recuperación al correr con la espada." },
      { name: "Cuerpo a tierra", description: "Agáchate y avanza con Mayús derecha para arrastrarte." },
      {
        name: "Entorno",
        description: "Apoyo en paredes, escalada, salto sobre obstáculos, caída y aterrizaje.",
      },
      { name: "Espada", description: "Cortes, defensa y ráfaga se combinan con la marcha." },
    ];
  }
  update(parts: LimbParts, state: AnimationState, skin: PolygonModelSkin) {
    const frame = skin.motion.frame;
    if (!frame) {
      AnimationRegistry.get("classic")!.update(parts, state, skin);
      return;
    }
    writePose(skin, frame, 1);
    parts.pivotGroup.position.x = frame.shift;
    if (parts.heldItemMesh) {
      const amount = state.currentWeaponHand === "left" ? frame.bends.elbowR : frame.bends.elbowL;
      limbTip(true, amount, parts.heldItemMesh.position);
      parts.heldItemMesh.position.z += 0.055;
      if (!frame.sword) parts.heldItemMesh.rotation.set(Math.PI / 2 - amount, 1.5, 0);
    }
  }
}
AnimationRegistry.register(new ProceduralAnimationSystem());
