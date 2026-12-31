import * as THREE from 'three';
import type { JavaItem } from './JavaItem';
import type { SpriteLibrary } from './Sprite';

export type Motion = 'eat' | 'strike' | 'draw' | 'cast' | 'look' | 'thrust' | 'lift';
export class Hands {
  private view = new THREE.Group();
  private sprite = new THREE.Group();
  private held = new THREE.Group();
  private arm?: THREE.Mesh<THREE.BufferGeometry, THREE.MeshBasicMaterial>;
  private time = 0;
  private lift = 0;
  private id = '';
  private library?: SpriteLibrary;
  private item?: JavaItem;
  private zoom?: number;
  private scale = new THREE.Vector3();
  private hidden = new Set<THREE.Object3D>();
  private showArms() {
    for (const part of this.hidden) part.visible = true;
    this.hidden.clear();
  }
  constructor(
    private player: any,
    private game?: any,
  ) {
    this.view.name = 'Mano · Java';
    this.held.name = 'Mano · Java (personaje)';
    this.view.add(this.sprite);
  }
  private attach(camera: THREE.PerspectiveCamera, skin: any) {
    if (this.view.parent !== camera) {
      if (!camera.parent) this.game.sceneManager.scene.add(camera);
      camera.add(this.view);
    }
    if (!this.arm && skin.leftArm) {
      const geo = skin.createBoxGeometryWithUVs(4, 12, 4, 32, 48);
      const mat = new THREE.MeshBasicMaterial({
        map: skin.leftArm.material.map,
        alphaTest: 0.3,
        depthTest: false,
        depthWrite: false,
        fog: false,
        transparent: true,
        toneMapped: false,
      });
      const arm = (this.arm = new THREE.Mesh(geo, mat));
      arm.scale.setScalar(0.015);
      arm.position.set(0.013, -0.069, 0.067);
      arm.rotation.set(-0.98, 0.4, 0.22);
      arm.renderOrder = 9999;
      arm.raycast = () => {};
      arm.userData.ignoreRaycast = true;
      this.view.add(arm);
    }
    if (this.arm) this.arm.material.map = skin.leftArm.material.map;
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
  update(dt: number, item: JavaItem | undefined, art: SpriteLibrary, action?: Motion, t = 0) {
    const g = this.game,
      player = this.player,
      cam = g?.sceneManager.camera,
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
      this.view.visible = false;
      this.held.removeFromParent();
      this.item = undefined;
      return;
    }
    if (this.item !== item) {
      this.lift = 1;
      this.item = item;
    }
    this.lift = Math.max(0, this.lift - 4.6 * dt);
    this.time += dt;
    const info = item.entry;
    const id =
      action === 'draw'
        ? 'bow_pulling_' + Math.min(2, Math.floor(t * 3))
        : action === 'cast'
          ? 'fishing_rod_cast'
          : info.kind === 'spear' && art.resources.has('minecraft/textures/item/' + item.key + '_in_hand.png')
            ? item.key + '_in_hand'
            : item.key;
    if (this.id !== id || this.library !== art) {
      if (this.library !== art) {
        this.held.clear();
        this.sprite.clear();
      }
      this.id = id;
      this.library = art;
      if (id === 'bow') for (let n = 0; n < 3; n++) void art.get('bow_pulling_' + n);
      void art.show(this.held, id);
      void art.show(this.sprite, id, true);
    }
    const swing = Math.sin(t * Math.PI),
      bite = action === 'eat' ? Math.min(1, swing * 2.8) : 0;
    const pulse = bite * Math.sin(t * Math.PI * 8),
      hit = action === 'strike' ? swing : 0;
    const thrust = action === 'thrust' ? swing : 0,
      draw = action === 'draw' ? t : 0;
    const lift = action === 'lift' || action === 'cast' ? swing : 0;
    const handle = info.tool || ['trident', 'mace', 'fishing_rod', 'brush'].includes(item.key);
    const spear = info.kind === 'spear';
    this.view.visible = first && action !== 'look';
    if (first) {
      this.attach(cam, skin);
      if (player.currentType === 'skin')
        for (const part of [skin.leftArmGroup, skin.rightArmGroup]) {
          if (part?.visible) {
            this.hidden.add(part);
            part.visible = false;
          }
        }
      const phase = this.time * (player.isRunning ? 13 : 9);
      const moving = g.inputManager?.keys;
      const walk = moving && (moving.forward || moving.backward || moving.left || moving.right);
      const bob = walk ? 0.012 * Math.sin(phase) : 0.003 * Math.sin(this.time * 2.8);
      const depth = 0.46,
        framing = (Math.tan(THREE.MathUtils.degToRad(cam.fov * 0.5)) * depth) / cam.zoom;
      const size = (framing / 0.35) * Math.min(1, cam.aspect / 1.1);
      this.view.scale.setScalar(size);
      this.view.position.set(
        framing * Math.min(0.78, cam.aspect * 0.54) +
          size * (bob - 0.2 * bite - 0.17 * hit - 0.13 * draw - 0.115 * thrust),
        framing * -0.63 +
          size *
            (bob + 0.155 * bite + 0.023 * pulse + 0.09 * draw + 0.064 * lift - 0.05 * hit - 0.21 * this.lift),
        -depth + size * (0.13 * bite + 0.04 * draw - 0.11 * thrust),
      );
      this.view.rotation.set(
        -0.1 - 0.7 * hit - 0.15 * lift,
        0.12 + 0.45 * draw,
        0.15 - 0.12 * bite + 0.18 * draw + 0.6 * hit,
      );
      this.sprite.rotation.set(-0.14, -0.53, handle ? 0.28 - 0.13 * pulse : -0.18 + 0.18 * pulse);
      this.sprite.scale.setScalar(spear ? 0.51 : handle || info.weapon ? 0.31 : 0.236);
      if (spear) this.sprite.scale.x *= -1;
      this.sprite.position.set(handle ? 0.05 : 0, handle ? 0.105 : 0.053, -0.012);
      this.held.visible = false;
    } else {
      const poly = player.currentType === 'polygon' ? player.polygonModel : null;
      const glb = player.currentType === 'glb' ? player.glbModel : null;
      const arm = glb ? (glb.swordHand ?? glb.model) : (poly?.polyLeftArm ?? skin.leftArmGroup);
      if (!arm) return;
      if (arm !== this.held.parent) arm.add(this.held);
      this.held.visible = true;
      if (!glb && !skin.emotePlayer?.active) {
        arm.rotation.x =
          -0.65 -
          0.9 * draw -
          1.58 * bite +
          0.12 * pulse -
          0.85 * thrust -
          0.55 * lift -
          1.45 * Math.sin(Math.PI * t * 1.45) * (action === 'strike' ? 1 : 0);
        arm.rotation.z = -0.1 - 0.36 * bite - 0.35 * hit;
      }
      this.held.position.set(-0.055, poly ? -0.66 : -0.54, 0.12 + thrust * 0.16 + (handle ? 0.09 : 0));
      this.held.rotation.set(0.4 - 0.45 * hit, -0.95, handle ? -0.18 : 0);
      this.held.scale.setScalar(spear ? 1.15 : handle || info.weapon ? 0.73 : 0.44);
      if (glb) {
        const scale = Math.max(0.0001, Math.abs(arm.getWorldScale(this.scale).x));
        if (glb.swordHand) this.held.position.set(0, 0, 0.08 + 0.16 * thrust);
        else this.held.position.set(-0.4, 1 + 0.3 * hit, 0.35 + 0.16 * thrust);
        this.held.position.divideScalar(scale);
        this.held.scale.divideScalar(scale);
      }
      if (spear) this.held.scale.x *= -1;
    }
  }
  dispose() {
    this.showArms();
    this.setZoom(false);
    this.view.removeFromParent();
    this.held.removeFromParent();
    this.arm?.geometry.dispose();
    this.arm?.material.dispose();
  }
}
