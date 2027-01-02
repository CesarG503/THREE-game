import { portalGeometry } from "../editor/PortalSize"
import { blockType } from "../blocks/Catalog";
import { makeBlock } from "../blocks/BlockWorld";
import { structureType } from "../blocks/StructureData";
import { structureMesh } from "../blocks/StructureMesh";
import { RANDOM_AREA, areaDefaults, radiusGuide } from "../placement/RandomArea";
import { syncDoorBody } from "../utils/Doors";
import { pickStandable } from "../actors/actorPath";
import {PAINT_AREA, areaMesh, defaultArea, drawArea, updateAreaVisual} from "../paint/PaintArea";
import { updateMapBorder } from "../utils/MapObjectBorder";
import { CHECKPOINT, checkpointSettings } from "../checkpoints/CheckpointCircuit";
import { normalizeFuelZone } from '../fuel/FuelZoneSettings';
import { FuelZoneVisual } from '../fuel/FuelZoneVisual';
import { motorbikeBodies, motorbikeCollider } from "../vehicles/MotorbikePhysics";
import { createCurvedGeometry, curvatureCollider, resolveCurvature, type CurvatureSettings } from "../utils/CurvatureUtils";
import { orientationFromRotation } from '../vehicles/VehicleGravity';
import { targetBodies } from "../weapons/ProjectileStep";
import * as THREE from "three";
import { createDefaultActor } from "../../../server/shared/actorContract";
import RAPIER from "@dimforge/rapier3d-compat";
import { createMotorbikeModel } from "../vehicles/MotorbikeModel";
import { normalizeMotorbikeSettings } from "../vehicles/MotorbikeSettings";
import { Item } from "./Item";
import { StairsUtils } from "../utils/StairsUtils";
import { RampUtils } from "../utils/RampUtils";
import { normalizeTextureSettings, type MapTextureSettings } from "../utils/TextureMapping";
import type { ItemContext } from "../types";
import { normalizeGravityOrientation } from "../utils/GravityOrientation";
import { mapDecal, mapSurface } from "../map/MapZoneTexture";
import { NeonImpulseVisual, updateImpulsePadVisuals } from "../fx/NeonImpulseVisual";
import { isShaderProp, shaderProps, ShaderProp } from "../fx/ShaderProps";
import { GrassPatch, normalizeGrassSettings } from "../fx/GrassPatch";
import { RoadTrackObject } from "../roads/RoadTrackObject";

type MapObjectScale = {
  curvature?: CurvatureSettings;
  x: number;
  y: number;
  z: number;
  shapeType?: string;
  spikeColor?: string;
  spikeSpacing?: number;
  spikeRadius?: number;
  spikeHeight?: number;
  spikeTexturePath?: string;
  radius?: number;
  length2?: number;
  bendAngleX?: number;
  bendAngleY?: number;
};

export const getTubeSegments = (scale: any) => {
  if (scale && scale.segments && Array.isArray(scale.segments) && scale.segments.length > 0) {
    return scale.segments;
  }
  const length1 = (scale && scale.y) || 2.0;
  const length2 = (scale && scale.length2) !== undefined ? scale.length2 : 2.0;
  const bendAngleX = (scale && scale.bendAngleX) !== undefined ? scale.bendAngleX : 0;
  const bendAngleY = (scale && scale.bendAngleY) !== undefined ? scale.bendAngleY : 90;
  return [
    { length: length1, bendAngleX: 0, bendAngleY: 0 },
    { length: length2, bendAngleX: bendAngleX, bendAngleY: bendAngleY }
  ];
};

export class MapObjectItem extends Item {
  type: string;
  color: number;
  scale: MapObjectScale;
  texturePath: string | null;
  textureAssetId: string | null;
  textureSettings: Required<MapTextureSettings>;
  logicProperties: any;
  opacity: number | undefined;
  uuid: string;

  constructor(
    id: string,
    name: string,
    type: string,
    iconPath: string,
    color: number,
    scale: MapObjectScale = { x: 1, y: 1, z: 1 },
    texturePath: string | null = null,
    textureAssetId: string | null = null,
    textureSettings: MapTextureSettings | null = null
  ) {
    super(id, name, iconPath);
    this.type = type;
    this.color = color;
    this.scale = scale;
    this.texturePath = texturePath;
    this.textureAssetId = textureAssetId;
    this.textureSettings = normalizeTextureSettings(textureSettings);
    this.logicProperties = null;

    // Drawn when the inventory asks for it: a building creates a thousand pieces that never show an icon.
    let icon: string | null = null;
    Object.defineProperty(this, "iconPath", { configurable: true, enumerable: true, get: () => (icon ??= this.generateIcon()), set: (value: string) => { icon = value; } });

    this.uuid = THREE.MathUtils.generateUUID();
  }

