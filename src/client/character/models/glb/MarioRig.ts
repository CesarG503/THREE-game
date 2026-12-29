import * as THREE from "three";
import { GLTFLoader } from "three/addons/loaders/GLTFLoader.js";
import { GLBEmoteRig } from "../../emotes/GLBEmoteRig";

// "Mario obj", MatiasH290, CC BY 4.0. See public/assets/mario_obj.credit.txt.
// The supplied mesh is a static T pose, Z up. Dimensions here are in its
// source units. Keep its material seams, UVs and normals intact.
const scale = 1.78 / 7.134;
const { smoothstep } = THREE.MathUtils;
const parts = ["cap", "face", "gloves", "eyes", "overalls", "shirt", "boots", "hair"];
type Piece = { geometry: THREE.BufferGeometry; material: THREE.Material };

function skeleton() {
  const bones: THREE.Bone[] = [];
  function joint(name: string, parent: number, x: number, y: number, z: number) {
    const bone = new THREE.Bone();
    bone.name = name;
    bone.position.set(x * scale, y * scale, z * scale);
    if (parent >= 0) bones[parent].add(bone);
    return bones.push(bone) - 1;
  }
  const hips = joint("Hips", -1, 0, 2.14, 0);
  const spine = joint("Spine", hips, 0, 0.42, 0);
  const head = joint("Head", spine, 0, 1.64, 0);
  function side(name: string, sign: number) {
    const arm = joint(name + "Arm", spine, sign * 0.86, 1.33, 0);
    const elbow = joint(name + "ForeArm", arm, sign * 0.71, 0, 0);
    const hand = joint(name + "Hand", elbow, sign * 1.03, 0, 0);
    const fingers = joint(name + "Fingers", hand, sign * 0.26, 0.13, 0);
    const tips = joint(name + "FingerTips", fingers, sign * 0.44, 0, 0);
    const thigh = joint(name + "UpLeg", hips, sign * 0.53, 0, 0);
    const knee = joint(name + "Leg", thigh, 0, -0.83, 0);
    const foot = joint(name + "Foot", knee, 0, -0.85, 0);
    return { arm, elbow, hand, fingers, tips, thigh, knee, foot };
  }
  return { bones, hips, spine, head, right: side("Right", 1), left: side("Left", -1) };
}

// The toe caps cross the centre plane. Assign the whole connected component
// to one foot, welding duplicated UV seam positions just for this lookup.
function shoeSides(g: THREE.BufferGeometry) {
  const p = g.getAttribute("position");
  const parent = new Uint32Array(p.count);
  const seams = new Map<string, number>();
  for (let i = 0; i < p.count; i++) {
    const key = [p.getX(i), p.getY(i), p.getZ(i)].map((v) => v.toFixed(3)).join(",");
    parent[i] = seams.get(key) ?? i;
    seams.set(key, parent[i]);
  }
  function root(i: number) {
    while (parent[i] !== i) i = parent[i] = parent[parent[i]];
    return i;
  }
  const ix = g.getIndex()!;
  for (let i = 0; i < ix.count; i += 3) {
    const a = root(ix.getX(i));
    parent[root(ix.getX(i + 1))] = a;
    parent[root(ix.getX(i + 2))] = a;
  }
  const sum = new Float32Array(p.count);
  for (let i = 0; i < p.count; i++) sum[root(i)] += p.getX(i);
  return (i: number) => sum[root(i)];
}

