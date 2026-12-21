import * as THREE from "three";
import { normalizeRim, playerRim, viewerAllowed, type RimSettings, type RimGroup } from "./RimSettings";
import { rimMaterial, styleRim } from "./RimMaterial";
import type { Game } from "../Game";

export class RimPulse {
  start = -Infinity;
  next = 0;

  trigger(config: RimSettings, now: number) {
    if (!config.enabled || now < this.next) return false;
    this.start = now;
    this.next = now + config.duration + config.cooldown;
    return true;
  }

  value(config: RimSettings, now: number) {
    if (!config.enabled) return 0;
    if (config.auto && now >= this.next) this.trigger(config,now);
    const elapsed = now - this.start;
    if (elapsed < 0 || elapsed >= config.duration) return 0;
    const fade = Math.min(0.35,config.duration*0.3);
    return THREE.MathUtils.smoothstep(Math.min(elapsed,config.duration-elapsed),0,fade);
  }
}

// Share source geometry, skinning and morphs without adding anything to the map,
// changing its materials, collider hierarchy, animation or serialized state.
function makeProxy(mesh: THREE.Mesh, material: THREE.Material) {
  const proxy = mesh instanceof THREE.SkinnedMesh ? new THREE.SkinnedMesh(mesh.geometry,material)
    : mesh instanceof THREE.InstancedMesh ? new THREE.InstancedMesh(mesh.geometry,material,0)
    : new THREE.Mesh(mesh.geometry,material);
  proxy.matrixAutoUpdate = proxy.matrixWorldAutoUpdate = false;
  proxy.matrixWorld = mesh.matrixWorld;
  proxy.layers = mesh.layers;
  proxy.morphTargetInfluences = mesh.morphTargetInfluences;
  if (proxy instanceof THREE.SkinnedMesh && mesh instanceof THREE.SkinnedMesh) {
    proxy.skeleton = mesh.skeleton;
    proxy.bindMatrix = mesh.bindMatrix;
    proxy.bindMatrixInverse = mesh.bindMatrixInverse;
    proxy.frustumCulled = false;
  }
  if (proxy instanceof THREE.InstancedMesh && mesh instanceof THREE.InstancedMesh) {
    proxy.instanceMatrix = mesh.instanceMatrix;
    proxy.frustumCulled = false;
  }
  proxy.onBeforeRender = (_renderer,_scene,_camera,_geometry,mat) => {
    const source = (Array.isArray(mesh.material) ? mesh.material[0] : mesh.material) as THREE.MeshStandardMaterial;
    const shader = mat as THREE.ShaderMaterial;
    const map = source?.alphaTest > 0 ? source.map : null;
    shader.uniforms.maskMap.value = map;
    shader.uniforms.cutoff.value = map ? source.alphaTest : 0;
    if (map) shader.uniforms.maskTransform.value.copy(map.matrix);
    shader.uniformsNeedUpdate = true;
  };
  return proxy;
}

export class RimSystem {
  private config = normalizeRim();
  private pulse = new RimPulse();
  private targets = new THREE.Scene();
  private depthPass = rimMaterial();
  private buffer?: THREE.WebGLRenderTarget;
  private materials = new Map<string,THREE.ShaderMaterial>();
  private proxies = new WeakMap<THREE.Mesh,THREE.Mesh>();
  private eye = new THREE.Vector3();
  private view = new THREE.Vector3();
  private size = new THREE.Vector2();
  private groups = new Map<string,RimGroup>();
  private marked: THREE.Object3D[] = [];
  private scannedAt = -Infinity;

  constructor(private game: Game) {
    this.targets.matrixWorldAutoUpdate = false;
  }

  configure(config: RimSettings) {
    this.config = config;
    this.pulse = new RimPulse();
    this.groups = new Map(config.groups.map(g => [g.id,g]));
    this.marked = [];
    this.scannedAt = -Infinity;
    for (const [id,mat] of this.materials) if (!this.groups.has(id)) {
      mat.dispose();
      this.materials.delete(id);
    }
    if (!config.enabled) this.dispose();
  }

  trigger(now = performance.now()/1000) {
    if (this.game.character?.isDead || this.game.checkpointSystem?.recovery?.active) return false;
    return this.pulse.trigger(this.config,now);
  }