  generateIcon() {
    if (this.type === "motorbike") return "/assets/vehiculos/motorbike-icon.png";
    if (this.type === "impulse_jump") {
      return "/assets/textures/salto.png";
    }
    if (this.type === "impulse_lateral") {
      return "/assets/textures/impulso.png";
    }
    if (this.type === "impulse_neon") {
      const canvas = document.createElement("canvas");
      canvas.width = 64;
      canvas.height = 64;
      const ctx = canvas.getContext("2d");
      if (ctx) {
        ctx.fillStyle = "#1e2228";
        ctx.fillRect(4, 4, 56, 56);
        const grad = ctx.createLinearGradient(8, 0, 56, 0);
        grad.addColorStop(0, "#ffe600");
        grad.addColorStop(0.5, "#ff5500");
        grad.addColorStop(1, "#ff0022");
        ctx.fillStyle = grad;
        ctx.fillRect(8, 8, 48, 48);
        ctx.strokeStyle = "white";
        ctx.lineWidth = 4;
        ctx.lineCap = "round";
        ctx.lineJoin = "round";
        ctx.beginPath();
        ctx.moveTo(18, 30);
        ctx.lineTo(32, 18);
        ctx.lineTo(46, 30);
        ctx.stroke();
        ctx.beginPath();
        ctx.moveTo(18, 46);
        ctx.lineTo(32, 34);
        ctx.lineTo(46, 46);
        ctx.stroke();
      }
      return canvas.toDataURL();
    }

    const canvas = document.createElement("canvas");
    canvas.width = 64;
    canvas.height = 64;
    const ctx = canvas.getContext("2d");

    ctx.clearRect(0, 0, 64, 64);

    if (this.type === "viper_actor") {
      const part = (color: string, x: number, y: number, w: number, h: number) => { ctx.fillStyle = color; ctx.fillRect(x, y, w, h); };
      part("#39404d", 22, 4, 20, 7); part("#d9a886", 22, 11, 20, 11);
      part("#1f2937", 26, 14, 3, 3); part("#1f2937", 35, 14, 3, 3);
      part("#2f8f9d", 20, 23, 24, 20); part("#267682", 11, 23, 8, 14); part("#267682", 45, 23, 8, 14);
      part("#d9a886", 11, 37, 8, 6); part("#d9a886", 45, 37, 8, 6);
      part("#343b52", 21, 44, 10, 17); part("#343b52", 33, 44, 10, 17);
      return canvas.toDataURL();
    }

    ctx.fillStyle = "#" + new THREE.Color(this.color).getHexString();
    ctx.strokeStyle = "white";
    ctx.lineWidth = 2;

    if (isShaderProp(this.type)) {
      const ink = ctx.fillStyle;
      const halo = ctx.createRadialGradient(32, 32, 3, 32, 32, 31);
      halo.addColorStop(0, ink);
      halo.addColorStop(1, "#182029");
      ctx.fillStyle = halo;
      ctx.fillRect(2, 2, 60, 60);
      ctx.fillStyle = "#ffffff";
      ctx.font = "36px sans-serif";
      ctx.textAlign = "center";
      ctx.textBaseline = "middle";
      ctx.fillText(shaderProps[this.type].icon, 32, 32);
    } else if (this.type === "grass") {
      const grad = ctx.createLinearGradient(0, 56, 0, 12);
      grad.addColorStop(0, "#118800");
      grad.addColorStop(1, "#66cc00");
      ctx.fillStyle = grad;
      const blades = [
        [14, 56, 18, 18, 24, 56],
        [24, 56, 32, 10, 40, 56],
        [38, 56, 46, 20, 50, 56],
      ];
      blades.forEach(([x1, y1, tx, ty, x2, y2]) => {
        ctx.beginPath();
        ctx.moveTo(x1, y1);
        ctx.lineTo(tx, ty);
        ctx.lineTo(x2, y2);
        ctx.closePath();
        ctx.fill();
      });
    } else if (this.type === "ramp") {
      ctx.beginPath();
      ctx.moveTo(8, 56);
      ctx.lineTo(56, 56);
      ctx.lineTo(56, 8);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();
    } else if (this.type === "stairs") {
      ctx.beginPath();
      ctx.moveTo(8, 56);
      ctx.lineTo(24, 56);
      ctx.lineTo(24, 40);
      ctx.lineTo(40, 40);
      ctx.lineTo(40, 24);
      ctx.lineTo(56, 24);
      ctx.lineTo(56, 8);
      ctx.lineTo(56, 56);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();
    } else if (this.type === "pillar") {
      ctx.fillRect(20, 8, 24, 48);
      ctx.strokeRect(20, 8, 24, 48);
    } else if (this.type === "spawn_point") {
      ctx.beginPath();
      ctx.arc(32, 32, 24, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();

      ctx.fillStyle = "white";
      ctx.font = "bold 24px Arial";
      ctx.textAlign = "center";
      ctx.textBaseline = "middle";
      ctx.fillText("S", 32, 32);
    } else if (this.type === "movement_controller") {
      ctx.beginPath();
      ctx.arc(32, 32, 24, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();

      ctx.fillStyle = "white";
      ctx.beginPath();
      ctx.moveTo(16, 32);
      ctx.lineTo(48, 32);
      ctx.lineTo(40, 24);
      ctx.moveTo(48, 32);
      ctx.lineTo(40, 40);
      ctx.stroke();

      ctx.textAlign = "center";
      ctx.fillText("MOV", 32, 48);
    } else if (this.type === "damage_controller") {
      ctx.fillStyle = "#ef4444";
      ctx.beginPath();
      ctx.arc(32, 32, 24, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();

      ctx.fillStyle = "white";
      ctx.font = "bold 14px Arial";
      ctx.textAlign = "center";
      ctx.textBaseline = "middle";
      ctx.fillText("DMG", 32, 32);
    } else if (this.type === "interaction_button") {
      ctx.fillStyle = "#555";
      ctx.fillRect(16, 40, 32, 16);
      ctx.strokeRect(16, 40, 32, 16);

      ctx.fillStyle = this.color ? "#" + new THREE.Color(this.color).getHexString() : "red";
      ctx.beginPath();
      ctx.arc(32, 32, 12, 0, Math.PI, true);
      ctx.fill();
      ctx.stroke();

      ctx.fillStyle = "white";
      ctx.font = "bold 16px Arial";
      ctx.textAlign = "center";
      ctx.fillText("F", 32, 38);
    } else if (this.type === "logic_camera" || this.type === "camera_prop") {
      ctx.fillStyle = "#1f2937";
      ctx.fillRect(14, 24, 30, 18);
      ctx.strokeRect(14, 24, 30, 18);

      ctx.beginPath();
      ctx.moveTo(44, 28);
      ctx.lineTo(56, 22);
      ctx.lineTo(56, 44);
      ctx.lineTo(44, 38);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();

      ctx.fillStyle = "#93c5fd";
      ctx.font = "bold 12px Arial";
      ctx.textAlign = "center";
      ctx.textBaseline = "middle";
      ctx.fillText("CAM", 30, 33);
    } else if (this.type === "camera_panel") {
      ctx.fillStyle = "#111827";
      ctx.fillRect(12, 14, 40, 36);
      ctx.strokeRect(12, 14, 40, 36);

      ctx.fillStyle = "#38bdf8";
      ctx.fillRect(17, 20, 30, 18);

      ctx.fillStyle = "white";
      ctx.font = "bold 14px Arial";
      ctx.textAlign = "center";
      ctx.textBaseline = "middle";
      ctx.fillText("F", 32, 46);
    } else if (this.type === RANDOM_AREA || this.type === "interactive_collision" || this.type === CHECKPOINT) {
      ctx.fillStyle = this.type === RANDOM_AREA ? "#17655b" : "rgba(0, 136, 255, 0.5)";
      ctx.strokeStyle = this.type === RANDOM_AREA ? "#5ce1c0" : "#00FFFF";
      ctx.lineWidth = 2;

      ctx.fillRect(16, 16, 32, 32);
      ctx.strokeRect(16, 16, 32, 32);

      ctx.fillStyle = "white";
      ctx.font = "bold 20px Arial";
      ctx.textAlign = "center";
      ctx.textBaseline = "middle";
      ctx.fillText(this.type === RANDOM_AREA ? "⤨" : this.type === CHECKPOINT ? "⚑" : "⚡", 32, 32);
    } else if (this.type === "gravity_pad") {
      ctx.fillStyle = "#233b68";
      ctx.fillRect(10, 36, 44, 12);
      ctx.strokeRect(10, 36, 44, 12);

      ctx.strokeStyle = "#8bd8ff";
      ctx.lineWidth = 4;
      ctx.beginPath();
      ctx.moveTo(32, 48);
      ctx.lineTo(32, 15);
      ctx.moveTo(32, 15);
      ctx.lineTo(20, 27);
      ctx.moveTo(32, 15);
      ctx.lineTo(44, 27);
      ctx.stroke();

      ctx.fillStyle = "white";
      ctx.font = "bold 16px Arial";
      ctx.textAlign = "center";
      ctx.textBaseline = "middle";
      ctx.fillText("G", 32, 31);
    } else if (this.type === "target") {
      ctx.fillStyle = "white";
      ctx.beginPath();
      ctx.arc(32, 32, 24, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();

      ctx.fillStyle = "red";
      ctx.beginPath();
      ctx.arc(32, 32, 16, 0, Math.PI * 2);
      ctx.fill();

      ctx.fillStyle = "white";
      ctx.beginPath();
      ctx.arc(32, 32, 8, 0, Math.PI * 2);
      ctx.fill();
    } else if (this.type === "impulse_jump" || this.type === "impulse_lateral") {
      const isJump = this.type === "impulse_jump";
      ctx.fillStyle = isJump ? "#00ffff" : "#00ff00";
      ctx.fillRect(10, 36, 44, 12);
      ctx.strokeRect(10, 36, 44, 12);

      ctx.strokeStyle = "white";
      ctx.lineWidth = 4;
      ctx.beginPath();
      if (isJump) {
        ctx.moveTo(32, 46);
        ctx.lineTo(32, 14);
        ctx.moveTo(32, 14);
        ctx.lineTo(20, 26);
        ctx.moveTo(32, 14);
        ctx.lineTo(44, 26);
      } else {
        ctx.moveTo(14, 32);
        ctx.lineTo(50, 32);
        ctx.moveTo(50, 32);
        ctx.lineTo(38, 20);
        ctx.moveTo(50, 32);
        ctx.lineTo(38, 44);
      }
      ctx.stroke();
    } else if (this.type === "fuel_zone") {
      ctx.fillStyle = "#103d37"; ctx.fillRect(8, 10, 48, 44);
      ctx.strokeStyle = "#42ffd2"; ctx.strokeRect(8, 10, 48, 44);
      ctx.fillStyle = "#a9ffe3"; ctx.font = "bold 18px Arial";
      ctx.textAlign = "center"; ctx.fillText("GAS", 32, 37);
    } else if (this.type === "farming_zone") {
      ctx.fillStyle = "#ff4500";
      ctx.globalAlpha = 0.75;
      ctx.fillRect(12, 24, 40, 24);
      ctx.globalAlpha = 1;
      ctx.strokeRect(12, 24, 40, 24);

      ctx.fillStyle = "white";
      ctx.font = "bold 18px Arial";
      ctx.textAlign = "center";
      ctx.textBaseline = "middle";
      ctx.fillText("$", 32, 36);
    } else if (this.type === "gravity_sphere") {
      ctx.beginPath();
      ctx.arc(32, 32, 24, 0, Math.PI * 2);
      ctx.fillStyle = "#9C27B0";
      ctx.fill();
      ctx.stroke();

      ctx.fillStyle = "white";
      ctx.font = "bold 20px Arial";
      ctx.textAlign = "center";
      ctx.textBaseline = "middle";
      ctx.fillText("G-S", 32, 32);
    } else if (this.type === "ladder") {
      ctx.strokeStyle = ctx.fillStyle;
      ctx.beginPath();
      ctx.moveTo(20, 8);
      ctx.lineTo(20, 56);
      ctx.moveTo(44, 8);
      ctx.lineTo(44, 56);
      for (let i = 12; i <= 52; i += 8) {
        ctx.moveTo(20, i);
        ctx.lineTo(44, i);
      }
      ctx.stroke();
    } else if (this.type === "sphere") {
      ctx.beginPath();
      ctx.arc(32, 32, 24, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
      ctx.beginPath();
      ctx.ellipse(32, 32, 24, 8, 0, 0, Math.PI * 2);
      ctx.stroke();
    } else if (this.type === "cylinder") {
      ctx.beginPath();
      ctx.ellipse(32, 16, 16, 6, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
      ctx.fillRect(16, 16, 32, 32);
      ctx.beginPath();
      ctx.moveTo(16, 16);
      ctx.lineTo(16, 48);
      ctx.moveTo(48, 16);
      ctx.lineTo(48, 48);
      ctx.stroke();
      ctx.beginPath();
      ctx.ellipse(32, 48, 16, 6, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
    } else if (this.type === "circle") {
      ctx.beginPath();
      ctx.ellipse(32, 32, 24, 12, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
    } else if (this.type === "tube") {
      ctx.lineWidth = 6;
      ctx.beginPath();
      ctx.moveTo(24, 52);
      ctx.lineTo(24, 28);
      ctx.quadraticCurveTo(24, 24, 28, 24);
      ctx.lineTo(52, 24);
      ctx.stroke();
      ctx.lineWidth = 2;
    } else if (this.type === "cone") {
      ctx.beginPath();
      ctx.moveTo(32, 8);
      ctx.lineTo(56, 56);
      ctx.lineTo(8, 56);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();
      ctx.beginPath();
      ctx.ellipse(32, 56, 24, 8, 0, 0, Math.PI * 2);
      ctx.stroke();
    } else if (this.type === "spiked_floor") {
      ctx.fillRect(8, 40, 48, 16);
      ctx.strokeRect(8, 40, 48, 16);
      ctx.beginPath();
      ctx.moveTo(16, 40);
      ctx.lineTo(20, 24);
      ctx.lineTo(24, 40);
      ctx.moveTo(28, 40);
      ctx.lineTo(32, 24);
      ctx.lineTo(36, 40);
      ctx.moveTo(40, 40);
      ctx.lineTo(44, 24);
      ctx.lineTo(48, 40);
      ctx.stroke();
    } else {
      ctx.fillRect(8, 20, 48, 24);
      ctx.strokeRect(8, 20, 48, 24);
    }

    return canvas.toDataURL();
  }

  use(context: ItemContext) {
    if (this.type===PAINT_AREA){
      if(!context.isRightClick && context.game?.gameMode==="editor")drawArea(context.game,this.logicProperties);
      return false;
    }
    const findEditableTarget = (intersects: any[]) => {
      for (const hit of intersects) {
        let curr = hit.object;
        while (curr) {
          if (curr.userData && curr.userData.isEditableMapObject) {
            return curr;
          }
          curr = curr.parent;
        }
      }
      return null;
    };

    if (this.type === RANDOM_AREA || this.type === "interactive_collision" || this.type === CHECKPOINT) {
      if (context.isRightClick && this.type === "interactive_collision") {
        const raycaster = new THREE.Raycaster();
        raycaster.set(context.origin, context.direction);
        if (context.camera) raycaster.camera = context.camera;
        const intersects = raycaster.intersectObjects(context.scene.children, true);
        const target = findEditableTarget(intersects);

        if (target) {
          if (!target.userData.logicProperties) target.userData.logicProperties = {};

          target.userData.originalMapObjectType = target.userData.mapObjectType;
          target.userData.mapObjectType = "interactive_collision";

          if (target.userData.logicProperties.isTraversable === undefined) target.userData.logicProperties.isTraversable = false;
          if (target.userData.logicProperties.triggerOnTouch === undefined) target.userData.logicProperties.triggerOnTouch = false;
          if (target.userData.logicProperties.triggerOnEnter === undefined) target.userData.logicProperties.triggerOnEnter = false;

          alert(`Lógica de Colisión Interactiva aplicada a: ${target.userData.name || "Objeto"}`);
          return true;
        }
        return false;
      }

      if (context.placementManager?.currentCollisionSize &&
          (this.type === "interactive_collision" || context.placementManager.currentItem?.type === this.type)) {
        this.scale = { ...context.placementManager.currentCollisionSize };

        if (this.scale.shapeType === "sphere") {
          const diameter = this.scale.radius * 2;
          this.scale.x = diameter;
          this.scale.y = diameter;
          this.scale.z = diameter;
        }
      }
    }

    if (context.isRightClick && this.type !== "movement_controller" && this.type !== "damage_controller") {
      return false;
    }

    if (this.type === "spawn_point") {
      if (context.placementManager && context.placementManager.currentSpawnProperties) {
        const props = context.placementManager.currentSpawnProperties;

        this.scale = { ...props };

        if (props.shapeType === "circle") {
          this.scale.x = props.radius * 2;
          this.scale.z = props.radius * 2;
          this.scale.y = 0.05;
        }
      }
    }

    if (this.type === "target") {
      if (context.placementManager && context.placementManager.currentTargetProperties) {
        this.logicProperties = {
          ...(this.logicProperties || {}),
          ...context.placementManager.currentTargetProperties
        };

        if (this.logicProperties.radius) {
          const diameter = this.logicProperties.radius * 2;
          this.scale.x = diameter;
          this.scale.z = diameter;
        }
      }
    }

    if (this.type === "movement_controller") {
      const raycaster = new THREE.Raycaster();
      raycaster.set(context.origin, context.direction);
      if (context.camera) raycaster.camera = context.camera;

      const intersects = raycaster.intersectObjects(context.scene.children, true);
      const target = findEditableTarget(intersects);

      if (target) {
        if (!target.userData.logicProperties) {
          target.userData.logicProperties = {};
        }

        const hasMovement = target.userData.logicProperties.waypoints ||
          (Array.isArray(target.userData.logicProperties.sequences) && target.userData.logicProperties.sequences.length > 0);

        if (!hasMovement) {
          const moverDefaults = this.logicProperties || {};
          const defaultSeq = (Array.isArray(moverDefaults.sequences) && moverDefaults.sequences[0]) || moverDefaults;
          target.userData.logicProperties.sequences = [{
            name: "Secuencia Principal",
            waypoints: [],
            speed: defaultSeq.speed || 2.0,
            loop: defaultSeq.loop !== false,
            active: defaultSeq.active !== false,
            triggerType: "none"
          }];

          alert(`Transformado en Objeto Móvil: ${target.userData.mapObjectType}`);
        } else {
          alert(`Este objeto ya tiene lógica de movimiento.`);
        }

        return true;
      }
      return false;
    }

    if (this.type === "damage_controller") {
      const raycaster = new THREE.Raycaster();
      raycaster.set(context.origin, context.direction);
      if (context.camera) raycaster.camera = context.camera;

      const intersects = raycaster.intersectObjects(context.scene.children, true);
      const target = findEditableTarget(intersects);

      if (target) {
        if (!target.userData.logicProperties) {
          target.userData.logicProperties = {};
        }

        const logicProps = target.userData.logicProperties;
        if (!logicProps.enableDamage) {
          const dmgDefaults = this.logicProperties || {};
          logicProps.name = target.userData.name || target.userData.mapObjectType;
          logicProps.enableDamage = true;
          logicProps.damage = dmgDefaults.damage !== undefined ? dmgDefaults.damage : 10;
          logicProps.instantKill = !!dmgDefaults.instantKill;
          logicProps.percentDamage = dmgDefaults.percentDamage !== undefined ? dmgDefaults.percentDamage : 0;
          logicProps.maxDamage = dmgDefaults.maxDamage !== undefined ? dmgDefaults.maxDamage : 100;
          logicProps.enableDamageStopLimit = !!dmgDefaults.enableDamageStopLimit;
          logicProps.damageStopLimit = dmgDefaults.damageStopLimit !== undefined ? dmgDefaults.damageStopLimit : 100;
          logicProps.damageCooldown = dmgDefaults.damageCooldown !== undefined ? dmgDefaults.damageCooldown : 1.0;
          logicProps.accumulatedDamage = dmgDefaults.accumulatedDamage !== undefined ? dmgDefaults.accumulatedDamage : 0;
          logicProps.enableKnockback = !!dmgDefaults.enableKnockback;
          logicProps.knockbackForce = dmgDefaults.knockbackForce !== undefined ? dmgDefaults.knockbackForce : 15;
          logicProps.knockbackDirection = dmgDefaults.knockbackDirection || "automatic";

          alert(`Controlador de Daño aplicado a: ${target.userData.name || target.userData.mapObjectType}`);
        } else {
          alert(`Este objeto ya tiene el controlador de daño habilitado.`);
        }

        return true;
      }
      return false;
    }

    if (context && context.placementManager) {
      const position = context.placementManager.getCurrentTarget();
      const rotationIndex = context.placementManager.getPlacementRotation();
      if (position && this.type === "viper_actor") {
        // A character is placed by its feet, standing on ground it fits on. Aim at a wall and it stands in front of it.
        const above = new THREE.Vector3(position.x, (context.placementManager.currentHit?.y ?? position.y) + 0.3, position.z);
        const floor = pickStandable(context.world as RAPIER.World, new THREE.Ray(above, new THREE.Vector3(0, -1, 0)), 1);
        if (!floor.point) {
          context.game?.showToast?.(floor.reason, "info");
          return false;
        }
        // It looks at whoever places it; R still turns it by quarters from there.
        const viewer = context.camera?.position ?? above, turn = [0, -Math.PI / 2, -Math.PI, Math.PI / 2][context.game?.placementRotationIndex ?? 0] ?? 0;
        this.createObjectInWorld(context.scene, context.world, floor.point, new THREE.Euler(0, Math.atan2(viewer.x - floor.point.x, viewer.z - floor.point.z) + turn, 0));
        return true;
      }
      if (position) {
        const state = this.type === blockType && context.placementManager.currentItem === this
          ? context.placementManager.blockPlacementState : undefined;
        const placed = this.spawnObject(context.scene, context.world, position, rotationIndex, state);
        if (this.type === blockType && placed) {
          placed.landingStart = 0;
          context.game?.javaGear?.placedBlock(this);
        }
        return true;
      }
    }
    return false;
  }

  spawnObject(scene: any, world: any, position: any, rotationOrIndex: any = 0, blockState?: Record<string, string>) {
    let rotationIndex = 0;
    let quaternion = null;
    const rotation = new THREE.Euler(0, 0, 0);

    if (rotationOrIndex && typeof rotationOrIndex === "object" && rotationOrIndex.isQuaternion) {
      quaternion = rotationOrIndex;
      rotation.setFromQuaternion(quaternion);
    } else {
      rotationIndex = rotationOrIndex;
      if (rotationIndex === 1) rotation.y = -Math.PI / 2;
      if (rotationIndex === 2) rotation.y = -Math.PI;
      if (rotationIndex === 3) rotation.y = Math.PI / 2;
      quaternion = new THREE.Quaternion().setFromEuler(rotation);
    }

    const rigidBodyDesc = RAPIER.RigidBodyDesc.fixed().setTranslation(position.x, position.y, position.z);
    if (quaternion) {
      rigidBodyDesc.setRotation(quaternion);
    }

    return this.createObjectInWorld(scene, world, position, rotation, false, blockState);
  }

  spawnObjectFromData(scene: any, world: any, pos: any, rot: any) {
    const rx = rot.x !== undefined ? rot.x : rot._x;
    const ry = rot.y !== undefined ? rot.y : rot._y;
    const rz = rot.z !== undefined ? rot.z : rot._z;

    const position = new THREE.Vector3(pos.x, pos.y, pos.z);
    const rotation = new THREE.Euler(rx, ry, rz);

    this.createObjectInWorld(scene, world, position, rotation, true);
  }

  createObjectInWorld(scene: any, world: any, position: any, rotation: any, isCenterPosition = false, blockState?: Record<string, string>) {
    const randomAreaId = this.logicProperties?.randomAreaId;
    let object3D: any;
    const collidersDesc: any[] = [];

    if(this.type===structureType){
      object3D=structureMesh(scene,this.logicProperties.structure,world);
    } else if(this.type===blockType){
      object3D=makeBlock(scene,world,this,collidersDesc);
    } else if(this.type===PAINT_AREA){
      this.logicProperties={...defaultArea,...this.logicProperties};
      object3D=areaMesh(this.scale);
    } else if (isShaderProp(this.type)) {
      this.logicProperties ??= { shaderStrength: 1, shaderSpeed: 1 };
      object3D = new ShaderProp(this.type, this.color, this.scale, this.logicProperties, this.opacity);
    } else if (this.type === "grass") {
      this.logicProperties = normalizeGrassSettings(this.logicProperties);
      object3D = new GrassPatch(this.scale, this.logicProperties, this.opacity, scene);
    } else if (this.type === "motorbike") {
      this.logicProperties = normalizeMotorbikeSettings(this.logicProperties);
      object3D = createMotorbikeModel(this.scale, scene);
      collidersDesc.push(motorbikeCollider(this.scale));
    } else if (this.type === "stairs") {
      const steps = StairsUtils.calculateSteps(this.scale);

      const group = new THREE.Group();
      const material = new THREE.MeshStandardMaterial({
        color: this.color,
        transparent: this.opacity !== undefined && this.opacity < 1.0,
        opacity: this.opacity !== undefined ? this.opacity : 1.0
      });
      const stepGeo = new THREE.BoxGeometry(steps[0].size.x, steps[0].size.y, steps[0].size.z);

      steps.forEach((step: any) => {
        const mesh = new THREE.Mesh(stepGeo, material);
        mesh.position.set(step.position.x, step.position.y, step.position.z);
        mesh.castShadow = true;
        mesh.receiveShadow = true;
        group.add(mesh);

        const col = RAPIER.ColliderDesc.cuboid(step.size.x / 2, step.size.y / 2, step.size.z / 2).setTranslation(
          step.position.x,
          step.position.y,
          step.position.z
        );
        collidersDesc.push(col);
      });

      object3D = group;
    } else if (this.type === "ramp") {
      const geometry = RampUtils.createGeometry(this.scale);
      const material = new THREE.MeshStandardMaterial({ color: this.color });
      object3D = new THREE.Mesh(geometry, material);
      object3D.castShadow = true;
      object3D.receiveShadow = true;

      collidersDesc.push(RampUtils.createColliderDesc(this.scale, RAPIER));
    } else if (this.type === "road_track") {
      const roadSettings = this.logicProperties?.roadSettings || this.logicProperties || {};
      object3D = new RoadTrackObject({ ...roadSettings, texturePath: this.texturePath || roadSettings.texturePath }, { world, RAPIER, scene }, this.uuid);
    } else if (this.type === "spawn_point") {
      const shapeType = this.scale.shapeType || "circle";

      let geometry: any;
      let col: any;
      let height: any;

      if (this.logicProperties?.spawnMode === "portal") {
        height = this.scale.y;
        geometry = portalGeometry(this.scale);
        col = RAPIER.ColliderDesc.cuboid(this.scale.x / 2, height / 2, this.scale.z / 2);
      } else if (shapeType === "square") {
        geometry = new THREE.BoxGeometry(this.scale.x, this.scale.y, this.scale.z);
        height = this.scale.y;
        col = RAPIER.ColliderDesc.cuboid(this.scale.x / 2, this.scale.y / 2, this.scale.z / 2);
      } else {
        const radius = this.scale.x / 2 || 1.0;
        height = this.scale.y || 0.05;
        geometry = new THREE.CylinderGeometry(radius, radius, height, 32);
        col = RAPIER.ColliderDesc.cylinder(height / 2, radius);
      }

      const material = new THREE.MeshStandardMaterial({
        color: this.color,
        transparent: true,
        opacity: 0.9,
        emissive: this.color,
        emissiveIntensity: 0.2,
        roughness: 0.8,
        metalness: 0.2
      });
      object3D = new THREE.Mesh(geometry, material);
      object3D.receiveShadow = true;

      const arrowShape = new THREE.Shape();
      arrowShape.moveTo(0, 0.6);
      arrowShape.lineTo(0.4, -0.2);
      arrowShape.lineTo(0, 0);
      arrowShape.lineTo(-0.4, -0.2);
      arrowShape.lineTo(0, 0.6);

      const arrowGeo = new THREE.ShapeGeometry(arrowShape);
      const arrowMat = new THREE.MeshBasicMaterial({
        color: 0xffffff,
        side: THREE.DoubleSide,
        transparent: true,
        opacity: 0.8
      });
      const arrow = new THREE.Mesh(arrowGeo, arrowMat);

      arrow.rotation.x = -Math.PI / 2;
      arrow.rotation.z = Math.PI;
      arrow.position.y = height / 2 + 0.01;

      object3D.add(arrow);

      col.setSensor(true);
      collidersDesc.push(col);
    } else if (this.type === "movement_controller" || this.type === "damage_controller") {
      const geometry = new THREE.SphereGeometry(this.scale.x, 16, 16);
      const material = new THREE.MeshStandardMaterial({
        color: this.color || (this.type === "damage_controller" ? 0xff3333 : 0x00FFFF),
        transparent: true,
        opacity: 0.7,
        wireframe: true
      });
      object3D = new THREE.Mesh(geometry, material);

      const core = new THREE.Mesh(
        new THREE.BoxGeometry(this.scale.x, this.scale.x, this.scale.x),
        new THREE.MeshBasicMaterial({ color: this.type === "damage_controller" ? 0xff3333 : 0xffffff })
      );
      object3D.add(core);

      const col = RAPIER.ColliderDesc.ball(this.scale.x);
      if (this.type === "damage_controller") {
        col.setSensor(true);
      }
      collidersDesc.push(col);
    } else if (this.type === "interaction_button") {
      const group = new THREE.Group();

      const btnGeo = new THREE.CylinderGeometry(0.3, 0.3, 0.1, 32);
      const btnMat = new THREE.MeshStandardMaterial({
        color: this.color || 0xff0000,
        emissive: this.color || 0xff0000,
        emissiveIntensity: 0.2
      });
      const btn = new THREE.Mesh(btnGeo, btnMat);
      btn.position.y = 0.05;
      btn.userData.isButtonMesh = true;

      const plateGeo = new THREE.CylinderGeometry(0.35, 0.35, 0.02, 32);
      const plateMat = new THREE.MeshStandardMaterial({ color: 0x333333 });
      const plate = new THREE.Mesh(plateGeo, plateMat);
      plate.position.y = 0.01;
      group.add(plate);

      group.add(btn);

      object3D = group;

      const col = RAPIER.ColliderDesc.cylinder(0.05, 0.3).setTranslation(0, 0.05, 0);
      collidersDesc.push(col);

      if (!this.logicProperties) this.logicProperties = {};
      if (this.logicProperties.holdTime === undefined) this.logicProperties.holdTime = 0;
      if (this.logicProperties.oneShot === undefined) this.logicProperties.oneShot = false;
      if (this.logicProperties.triggered === undefined) this.logicProperties.triggered = false;
    } else if (this.type === "camera_prop") {
      const group: any = new THREE.Group();
      const bodyColor = this.color !== undefined ? this.color : 0x1f2937;
      const bodyMat = new THREE.MeshStandardMaterial({
        color: bodyColor,
        roughness: 0.45,
        metalness: 0.15
      });
      const lensMat = new THREE.MeshStandardMaterial({
        color: 0x111827,
        emissive: 0x0f172a,
        emissiveIntensity: 0.4,
        roughness: 0.3
      });

      const body = new THREE.Mesh(new THREE.BoxGeometry(0.55, 0.35, 0.35), bodyMat);
      body.castShadow = true;
      group.add(body);

      const lens = new THREE.Mesh(new THREE.CylinderGeometry(0.16, 0.2, 0.28, 24), lensMat);
      lens.rotation.x = Math.PI / 2;
      lens.position.z = -0.3;
      lens.castShadow = true;
      group.add(lens);

      const mount = new THREE.Mesh(new THREE.CylinderGeometry(0.045, 0.045, 0.5, 12), bodyMat);
      mount.position.y = -0.4;
      group.add(mount);

      const base = new THREE.Mesh(new THREE.CylinderGeometry(0.22, 0.22, 0.06, 24), bodyMat);
      base.position.y = -0.66;
      group.add(base);

      object3D = group;

      const col = RAPIER.ColliderDesc.cuboid(0.28, 0.45, 0.28);
      collidersDesc.push(col);
    } else if (this.type === "viper_actor") {
      const group = new THREE.Group();
      const selection = new THREE.Mesh(new THREE.BoxGeometry(0.8, 1.8, 0.8), new THREE.MeshBasicMaterial({ visible: false }));
      selection.position.y = 0.9;
      group.add(selection);
      (group as any).dispose = () => { selection.geometry.dispose(); selection.material.dispose(); };
      object3D = group;
      this.logicProperties ??= { actor: createDefaultActor() };
    } else if (this.type === "logic_camera") {
      const group: any = new THREE.Group();
      const isEditor = window.location.pathname.includes("/editor");

      const helperMat = new THREE.MeshBasicMaterial({
        color: 0x8bd3ff,
        wireframe: true,
        transparent: true,
        opacity: 0.6
      });
      const helperMesh = new THREE.Mesh(new THREE.BoxGeometry(0.35, 0.25, 0.25), helperMat);
      helperMesh.userData.isEditorVisualAid = true;
      helperMesh.visible = isEditor;
      group.add(helperMesh);

      const frustumLineMat = new THREE.LineBasicMaterial({
        color: 0x8bd3ff,
        transparent: true,
        opacity: 0.55
      });

      const makeFrustum = (fov = 60, far = 6, aspect = 16 / 9) => {
        const near = 0.35;
        const fovRad = THREE.MathUtils.degToRad(fov);
        const nearH = Math.tan(fovRad / 2) * near;
        const nearW = nearH * aspect;
        const farH = Math.tan(fovRad / 2) * far;
        const farW = farH * aspect;
        const points = [
          new THREE.Vector3(0, 0, 0), new THREE.Vector3(-farW, farH, -far),
          new THREE.Vector3(0, 0, 0), new THREE.Vector3(farW, farH, -far),
          new THREE.Vector3(0, 0, 0), new THREE.Vector3(farW, -farH, -far),
          new THREE.Vector3(0, 0, 0), new THREE.Vector3(-farW, -farH, -far),
          new THREE.Vector3(-nearW, nearH, -near), new THREE.Vector3(nearW, nearH, -near),
          new THREE.Vector3(nearW, nearH, -near), new THREE.Vector3(nearW, -nearH, -near),
          new THREE.Vector3(nearW, -nearH, -near), new THREE.Vector3(-nearW, -nearH, -near),
          new THREE.Vector3(-nearW, -nearH, -near), new THREE.Vector3(-nearW, nearH, -near),
          new THREE.Vector3(-farW, farH, -far), new THREE.Vector3(farW, farH, -far),
          new THREE.Vector3(farW, farH, -far), new THREE.Vector3(farW, -farH, -far),
          new THREE.Vector3(farW, -farH, -far), new THREE.Vector3(-farW, -farH, -far),
          new THREE.Vector3(-farW, -farH, -far), new THREE.Vector3(-farW, farH, -far)
        ];
        const geometry = new THREE.BufferGeometry().setFromPoints(points);
        return new THREE.LineSegments(geometry, frustumLineMat);
      };

      group.updateLogicCameraVisuals = () => {
        if (group.userData.cameraFrustumLines) {
          group.remove(group.userData.cameraFrustumLines);
          group.userData.cameraFrustumLines.geometry?.dispose?.();
        }
        const props = group.userData.logicProperties || this.logicProperties || {};
        const frustum = makeFrustum(Number(props.fov ?? 60), Number(props.far ?? 6), Number(props.aspect ?? 16 / 9));
        frustum.userData.ignoreRaycast = true;
        frustum.userData.isEditorVisualAid = true;
        frustum.visible = window.location.pathname.includes("/editor");
        group.userData.cameraFrustumLines = frustum;
        group.add(frustum);

        helperMesh.visible = window.location.pathname.includes("/editor");
      };

      object3D = group;

      if (!this.logicProperties) this.logicProperties = {};
      if (this.logicProperties.logicKind === undefined) this.logicProperties.logicKind = "logic_camera";
      if (this.logicProperties.name === undefined) this.logicProperties.name = "Camara";
      if (this.logicProperties.mode === undefined) this.logicProperties.mode = "fixed";
      if (this.logicProperties.fov === undefined) this.logicProperties.fov = 60;
      if (this.logicProperties.far === undefined) this.logicProperties.far = 6;
      if (this.logicProperties.aspect === undefined) this.logicProperties.aspect = 16 / 9;
      if (this.logicProperties.eyeHeightOffset === undefined) this.logicProperties.eyeHeightOffset = 0;

      // Note: No collider for logic_camera to avoid physical interactions.
    } else if (this.type === "logic_light") {
      const group: any = new THREE.Group();
      const isEditor = window.location.pathname.includes("/editor");

      // Visual Helper Mesh: A small glowing sphere representing the light bulb
      const helperMat = new THREE.MeshBasicMaterial({
        color: this.color !== undefined ? this.color : 0xffeb3b,
        transparent: true,
        opacity: 0.8
      });
      const helperMesh = new THREE.Mesh(new THREE.SphereGeometry(0.25, 16, 16), helperMat);
      helperMesh.userData.isEditorVisualAid = true;
      helperMesh.visible = isEditor;
      group.add(helperMesh);

      // Range Helper Wireframe: Sphere showing the distance of the light (for point/spot)
      const rangeWireframeMat = new THREE.MeshBasicMaterial({
        color: this.color !== undefined ? this.color : 0xffeb3b,
        wireframe: true,
        transparent: true,
        opacity: 0.15
      });
      let rangeWireframe: THREE.Mesh | null = null;

      // Spotlight Cone Wireframe helper
      let coneWireframe: THREE.LineSegments | null = null;

      group.updateLightVisuals = () => {
        // Remove old lights and helpers
        if (group.userData.physicalLight) {
          group.remove(group.userData.physicalLight);
          if (typeof group.userData.physicalLight.dispose === "function") {
            group.userData.physicalLight.dispose();
          }
        }
        if (rangeWireframe) {
          group.remove(rangeWireframe);
          rangeWireframe.geometry?.dispose?.();
          rangeWireframe = null;
        }
        if (coneWireframe) {
          group.remove(coneWireframe);
          coneWireframe.geometry?.dispose?.();
          coneWireframe = null;
        }

        const props = group.userData.logicProperties || this.logicProperties || {};
        const lightColor = props.color || "#ffffff";
        const intensity = Number(props.intensity ?? 2.0);
        const distance = Number(props.distance ?? 15.0);
        const decay = Number(props.decay ?? 2.0);
        const angle = THREE.MathUtils.degToRad(Number(props.angle ?? 45.0));
        const penumbra = Number(props.penumbra ?? 0.5);
        const castShadow = props.castShadow !== false;
        const currentType = props.lightType || "point";

        // Update helper color
        helperMesh.material.color.set(lightColor);
        helperMesh.visible = window.location.pathname.includes("/editor");

        let lightObj: THREE.Light | null = null;

        if (currentType === "point") {
          lightObj = new THREE.PointLight(lightColor, intensity, distance, decay);

          // Wireframe sphere representing point light range
          if (distance > 0 && window.location.pathname.includes("/editor")) {
            const rangeGeo = new THREE.SphereGeometry(distance, 16, 16);
            rangeWireframe = new THREE.Mesh(rangeGeo, rangeWireframeMat);
            rangeWireframe.userData.ignoreRaycast = true;
            rangeWireframe.userData.isEditorVisualAid = true;
            rangeWireframe.userData.showWhenSelected = true;
            rangeWireframe.visible = false;
            group.add(rangeWireframe);
          }
        } else if (currentType === "spot") {
          lightObj = new THREE.SpotLight(lightColor, intensity, distance, angle, penumbra, decay);

          // Wireframe cone representing spotlight beam
          if (distance > 0 && window.location.pathname.includes("/editor")) {
            const height = distance;
            const radius = height * Math.tan(angle);
            const coneGeo = new THREE.ConeGeometry(radius, height, 16, 1, true);
            coneGeo.rotateX(-Math.PI / 2);
            coneGeo.translate(0, 0, -height / 2);
            const edges = new THREE.EdgesGeometry(coneGeo);
            coneWireframe = new THREE.LineSegments(edges, new THREE.LineBasicMaterial({ color: lightColor, transparent: true, opacity: 0.25 }));
            coneWireframe.userData.ignoreRaycast = true;
            coneWireframe.userData.isEditorVisualAid = true;
            coneWireframe.userData.showWhenSelected = true;
            coneWireframe.visible = false;
            group.add(coneWireframe);
          }
        } else if (currentType === "directional") {
          lightObj = new THREE.DirectionalLight(lightColor, intensity);
          // Position directional light slightly offset
          lightObj.position.set(0, 10, 0);
        } else if (currentType === "ambient") {
          lightObj = new THREE.AmbientLight(lightColor, intensity);
        }

        if (lightObj) {
          if (currentType !== "ambient") {
            lightObj.castShadow = castShadow;
            // Optimize shadow map defaults for performance
            if (lightObj.shadow) {
              lightObj.shadow.bias = -0.001;
              lightObj.shadow.mapSize.width = 512;  // High performance light source shadows
              lightObj.shadow.mapSize.height = 512;
            }
          }
          group.add(lightObj);
          group.userData.physicalLight = lightObj;
        }
      };

      if (!this.logicProperties) this.logicProperties = {};
      if (this.logicProperties.logicKind === undefined) this.logicProperties.logicKind = "logic_light";
      if (this.logicProperties.lightType === undefined) this.logicProperties.lightType = "point";
      if (this.logicProperties.color === undefined) this.logicProperties.color = "#ffffff";
      if (this.logicProperties.intensity === undefined) this.logicProperties.intensity = 2.0;
      if (this.logicProperties.distance === undefined) this.logicProperties.distance = 15.0;
      if (this.logicProperties.decay === undefined) this.logicProperties.decay = 2.0;
      if (this.logicProperties.angle === undefined) this.logicProperties.angle = 45.0;
      if (this.logicProperties.penumbra === undefined) this.logicProperties.penumbra = 0.5;
      if (this.logicProperties.castShadow === undefined) this.logicProperties.castShadow = true;

      // Note: No collider for logic_light to avoid physical interactions.
      object3D = group;
    } else if (this.type === "camera_panel") {
      const group = new THREE.Group();
      const panelColor = this.color !== undefined ? this.color : 0x0f172a;
      const frameMat = new THREE.MeshStandardMaterial({
        color: panelColor,
        roughness: 0.5,
        metalness: 0.1
      });
      const screenMat = new THREE.MeshStandardMaterial({
        color: 0x082f49,
        emissive: 0x0284c7,
        emissiveIntensity: 0.55,
        roughness: 0.25
      });

      const frame = new THREE.Mesh(new THREE.BoxGeometry(this.scale.x, this.scale.y, this.scale.z), frameMat);
      frame.castShadow = true;
      frame.receiveShadow = true;
      group.add(frame);

      const screen = new THREE.Mesh(
        new THREE.PlaneGeometry(this.scale.x * 0.72, this.scale.z * 0.58),
        screenMat
      );
      screen.position.y = this.scale.y / 2 + 0.004;
      screen.position.z = this.scale.z * 0.08;
      screen.rotation.x = -Math.PI / 2;
      group.add(screen);

      const keyPlate = new THREE.Mesh(
        new THREE.BoxGeometry(this.scale.x * 0.3, 0.02, this.scale.z * 0.13),
        new THREE.MeshBasicMaterial({ color: 0xe5e7eb })
      );
      keyPlate.position.set(0, this.scale.y / 2 + 0.012, -this.scale.z * 0.33);
      group.add(keyPlate);

      object3D = group;

      const col = RAPIER.ColliderDesc.cuboid(this.scale.x / 2, this.scale.y / 2, this.scale.z / 2);
      collidersDesc.push(col);

      if (!this.logicProperties) this.logicProperties = {};
      if (this.logicProperties.logicKind === undefined) this.logicProperties.logicKind = "camera_panel";
      if (this.logicProperties.name === undefined) this.logicProperties.name = "Panel de Camaras";
      if (!Array.isArray(this.logicProperties.cameraIds)) this.logicProperties.cameraIds = [];
      if (this.logicProperties.holdTime === undefined) this.logicProperties.holdTime = 0;
    } else if (this.type === RANDOM_AREA || this.type === "interactive_collision" || this.type === CHECKPOINT) {
      const isArea = this.type === RANDOM_AREA;
      const isPoint = this.type === CHECKPOINT;
      const shapeType = this.scale.shapeType || "box";
      const radius = this.scale.radius || 1.0;

      let geometry: any;
      let col: any;

      if (shapeType === "sphere") {
        geometry = new THREE.SphereGeometry(radius, 16, 16);
        col = RAPIER.ColliderDesc.ball(radius);
      } else {
        geometry = new THREE.BoxGeometry(this.scale.x, this.scale.y, this.scale.z);
        col = RAPIER.ColliderDesc.cuboid(this.scale.x / 2, this.scale.y / 2, this.scale.z / 2);
      }

      const material = new THREE.MeshStandardMaterial({
        color: isPoint || isArea ? this.color : 0x0088ff,
        transparent: true,
        opacity: isArea ? this.opacity ?? 0.12 : isPoint ? this.opacity ?? 0.22 : 0.3,
        depthWrite: false,
        wireframe: false
      });
      object3D = new THREE.Mesh(geometry, material);

      if (isArea) {
        this.logicProperties = {...areaDefaults,...this.logicProperties,isTraversable:true};
        object3D.userData.ignorePlacementRaycast = true;
        object3D.userData.isSensor = true;
        this.opacity ??= 0.12;
        col.setSensor(true);
      } else if (isPoint) {
        col.setSensor(true);
        this.opacity ??= 0.22;
      } else {
        if (!this.logicProperties) this.logicProperties = {};
        if (this.logicProperties.isTraversable === undefined) this.logicProperties.isTraversable = false;
        col.setSensor(this.logicProperties.isTraversable === true);
        if (this.logicProperties.triggerOnTouch === undefined) this.logicProperties.triggerOnTouch = false;
        if (this.logicProperties.triggerOnEnter === undefined) this.logicProperties.triggerOnEnter = false;
      }

      const wiregeo = new THREE.EdgesGeometry(geometry);
      const wiremat = new THREE.LineBasicMaterial({ color: isPoint ? 0xffd166 : 0x00ffff });
      const wire = new THREE.LineSegments(wiregeo, wiremat);
      wire.userData.isEditorVisualAid = true;
      object3D.add(wire);
      collidersDesc.push(col);
      this.logicProperties ??= {};

      this.logicProperties.shapeType = shapeType;
      this.logicProperties.radius = radius;

      object3D.userData.shapeType = shapeType;
      object3D.userData.radius = radius;
    } else if (this.type === "target") {
      const group: any = new THREE.Group();

      const radius = this.scale.x / 2 || 1.0;
      const ringsCount = this.logicProperties && this.logicProperties.rings !== undefined ? this.logicProperties.rings : 3;
      const thickness = this.scale.y || 0.2;

      group.updateTargetVisuals = () => {
        while (group.children.length > 0) {
          const child: any = group.children[0];
          group.remove(child);
          if (child.geometry) child.geometry.dispose();
          if (child.material) child.material.dispose();
        }

        const currentRings = group.userData.logicProperties && group.userData.logicProperties.rings ? group.userData.logicProperties.rings : 3;
        const dynamicRadius =
          group.userData.logicProperties && group.userData.logicProperties.radius ? group.userData.logicProperties.radius : radius;

        const body = group.userData.rigidBody;
        if (body?.isValid() && body.numColliders() && dynamicRadius !== group.userData.radius) {
          body.collider(0).setRadius(dynamicRadius);
        }
        group.userData.radius = dynamicRadius;

        for (let i = 0; i < currentRings; i++) {
          const ringRadius = dynamicRadius * (1.0 - i / currentRings);

          const isRed = i % 2 === 0;
          const ringColor = isRed ? 0xff0000 : 0xffffff;

          const ringDepth = thickness + i * 0.01;

          const geo = new THREE.CylinderGeometry(ringRadius, ringRadius, ringDepth, 32);

          const mat = new THREE.MeshStandardMaterial({
            color: ringColor,
            roughness: 0.8,
            metalness: 0.1
          });

          const mesh = new THREE.Mesh(geo, mat);
          mesh.castShadow = true;
          mesh.position.y = i * 0.001;

          mesh.userData.ringIndex = i;

          group.add(mesh);
        }
      };

      group.userData.logicProperties = this.logicProperties || {};
      group.updateTargetVisuals();

      object3D = group;

      const initialRadius = this.logicProperties && this.logicProperties.radius ? this.logicProperties.radius : radius;
      const col = RAPIER.ColliderDesc.cylinder(thickness / 2, initialRadius);
      collidersDesc.push(col);
    } else if (this.type === "gravity_pad") {
      const geometry = new THREE.BoxGeometry(this.scale.x, this.scale.y, this.scale.z);
      const padColor = this.color !== undefined ? this.color : 0x2f75ff;
      const material = new THREE.MeshStandardMaterial({
        color: padColor,
        roughness: 0.72,
        emissive: 0x123a88,
        emissiveIntensity: 0.45
      });

      object3D = new THREE.Mesh(geometry, material);
      object3D.receiveShadow = true;

      const ring = new THREE.Mesh(
        new THREE.TorusGeometry(Math.min(this.scale.x, this.scale.z) * 0.26, 0.025, 8, 36),
        new THREE.MeshBasicMaterial({ color: 0x9be7ff, transparent: true, opacity: 0.85 })
      );
      ring.rotation.x = Math.PI / 2;
      ring.position.y = this.scale.y / 2 + 0.025;
      object3D.add(ring);

      const arrow = new THREE.ArrowHelper(
        new THREE.Vector3(0, 0, -1),
        new THREE.Vector3(0, this.scale.y / 2 + 0.05, this.scale.z * 0.28),
        Math.min(this.scale.x, this.scale.z) * 0.45,
        0xffffff,
        0.24,
        0.16
      );
      arrow.userData.isGravityPadArrow = true;
      object3D.add(arrow);

      const col = RAPIER.ColliderDesc.cuboid(this.scale.x / 2, this.scale.y / 2, this.scale.z / 2).setSensor(true);
      collidersDesc.push(col);

      if (!this.logicProperties) this.logicProperties = {};
      if (this.logicProperties.name === undefined) this.logicProperties.name = "Pad de Gravedad";
      if (this.logicProperties.gravityOrientation === undefined) this.logicProperties.gravityOrientation = "up";
      if (this.logicProperties.transitionDuration === undefined) this.logicProperties.transitionDuration = 0.8;
      if (this.logicProperties.cooldown === undefined) this.logicProperties.cooldown = 0.35;
      this.logicProperties.gravityOrientation = normalizeGravityOrientation(this.logicProperties.gravityOrientation);
    } else if (this.type === "impulse_jump" || this.type === "impulse_lateral") {
      const isJump = this.type === "impulse_jump";
      const padHeight = this.scale.y !== undefined ? this.scale.y : 0.10;
      this.scale.y = padHeight;
      const geometry = new THREE.BoxGeometry(this.scale.x, this.scale.y, this.scale.z);
      const defaultColor = isJump ? 0x00ffff : 0x00ff00;
      const padColor = this.color !== undefined ? this.color : defaultColor;

      const parsedColor = new THREE.Color(padColor);
      const emissiveColor = parsedColor.clone().multiplyScalar(0.25);

      const material = new THREE.MeshStandardMaterial({
        color: padColor,
        roughness: 0.8,
        emissive: emissiveColor,
        emissiveIntensity: 0.35
      });

      object3D = new THREE.Mesh(geometry, material);
      object3D.receiveShadow = true;

      const defaultTexture = isJump ? "/assets/textures/salto.png" : "/assets/textures/impulso.png";
      const texturePath = (this.logicProperties && this.logicProperties.customImage)
        ? this.logicProperties.customImage
        : defaultTexture;

      const arrowGeometry = new THREE.PlaneGeometry(this.scale.x * 0.8, this.scale.z * 0.8);
      const arrowMaterial = new THREE.MeshBasicMaterial({
        transparent: true,
        opacity: 0.85,
        side: THREE.DoubleSide
      });
      const arrowMesh = new THREE.Mesh(arrowGeometry, arrowMaterial);
      arrowMesh.name = "padArrowMesh";
      arrowMesh.userData.isPadArrow = true;
      arrowMesh.userData.currentLoadedTex = texturePath;
      arrowMesh.position.y = this.scale.y / 2 + 0.005;
      arrowMesh.rotation.x = -Math.PI / 2;
      if (!isJump) arrowMesh.rotation.z = 0;
      if (this.logicProperties && this.logicProperties.showImage === false) {
        arrowMesh.visible = false;
      }
      object3D.add(arrowMesh);
      mapDecal(scene, arrowMesh, texturePath);

      const col = RAPIER.ColliderDesc.cuboid(this.scale.x / 2, this.scale.y / 2, this.scale.z / 2).setSensor(true);
      collidersDesc.push(col);

      if (!this.logicProperties) this.logicProperties = {};
      if (this.logicProperties.strength === undefined) this.logicProperties.strength = isJump ? 25 : 40;
      if (this.logicProperties.cooldown === undefined) this.logicProperties.cooldown = 0.25;
      this.logicProperties.padKind = isJump ? "jump" : "lateral";
      if (this.logicProperties.showImage === undefined) this.logicProperties.showImage = true;
    } else if (this.type === "impulse_neon") {
      const padHeight = this.scale.y !== undefined ? this.scale.y : 0.10;
      this.scale.y = padHeight;
      const geometry = new THREE.BoxGeometry(this.scale.x, this.scale.y, this.scale.z);
      const frameColor = this.color !== undefined ? this.color : 0x242830;
      const material = new THREE.MeshStandardMaterial({
        color: frameColor,
        roughness: 0.45,
        metalness: 0.75
      });

      object3D = new THREE.Mesh(geometry, material);
      object3D.receiveShadow = true;

      new NeonImpulseVisual(object3D, this.scale);

      const col = RAPIER.ColliderDesc.cuboid(this.scale.x / 2, this.scale.y / 2, this.scale.z / 2).setSensor(true);
      collidersDesc.push(col);

      if (!this.logicProperties) this.logicProperties = {};
      if (this.logicProperties.strength === undefined) this.logicProperties.strength = 40;
      if (this.logicProperties.cooldown === undefined) this.logicProperties.cooldown = 0.25;
      this.logicProperties.padKind = "lateral";
      if (!this.logicProperties.name) this.logicProperties.name = "Pad Neón de Impulso";
      if (this.logicProperties.arrowColumnsMode === undefined) this.logicProperties.arrowColumnsMode = "auto";
      if (this.logicProperties.arrowColumns === undefined) this.logicProperties.arrowColumns = 2;
      if (this.logicProperties.arrowSpanMode === undefined) this.logicProperties.arrowSpanMode = "clamped";
      if (this.logicProperties.ovalDensity === undefined) this.logicProperties.ovalDensity = 14;
    } else if (this.type === "fuel_zone") {
      this.logicProperties = { ...this.logicProperties, ...normalizeFuelZone(this.logicProperties) };
      this.opacity ??= 0.14;
      const geometry = new THREE.BoxGeometry(this.scale.x, this.scale.y, this.scale.z);
      object3D = new THREE.Mesh(geometry, new THREE.MeshStandardMaterial({
        color: this.color ?? 0x19c99a, transparent: true, opacity: this.opacity ?? .14,
        emissive: 0x075c47, emissiveIntensity: .3, depthWrite: false, roughness: .6
      }));
      collidersDesc.push(RAPIER.ColliderDesc.cuboid(this.scale.x / 2, this.scale.y / 2, this.scale.z / 2).setSensor(true));
    } else if (this.type === "farming_zone") {
      const geometry = new THREE.BoxGeometry(this.scale.x, this.scale.y, this.scale.z);
      const material = new THREE.MeshStandardMaterial({
        color: this.color || 0xff4500,
        roughness: 0.8,
        transparent: true,
        opacity: this.opacity !== undefined ? this.opacity : 0.7,
        emissive: 0x552000,
        emissiveIntensity: 0.25
      });

      object3D = new THREE.Mesh(geometry, material);
      object3D.receiveShadow = true;

      const col = RAPIER.ColliderDesc.cuboid(this.scale.x / 2, this.scale.y / 2, this.scale.z / 2).setSensor(true);
      collidersDesc.push(col);

      if (!this.logicProperties) this.logicProperties = {};
      if (this.logicProperties.spawnInterval === undefined) this.logicProperties.spawnInterval = 1.0;
      if (this.logicProperties.itemsPerSpawn === undefined) this.logicProperties.itemsPerSpawn = 1;
      if (this.logicProperties.itemValue === undefined) this.logicProperties.itemValue = 1;
    } else if (this.type === "ladder") {
      const height = this.scale.y;
      const width = this.scale.x;

      const group = new THREE.Group();
      const mat = new THREE.MeshStandardMaterial({ color: this.color, roughness: 0.7 });

      const railGeo = new THREE.BoxGeometry(0.1, height, 0.1);
      const leftRail = new THREE.Mesh(railGeo, mat);
      leftRail.position.set(-width / 2, 0, 0);

      const rightRail = new THREE.Mesh(railGeo, mat);
      rightRail.position.set(width / 2, 0, 0);

      leftRail.castShadow = true;
      leftRail.receiveShadow = true;
      rightRail.castShadow = true;
      rightRail.receiveShadow = true;

      group.add(leftRail);
      group.add(rightRail);

      const rungCount = Math.floor(height / 0.4);
      const rungGeo = new THREE.CylinderGeometry(0.04, 0.04, width, 8);
      rungGeo.rotateZ(Math.PI / 2);

      for (let i = 0; i < rungCount; i++) {
        const rung = new THREE.Mesh(rungGeo, mat);
        rung.position.set(0, -height / 2 + (i + 1) * 0.4, 0);
        rung.castShadow = true;
        group.add(rung);
      }

      object3D = group;

      object3D.bounds = new THREE.Box3();

      object3D.userData.isLadder = true;

      object3D.userData.needsBoundsUpdate = true;

      const col = RAPIER.ColliderDesc.cuboid(width / 2, height / 2, 0.2).setSensor(true);
      collidersDesc.push(col);

      const railHalfW = 0.05;
      const railHalfH = height / 2;
      const railHalfD = 0.05;

      const leftRailCol = RAPIER.ColliderDesc.cuboid(railHalfW, railHalfH, railHalfD).setTranslation(-width / 2, 0, 0);
      collidersDesc.push(leftRailCol);

      const rightRailCol = RAPIER.ColliderDesc.cuboid(railHalfW, railHalfH, railHalfD).setTranslation(width / 2, 0, 0);
      collidersDesc.push(rightRailCol);
    } else if (this.type === "gravity_sphere") {
      const radius = this.scale.radius !== undefined ? this.scale.radius : (this.scale.x / 2 || 0.75);
      const geometry = new THREE.SphereGeometry(radius, 32, 32);
      const matColor = this.color !== undefined ? this.color : 0x9C27B0;
      const material = new THREE.MeshStandardMaterial({
        color: matColor,
        roughness: 0.2,
        metalness: 0.8,
        emissive: 0x4a148c,
        emissiveIntensity: 0.4
      });
      const mesh = new THREE.Mesh(geometry, material);
      mesh.castShadow = true;
      mesh.receiveShadow = true;

      const ring = new THREE.Mesh(
        new THREE.TorusGeometry(radius * 1.2, 0.05, 16, 100),
        new THREE.MeshBasicMaterial({ color: 0xe040fb, transparent: true, opacity: 0.8 })
      );
      ring.rotation.x = Math.PI / 2;
      mesh.add(ring);

      object3D = mesh;

      const col = RAPIER.ColliderDesc.ball(radius);
      collidersDesc.push(col);

      if (!this.logicProperties) this.logicProperties = {};
      if (this.logicProperties.holdTime === undefined) this.logicProperties.holdTime = 0.5;
      if (this.logicProperties.oneShot === undefined) this.logicProperties.oneShot = false;
      if (this.logicProperties.pulsationMode === undefined) this.logicProperties.pulsationMode = false;
      if (this.logicProperties.triggered === undefined) this.logicProperties.triggered = false;
    } else if (this.type === "sphere") {
      const radius = this.scale.radius !== undefined ? this.scale.radius : (this.scale.x / 2 || 1.0);
      const geometry = new THREE.SphereGeometry(radius, 32, 32);
      const material = new THREE.MeshStandardMaterial({
        color: this.color,
        transparent: this.opacity !== undefined && this.opacity < 1.0,
        opacity: this.opacity !== undefined ? this.opacity : 1.0
      });
      object3D = new THREE.Mesh(geometry, material);
      object3D.castShadow = true;
      object3D.receiveShadow = true;

      const col = RAPIER.ColliderDesc.ball(radius);
      collidersDesc.push(col);

      object3D.userData.shapeType = "sphere";
      object3D.userData.radius = radius;
    } else if (this.type === "cylinder") {
      const radius = this.scale.radius !== undefined ? this.scale.radius : (this.scale.x / 2 || 1.0);
      const height = this.scale.y || 1.0;
      const geometry = new THREE.CylinderGeometry(radius, radius, height, 32);
      const material = new THREE.MeshStandardMaterial({
        color: this.color,
        transparent: this.opacity !== undefined && this.opacity < 1.0,
        opacity: this.opacity !== undefined ? this.opacity : 1.0
      });
      object3D = new THREE.Mesh(geometry, material);
      object3D.castShadow = true;
      object3D.receiveShadow = true;

      const col = RAPIER.ColliderDesc.cylinder(height / 2, radius);
      collidersDesc.push(col);

      object3D.userData.shapeType = "cylinder";
      object3D.userData.radius = radius;
    } else if (this.type === "circle") {
      const radius = this.scale.radius !== undefined ? this.scale.radius : (this.scale.x / 2 || 1.0);
      const height = this.scale.y !== undefined ? this.scale.y : 0.05;
      const geometry = new THREE.CylinderGeometry(radius, radius, height, 32);
      const material = new THREE.MeshStandardMaterial({
        color: this.color,
        transparent: this.opacity !== undefined && this.opacity < 1.0,
        opacity: this.opacity !== undefined ? this.opacity : 1.0
      });
      object3D = new THREE.Mesh(geometry, material);
      object3D.castShadow = true;
      object3D.receiveShadow = true;

      const col = RAPIER.ColliderDesc.cylinder(height / 2, radius);
      collidersDesc.push(col);

      object3D.userData.shapeType = "circle";
      object3D.userData.radius = radius;
    } else if (this.type === "cone") {
      const radius = this.scale.radius !== undefined ? this.scale.radius : (this.scale.x / 2 || 1.0);
      const height = this.scale.y || 1.0;
      const geometry = new THREE.ConeGeometry(radius, height, 32);
      const material = new THREE.MeshStandardMaterial({
        color: this.color,
        transparent: this.opacity !== undefined && this.opacity < 1.0,
        opacity: this.opacity !== undefined ? this.opacity : 1.0
      });
      object3D = new THREE.Mesh(geometry, material);
      object3D.castShadow = true;
      object3D.receiveShadow = true;

      const col = RAPIER.ColliderDesc.cone(height / 2, radius);
      collidersDesc.push(col);

      object3D.userData.shapeType = "cone";
      object3D.userData.radius = radius;
    } else if (this.type === "spiked_floor") {
      const group = new THREE.Group();
      const baseGeo = new THREE.BoxGeometry(this.scale.x, this.scale.y, this.scale.z);
      const material = new THREE.MeshStandardMaterial({
        color: this.color,
        transparent: this.opacity !== undefined && this.opacity < 1.0,
        opacity: this.opacity !== undefined ? this.opacity : 1.0
      });
      const baseMesh = new THREE.Mesh(baseGeo, material);
      baseMesh.castShadow = true;
      baseMesh.receiveShadow = true;
      group.add(baseMesh);

      const spikeRadius = this.scale.spikeRadius !== undefined ? this.scale.spikeRadius : 0.15;
      const spikeHeight = this.scale.spikeHeight !== undefined ? this.scale.spikeHeight : 0.4;
      const spikeSpacing = this.scale.spikeSpacing !== undefined ? this.scale.spikeSpacing : 0.5;
      const spikeColor = this.scale.spikeColor !== undefined ? this.scale.spikeColor : "#dc2626";
      const spikeTexturePath = this.scale.spikeTexturePath || null;

      const buffer = spikeRadius * 1.5;
      const availableW = this.scale.x - 2 * buffer;
      const availableD = this.scale.z - 2 * buffer;

      const numX = availableW > 0 ? Math.max(1, Math.floor(availableW / spikeSpacing) + 1) : 1;
      const numZ = availableD > 0 ? Math.max(1, Math.floor(availableD / spikeSpacing) + 1) : 1;

      const spikeGeo = new THREE.ConeGeometry(spikeRadius, spikeHeight, 8);
      const spikeMat = new THREE.MeshStandardMaterial({
        color: new THREE.Color(spikeColor),
        roughness: 0.8
      });

      for (let i = 0; i < numX; i++) {
        for (let j = 0; j < numZ; j++) {
          let xPos = 0;
          if (numX > 1) {
            xPos = -availableW / 2 + (i * (availableW / (numX - 1)));
          } else {
            xPos = 0;
          }

          let zPos = 0;
          if (numZ > 1) {
            zPos = -availableD / 2 + (j * (availableD / (numZ - 1)));
          } else {
            zPos = 0;
          }

          const spike = new THREE.Mesh(spikeGeo, spikeMat);
          spike.userData.isSpike = true;
          spike.position.set(xPos, this.scale.y / 2 + spikeHeight / 2, zPos);
          spike.castShadow = true;
          spike.receiveShadow = true;
          group.add(spike);
        }
      }

      if (spikeTexturePath) mapDecal(scene, group, spikeTexturePath, true);

      object3D = group;

      const col = RAPIER.ColliderDesc.cuboid(this.scale.x / 2, this.scale.y / 2, this.scale.z / 2);
      collidersDesc.push(col);

      if (!this.logicProperties) this.logicProperties = {};
      if (this.logicProperties.enableDamage === undefined) this.logicProperties.enableDamage = true;
      if (this.logicProperties.damage === undefined) this.logicProperties.damage = 10;
      if (this.logicProperties.damageCooldown === undefined) this.logicProperties.damageCooldown = 0.5;

      object3D.userData.shapeType = "spiked_floor";
    } else if (this.type === "tube") {
      const radius = this.scale.radius !== undefined ? this.scale.radius : 0.5;
      const segments = getTubeSegments(this.scale);

      const group = new THREE.Group();
      let parentGroup = group;

      for (let i = 0; i < segments.length; i++) {
        const seg = segments[i];
        const segLength = seg.length || 2.0;

        const segColor = seg.color !== undefined ? seg.color : this.color;
        const segOpacity = seg.opacity !== undefined ? seg.opacity : (this.opacity !== undefined ? this.opacity : 1.0);
        const segTexSettings = seg.textureSettings || this.textureSettings;

        const material = new THREE.MeshStandardMaterial({
          color: segColor,
          transparent: segOpacity < 1.0,
          opacity: segOpacity
        });

        // Cylinder mesh
        const cylGeo = new THREE.CylinderGeometry(radius, radius, segLength, 32);
        const mesh = new THREE.Mesh(cylGeo, material);
        mesh.castShadow = true;
        mesh.receiveShadow = true;
        mesh.userData.isTubeSegment = true;
        mesh.userData.segmentIndex = i;
        mesh.position.set(0, segLength / 2, 0);
        parentGroup.add(mesh);

        // Load segment texture asynchronously
        const segTexPath = seg.texturePath || this.texturePath;
        if (segTexPath) mapSurface(scene, mesh, segTexPath, this.scale, segTexSettings);

        let elbowMesh: THREE.Mesh | null = null;
        if (i < segments.length - 1) {
          const elbowGeo = new THREE.SphereGeometry(radius, 32, 32);
          elbowMesh = new THREE.Mesh(elbowGeo, material);
          elbowMesh.castShadow = true;
          elbowMesh.receiveShadow = true;
          elbowMesh.userData.isTubeElbow = true;
          elbowMesh.userData.segmentIndex = i;
          elbowMesh.position.set(0, segLength, 0);
          parentGroup.add(elbowMesh);

          if (segTexPath) mapSurface(scene, elbowMesh, segTexPath, this.scale, segTexSettings);

          const nextSeg = segments[i + 1];
          const childGroup = new THREE.Group();
          childGroup.position.set(0, segLength, 0);
          childGroup.rotation.set(
            (nextSeg.bendAngleX || 0) * Math.PI / 180,
            (nextSeg.bendAngleY || 0) * Math.PI / 180,
            0,
            "YXZ"
          );
          childGroup.userData.isTubeGroup = true;
          childGroup.userData.segmentIndex = i + 1;
          parentGroup.add(childGroup);
          parentGroup = childGroup;
        }
      }

      object3D = group;

      // Extract absolute local matrices to register colliders in Rapier
      group.updateMatrixWorld(true);
      group.traverse((child: any) => {
        if (child.isMesh && (child.userData.isTubeSegment || child.userData.isTubeElbow)) {
          const localMat = group.matrixWorld.clone().invert().multiply(child.matrixWorld);
          const pos = new THREE.Vector3();
          const quat = new THREE.Quaternion();
          const scaleVec = new THREE.Vector3();
          localMat.decompose(pos, quat, scaleVec);

          if (child.userData.isTubeSegment) {
            const idx = child.userData.segmentIndex;
            const segLength = segments[idx].length || 2.0;
            const col = RAPIER.ColliderDesc.cylinder(segLength / 2, radius)
              .setTranslation(pos.x, pos.y, pos.z)
              .setRotation(quat);
            collidersDesc.push(col);
          } else if (child.userData.isTubeElbow) {
            const col = RAPIER.ColliderDesc.ball(radius)
              .setTranslation(pos.x, pos.y, pos.z);
            collidersDesc.push(col);
          }
        }
      });

      object3D.userData.shapeType = "tube";
    } else {
      const geometry = new THREE.BoxGeometry(this.scale.x, this.scale.y, this.scale.z);
      const material = new THREE.MeshStandardMaterial({
        color: this.color,
        transparent: this.opacity !== undefined && this.opacity < 1.0,
        opacity: this.opacity !== undefined ? this.opacity : 1.0
      });
      object3D = new THREE.Mesh(geometry, material);
      object3D.castShadow = true;
      object3D.receiveShadow = true;

      const col = RAPIER.ColliderDesc.cuboid(this.scale.x / 2, this.scale.y / 2, this.scale.z / 2);
      collidersDesc.push(col);
    }

    const curvedGeometry = createCurvedGeometry(this.type, this.scale, this.textureSettings);
    if (curvedGeometry && object3D.isMesh) {
      object3D.geometry.dispose();
      object3D.geometry = curvedGeometry;
      this.scale = { ...this.scale, curvature: resolveCurvature(this.type, this.scale) };
      collidersDesc.length = 0;
      collidersDesc.push(curvatureCollider(curvedGeometry, RAPIER));
    }

    object3D.position.copy(position);
    const surfaceAlignedTypes = ["interaction_button", "target", "gravity_pad", "impulse_jump", "impulse_lateral", "impulse_neon", "farming_zone", "fuel_zone", "logic_camera", "camera_panel", "camera_prop", "viper_actor", "cone", "spiked_floor", "grass"];
    const isSurfaceAligned = surfaceAlignedTypes.includes(this.type);
    if (!isSurfaceAligned && this.type !== "motorbike" && this.type !== "spawn_point" && this.type !== "tube" && !isCenterPosition) {
      object3D.position.y += this.scale.y / 2;
    }

    object3D.rotation.copy(rotation);
    object3D.scale.set(1, 1, 1);

    // Tubes have one binding per segment. Applying a second texture to the
    // whole group would overwrite local choices as requests finish.
    if (this.texturePath && this.type !== "tube" && this.type !== "road_track") {
      mapSurface(scene, object3D, this.texturePath, this.scale, this.textureSettings);
    }

    object3D.userData.isEditableMapObject = true;
    object3D.userData.isMapObject = true;
    object3D.userData.mapObjectType = this.type;
    object3D.userData.customName = this.name || "";
    object3D.userData.uuid = THREE.MathUtils.generateUUID();
    object3D.userData.originalUUID = object3D.userData.uuid;
    object3D.userData.color = this.color;
    object3D.userData.opacity = this.opacity !== undefined ? this.opacity : 1.0;
    object3D.userData.originalScale = { ...this.scale };
    object3D.userData.originalRotY = object3D.rotation.y;
    object3D.userData.texturePath = this.texturePath;
    object3D.userData.textureAssetId = this.textureAssetId;
    object3D.userData.textureSettings = { ...this.textureSettings };

    if (this.type === CHECKPOINT) {
      const props = checkpointSettings(scene, this.logicProperties);
      object3D.userData.logicProperties = props;
      object3D.userData.customName = props.name;
    } else if (this.logicProperties) {
      object3D.userData.logicProperties = this.type === "viper_actor" ? structuredClone(this.logicProperties) : { ...this.logicProperties };
      if (blockState && this.type === blockType) object3D.userData.logicProperties.blockState = { ...blockState };
      if (this.type === 'motorbike') object3D.userData.logicProperties.gravityOrientation = orientationFromRotation(object3D.quaternion);
    }

    // Type-specific normalizers may rebuild the logic settings.
    if (randomAreaId) (object3D.userData.logicProperties ??= {}).randomAreaId = randomAreaId;

    if (typeof object3D.updateLogicCameraVisuals === "function") {
      object3D.updateLogicCameraVisuals();
    }

    if (typeof object3D.updateLightVisuals === "function") {
      object3D.updateLightVisuals();
    }

    if (this.type===PAINT_AREA){
      object3D.userData.customName=this.logicProperties.name||"Área de pintura";
      updateAreaVisual(object3D);
      scene.add(object3D);
      return;
    }
    if (this.type === "fuel_zone") object3D.fuelZoneVisual = new FuelZoneVisual(object3D, this.scale);

    if (this.type === RANDOM_AREA) radiusGuide(object3D);
    updateMapBorder(object3D);
    scene.add(object3D);

    // Roads create their own body in the constructor. Apply the final saved pose
    // after the generic loader has assigned position, rotation and logic properties.
    if (this.type === "road_track") {
      object3D.syncTransformFromMesh();
      if (object3D.roadSettings.structures) object3D.rebuildRoadPhysics();
    }

    if (this.type !== "road_track" && this.type !== "viper_actor" && world && RAPIER) {
      const bodyDesc = RAPIER.RigidBodyDesc.fixed()
        .setTranslation(object3D.position.x, object3D.position.y, object3D.position.z)
        .setRotation(object3D.quaternion);

      const rigidBody = world.createRigidBody(bodyDesc);

      object3D.userData.rigidBody = rigidBody;
      if (this.type === "target") targetBodies.set(rigidBody, object3D);

      collidersDesc.forEach((col: any) => {
        const collider = world.createCollider(col, rigidBody);
        if (this.logicProperties?.isTraversable === true) collider.setSensor(true);
      });
      if (this.logicProperties?.door) syncDoorBody(rigidBody, this.logicProperties);

      if (this.type === "motorbike") {
        motorbikeBodies.set(rigidBody, object3D);
        object3D.userData.spawnPosition = object3D.position.clone();
        object3D.userData.spawnQuaternion = object3D.quaternion.clone();
      }
    }

    if (object3D.userData.needsBoundsUpdate) {
      object3D.updateMatrix();

      object3D.matrixWorld.copy(object3D.matrix);
      const children = object3D.children;
      for (let i = 0, l = children.length; i < l; i++) {
        children[i].updateMatrixWorld(true);
      }

      object3D.bounds.setFromObject(object3D);

      object3D.bounds.max.y += 0.5;
      object3D.bounds.expandByScalar(0.5);
    }

    if (this.type !== blockType) console.log(`Spawned ${this.type} at`, position);
    return object3D;
  }
}