function prepare(scene: THREE.Group) {
  const { hips, spine, head, left, right } = skeleton();
  const result: Piece[] = [];
  const transform = new THREE.Matrix4()
    .makeRotationY(Math.PI)
    .multiply(new THREE.Matrix4().makeScale(scale, scale, scale));
  scene.updateMatrixWorld(true);
  scene.traverse((node) => {
    if (!(node instanceof THREE.Mesh)) return;
    const g: THREE.BufferGeometry = node.geometry;
    const part = parts[Number(node.material.name.split("_").pop())];
    if (!part) throw new Error("Material de Mario desconocido");
    const p = g.getAttribute("position");
    const shoe = part === "boots" ? shoeSides(g) : null;
    const indices = new Uint16Array(p.count * 4);
    const weights = new Float32Array(p.count * 4);
    for (let i = 0; i < p.count; i++) {
      const x = Math.abs(p.getX(i)),
        y = p.getZ(i);
      const side = (shoe ? shoe(i) : p.getX(i)) < 0 ? right : left;
      let a = head,
        b = head,
        blend = 0;
      if (part === "gloves") {
        // The thumb sits below the palm. Curl the four long fingers around
        // the hilt while keeping the thumb and the cuff on the hand bone.
        if (x > 3.08 && y > 3.9) {
          a = side.fingers;
          b = side.tips;
          blend = smoothstep(x, 3.13, 3.47);
        } else {
          a = side.hand;
          b = side.fingers;
          blend = smoothstep(x, 2.72, 3.05) * smoothstep(y, 3.7, 3.94);
        }
      } else if (shoe && y < 1) {
        a = side.foot;
      } else if (part === "overalls") {
        if (y > 2.27) {
          a = hips;
          b = spine;
          blend = smoothstep(y, 2.27, 3.18);
        } else if (y > 1.65) {
          a = side.thigh;
          b = hips;
          blend = smoothstep(y, 1.65, 2.27);
        } else if (y > 0.94) {
          a = side.knee;
          b = side.thigh;
          blend = smoothstep(y, 0.96, 1.65);
        } else {
          a = side.foot;
          b = side.knee;
          blend = smoothstep(y, 0.46, 0.88);
        }
      } else if (part === "shirt") {
        if (x < 1.25) {
          a = spine;
          b = side.arm;
          blend = smoothstep(x, 0.57, 1.24) * smoothstep(y, 3.18, 3.61);
        } else {
          a = side.arm;
          b = side.elbow;
          blend = smoothstep(x, 1.27, 1.87);
        }
      }
      indices[4 * i] = a;
      indices[4 * i + 1] = b;
      weights[4 * i] = 1 - blend;
      weights[4 * i + 1] = blend;
    }
    g.applyMatrix4(transform.clone().multiply(node.matrixWorld));
    g.setAttribute("skinIndex", new THREE.Uint16BufferAttribute(indices, 4));
    g.setAttribute("skinWeight", new THREE.Float32BufferAttribute(weights, 4));
    result.push({ geometry: g, material: node.material });
  });
  if (result.length !== parts.length) throw new Error("Modelo de Mario incompleto");
  return result;
}

// Lazy, single decode per session. Players share buffers and textures, but
// never their poses or damage flashes.
let source: Promise<Piece[]> | undefined;
export async function createMario(isLocal: boolean) {
  source ??= new GLTFLoader()
    .loadAsync("/assets/mario_obj.glb")
    .then((gltf) => prepare(gltf.scene))
    .catch((error) => {
      source = undefined;
      throw error;
    });
  const pieces = await source;
  const root = new THREE.Group();
  root.name = "Mario";
  root.userData.isPlayer = true;
  root.userData.isLocalPlayer = isLocal;
  const { bones, hips, right, left } = skeleton();
  root.add(bones[hips]);
  root.updateMatrixWorld(true);
  const rig = new THREE.Skeleton(bones);
  const meshes = pieces.map(({ geometry, material }) => {
    const mesh = new THREE.SkinnedMesh(geometry, material.clone());
    mesh.castShadow = true;
    // All parts use a common conservative bound, including a folded roll.
    mesh.boundingSphere = new THREE.Sphere(new THREE.Vector3(0, 0.85, 0), 1.95);
    root.add(mesh);
    mesh.bind(rig, new THREE.Matrix4());
    return mesh;
  });
  const up = new THREE.Vector3();
  const flat = new THREE.Quaternion();
  const pelvis = bones[hips];
  const rigDriver = new GLBEmoteRig(root);
  // A neutral pose while paused, before the first animation update.
  rigDriver.apply(
    { joints: { armL: { x: 0, y: 0, z: 0.22 }, armR: { x: 0, y: 0, z: -0.22 } }, bends: {} },
    1,
  );
  function adjust(sword: boolean) {
    bones[right.fingers].rotation.z = sword ? -1.3 : -0.28;
    bones[right.tips].rotation.z = sword ? -1.34 : -0.26;
    bones[left.fingers].rotation.z = 0.34;
    bones[left.tips].rotation.z = 0.28;
    // Short shins and long boots need less toe-down rotation than the
    // source pose. Preserve enough flex for push-off and air poses.
    for (const side of [right, left]) {
      flat.copy(bones[side.thigh].quaternion).multiply(bones[side.knee].quaternion).invert();
      bones[side.foot].quaternion.identity().slerp(flat, 0.8);
    }
    // The cap is further from the pivot than the soles. Lift the visual
    // pelvis through the inverted phase without moving the collider.
    const inverted = -up.set(0, 1, 0).applyQuaternion(pelvis.quaternion).y;
    pelvis.position.y += 0.39 * smoothstep(inverted, -0.5, 0.97);
  }
  return {
    root,
    rig: rigDriver,
    adjust,
    dispose() {
      root.removeFromParent();
      rig.dispose();
      for (const mesh of meshes) mesh.material.dispose();
    },
  };
}