  private collect(root: THREE.Object3D | undefined, group: RimGroup, time: number, envelope: number) {
    if (!root?.visible || !root.parent || root.userData.invisible || root.userData.opacity === 0) return;
    if (root.position.distanceToSquared(this.eye) > group.radius ** 2) return;
    if (!this.buffer) {
      this.buffer = new THREE.WebGLRenderTarget(1,1,{
        format: THREE.RedFormat, depthTexture: new THREE.DepthTexture(1,1,THREE.UnsignedIntType)
      });
    }
    let material = this.materials.get(group.id);
    if (!material) {
      material = rimMaterial(this.buffer.depthTexture!);
      this.materials.set(group.id, material);
    }
    styleRim(material,group,this.view,time,envelope);
    root.traverseVisible(node => {
      if (!(node instanceof THREE.Mesh) || !node.geometry.attributes.position ||
          node.userData.isRoleVisual || node.userData.isRoleOutline || node.userData.isEditorHelper || node.userData.isMapBorder) return;
      const mat = Array.isArray(node.material) ? node.material[0] : node.material;
      if (!mat?.visible || !mat.colorWrite || mat.opacity <= 0) return;
      let proxy = this.proxies.get(node);
      if (!proxy || proxy.geometry !== node.geometry) {
        proxy = makeProxy(node,material);
        this.proxies.set(node,proxy);
      }
      if (proxy instanceof THREE.InstancedMesh && node instanceof THREE.InstancedMesh) proxy.count = node.count;
      proxy.material = material;
      proxy.renderOrder = 1000 + group.priority;
      this.targets.children.push(proxy);
    });
  }

  // Called with the world framebuffer still bound, before camera effects and HUD.
  render(renderer: THREE.WebGLRenderer, camera: THREE.Camera, now = performance.now()/1000) {
    if (!this.config.enabled || this.game.character?.isDead || this.game.checkpointSystem?.recovery?.active) return;
    const envelope = this.pulse.value(this.config,now);
    if (!envelope) return;
    const viewer = this.game.character.activeRoleId || null;
    this.eye.copy(this.game.character.getPosition());
    this.view.copy(this.eye).applyMatrix4(camera.matrixWorldInverse);
    const scene = this.game.sceneManager.scene;
    // Only scan map roots at the beginning of a pulse. Revocations, removals
    // and role changes below take effect even during an active pulse.
    if (this.scannedAt !== this.pulse.start) {
      this.scannedAt = this.pulse.start;
      this.marked = scene.children.filter((o: THREE.Object3D) => o.userData.isEditableMapObject &&
        !o.userData.isEditorGroupPivot && this.groups.has(o.userData.rimGroupId));
    }
    const time = now - this.pulse.start;
    for (const obj of this.marked) {
      const group = this.groups.get(obj.userData.rimGroupId);
      if (obj.parent === scene && group && viewerAllowed(group,viewer)) this.collect(obj,group,time,envelope);
    }
    const network = this.game.networkManager;
    network?.remotePlayers?.forEach((player: any, id: string) => {
      if (id === network.playerId || network.isPlayerDead?.(id) || player.state?.isDead || player.state?.alive === false) return;
      const group = playerRim(this.config.groups,viewer,player.state?.roleId);
      if (!group) return;
      const controller = player.currentType === "glb" ? player.glbModel :
        player.currentType === "polygon" ? player.polygonModel : player.polygonModelSkin;
      this.collect(controller?.model, group, time, envelope);
    });
    if (!this.targets.children.length || !this.buffer) return;
    const output = renderer.getRenderTarget();
    const autoClear = renderer.autoClear;
    try {
      renderer.autoClear = false;
      renderer.getDrawingBufferSize(this.size);
      this.buffer.setSize(output?.width ?? this.size.x,output?.height ?? this.size.y);
      renderer.setRenderTarget(this.buffer);
      renderer.clearDepth();
      this.targets.overrideMaterial = this.depthPass;
      renderer.render(this.targets,camera);
      this.targets.overrideMaterial = null;
      renderer.setRenderTarget(output);
      renderer.render(this.targets,camera);
    } finally {
      this.targets.children.length = 0;
      this.targets.overrideMaterial = null;
      renderer.setRenderTarget(output);
      renderer.autoClear = autoClear;
    }
  }

  dispose() {
    this.marked = [];
    this.depthPass.dispose();
    this.buffer?.dispose();
    this.buffer = undefined;
    for (const mat of this.materials.values()) mat.dispose();
    this.materials.clear();
    this.proxies = new WeakMap();
  }
}
