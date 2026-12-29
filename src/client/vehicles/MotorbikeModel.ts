import { zoneResource } from "../map/MapVisualZones";
import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { clone } from 'three/addons/utils/SkeletonUtils.js';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';

let template: Promise<THREE.Group> | null = null;
export interface MotorbikeVisual extends THREE.Group {
  resizeMotorbike: (size: { x: number; y: number; z: number }) => void;
  animateMotorbike: (distance: number, steering: number, lean: number) => void;
  chainTrail?: () => number[];
  poseWheels?: (wheels: readonly { length: number; spin: number; steer: number }[] | null, turn: number) => void;
  spinRotors?: (power: number, dt: number) => void;
}

const WHEEL = /^(Front|Rear)Wheel/i;
/** The file has 40 pieces of one material and only its wheels move: three meshes draw the same motorcycle. */
export function joinMotorbike(source: THREE.Group): THREE.Group {
  source.updateMatrixWorld(true);
  const groups = new Map<THREE.Object3D, THREE.Mesh[]>();
  let plain = true;
  source.traverse((node: any) => {
    if (!node.isMesh) return;
    let holder: THREE.Object3D = node;
    while (holder.parent && holder !== source && !WHEEL.test(holder.name)) holder = holder.parent;
    if (node.isSkinnedMesh || Array.isArray(node.material) || node.children.length || node.matrixWorld.determinant() <= 0) plain = false;
    groups.set(holder, [...(groups.get(holder) ?? []), node]);
  });
  const joined: [THREE.Object3D, THREE.Mesh[], THREE.Mesh][] = [];
  for (const [holder, meshes] of groups) {
    const inverse = holder.matrixWorld.clone().invert();
    const pieces = plain && meshes.every(m => m.material === meshes[0].material) ? meshes.map(m => m.geometry.clone().applyMatrix4(new THREE.Matrix4().multiplyMatrices(inverse, m.matrixWorld))) : null;
    const geometry = pieces && mergeGeometries(pieces);
    pieces?.forEach(g => g.dispose());
    // Another file could mix materials or attributes: that one is drawn piece by piece, as before.
    if (!geometry) { joined.forEach(([, , mesh]) => mesh.geometry.dispose()); return source; }
    joined.push([holder, meshes, new THREE.Mesh(geometry, meshes[0].material)]);
  }
  for (const [holder, meshes, mesh] of joined) {
    for (const old of meshes) { old.removeFromParent(); old.geometry.dispose(); }
    holder.add(mesh);
  }
  return source;
}

export function createMotorbikeModel(size: { x: number; y: number; z: number }, scene?: THREE.Scene): MotorbikeVisual {
  const root = new THREE.Group() as MotorbikeVisual;
  const suspension = new THREE.Group();
  const fitted = new THREE.Group();
  root.add(suspension);
  suspension.add(fitted);
  // A visible loading marker also makes placement/selecting possible before the GLB arrives.
  const placeholder = new THREE.Mesh(new THREE.BoxGeometry(1, 1, 1), new THREE.MeshStandardMaterial({ color: 0x4d91aa, wireframe: true }));
  root.add(placeholder);
  let dimensions = { ...size };
  let boundsSize: THREE.Vector3 | null = null;
  let front: THREE.Object3D | undefined;
  let rear: THREE.Object3D | undefined;
  let frontRest = new THREE.Quaternion();
  let rearRest = new THREE.Quaternion();
  let wheelAngle = 0;
  root.resizeMotorbike = (next) => {
    dimensions = { ...next };
    placeholder.scale.set(next.x, next.y, next.z);
    if (boundsSize) fitted.scale.set(next.x / boundsSize.x, next.y / boundsSize.y, next.z / boundsSize.z);
  };
  root.resizeMotorbike(dimensions);
  root.animateMotorbike = (distance, steering, lean) => {
    suspension.rotation.z = lean;
    wheelAngle = (wheelAngle - distance / Math.max(0.1, dimensions.y * 0.22)) % (Math.PI * 2);
    const spin = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(1, 0, 0), wheelAngle);
    if (rear) rear.quaternion.copy(rearRest).multiply(spin);
    if (front) front.quaternion.copy(frontRest)
      .premultiply(new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), steering * 0.35))
      .multiply(spin);
  };
  zoneResource(scene, root, "model", signal => {
    if (!template) {
      template = new GLTFLoader().loadAsync('/assets/vehiculos/Motorbike.glb').then(gltf => joinMotorbike(gltf.scene)).catch(error => {
        template = null;
        throw error;
      });
    }
    void template.then(source => {
      if (signal.aborted) return;
      const model = clone(source);
      // Instance-owned resources allow map deletion without disposing another motorcycle.
      model.traverse((child: any) => {
        if (!child.isMesh) return;
        child.geometry = child.geometry.clone();
        child.material = Array.isArray(child.material) ? child.material.map((m: THREE.Material) => m.clone()) : child.material.clone();
        child.castShadow = child.receiveShadow = true;
      });
      const box = new THREE.Box3().setFromObject(model);
      boundsSize = box.getSize(new THREE.Vector3()).max(new THREE.Vector3(0.001, 0.001, 0.001));
      model.position.sub(box.getCenter(new THREE.Vector3()));
      fitted.add(model);
      model.traverse(node => {
        if (/^FrontWheel/i.test(node.name)) front = node;
        if (/^RearWheel/i.test(node.name)) rear = node;
      });
      if (front) frontRest.copy(front.quaternion);
      if (rear) rearRest.copy(rear.quaternion);
      root.resizeMotorbike(dimensions);
      root.remove(placeholder);
      placeholder.geometry.dispose();
      placeholder.material.dispose();
      signal.addEventListener("abort", () => {
        fitted.remove(model);
        model.traverse((child: any) => {
          if (!child.isMesh) return;
          child.geometry.dispose();
          for (const mat of Array.isArray(child.material) ? child.material : [child.material]) mat.dispose();
        });
        boundsSize = null;
        front = rear = undefined;
        root.userData.motorbikeLoaded = false;
        root.add(placeholder);
      }, { once: true });
      root.userData.motorbikeLoaded = true;
    }).catch(error => {
      if (signal.aborted) return;
      placeholder.material.color.setHex(0xef4444);
      console.error('No se pudo cargar Motorbike.glb', error);
    });
  });
  return root;
}
