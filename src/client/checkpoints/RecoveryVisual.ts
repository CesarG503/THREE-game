import * as THREE from "three";
import { GLTFLoader, type GLTF } from "three/addons/loaders/GLTFLoader.js";
import { clone } from "three/addons/utils/SkeletonUtils.js";

let template: Promise<GLTF> | undefined;
export function loadRecoveryModel() {
    return template ??= new GLTFLoader().loadAsync("/assets/vehiculos/lakitu.glb").catch(error => {
        template = undefined;
        throw error;
    });
}

export class RecoveryVisual {
    private root = new THREE.Group();
    private line = new THREE.Line(new THREE.BufferGeometry().setFromPoints([new THREE.Vector3(), new THREE.Vector3()]),
        new THREE.LineBasicMaterial({ color: 0xffefb9, transparent: true }));
    private mixer?: THREE.AnimationMixer;
    private hook?: THREE.Object3D;
    private clips: THREE.AnimationClip[] = [];
    private action?: THREE.AnimationAction;
    private disposed = false;

    constructor(private scene: THREE.Scene, scale: number) {
        this.line.frustumCulled = false;
        this.root.userData.ignoreRaycast = this.line.userData.ignoreRaycast = true;
        this.root.scale.setScalar(scale * 2.5);
        loadRecoveryModel().then(gltf => {
            if (this.disposed) return;
            const model = clone(gltf.scene);
            model.traverse(child => { child.raycast = () => {}; });
            this.root.add(model);
            this.mixer = new THREE.AnimationMixer(model);
            this.clips = gltf.animations;
            this.hook = model.getObjectByName("AMECON_64");
            this.scene.add(this.root, this.line);
        }).catch(error => console.warn("No se pudo cargar el asistente de recuperación", error));
    }

    update(t: number, dt: number, target: THREE.Vector3, rotation: THREE.Quaternion) {
        if (!this.mixer) return;
        const clip = this.clips.find(c => c.name === (t < 0.81 ? "Fishing" : "Hello"));
        if (clip && this.action?.getClip() !== clip) {
            this.action?.fadeOut(0.18);
            this.action = this.mixer.clipAction(clip).reset().fadeIn(0.18).play();
        }
        this.mixer.update(dt);
        const approach = 1 - THREE.MathUtils.smoothstep(t, 0, 0.2);
        const exit = THREE.MathUtils.smoothstep(t, 0.81, 1);
        this.root.quaternion.copy(rotation);
        this.root.position.set(0.37 * this.root.scale.x + 4 * (approach + exit), 0, -0.4 * this.root.scale.x)
            .applyQuaternion(rotation).add(target);
        this.root.position.y += 0.8 + 3 * approach + 5 * exit;
        const hook = (this.hook ?? this.root).getWorldPosition(new THREE.Vector3());
        const pos = this.line.geometry.getAttribute("position");
        pos.setXYZ(0, hook.x, hook.y, hook.z);
        pos.setXYZ(1, target.x, target.y, target.z);
        pos.needsUpdate = true;
        this.line.material.opacity = 1 - Math.max(approach, exit);
    }

    dispose() {
        this.disposed = true;
        this.mixer?.stopAllAction();
        this.root.removeFromParent();
        this.line.removeFromParent();
        this.line.geometry.dispose();
        this.line.material.dispose();
    }
}

export type RecoverySnapshot = {
    id: string;
    elapsed: number;
    duration: number;
    scale: number;
    rotation: number[];
};

/** Visual replica only. Never run the local checkpoint, HUD, input or bike logic for a peer. */
export class RemoteRecovery {
    private snapshot?: RecoverySnapshot;
    private visual?: RecoveryVisual;
    private age = 0;
    get active() { return !!this.snapshot; }

    receive(scene: THREE.Scene, data?: RecoverySnapshot | null) {
        if (!data || typeof data.id !== "string" || !data.id || data.id.length > 64 ||
            !Number.isFinite(data.duration) || data.duration < 1 || data.duration > 15 ||
            !Number.isFinite(data.elapsed) || data.elapsed < 0 || data.elapsed >= data.duration ||
            !Number.isFinite(data.scale) || data.scale < 0 || data.scale > 4 ||
            !Array.isArray(data.rotation) || data.rotation.length !== 4 || !data.rotation.every(Number.isFinite) ||
            Math.abs(Math.hypot(...data.rotation) - 1) > 0.01) {
            this.clear();
            return;
        }
        if (this.snapshot?.id !== data.id) {
            this.clear();
            if (data.scale) this.visual = new RecoveryVisual(scene, data.scale);
        } else if (data.elapsed <= this.snapshot.elapsed) return;
        this.snapshot = data;
        this.age = 0;
    }

    update(dt: number, anchor: THREE.Vector3, riding: boolean) {
        const data = this.snapshot;
        if (!data) return;
        this.age += dt;
        const elapsed = data.elapsed + this.age;
        if (this.age > 1.5 || elapsed > data.duration + 0.25) return this.clear();
        this.visual?.update(Math.min(1, elapsed / data.duration), dt,
            anchor.clone().add(new THREE.Vector3(0, riding ? 1.4 : 1.8, 0)), new THREE.Quaternion().fromArray(data.rotation));
    }

    clear() {
        this.visual?.dispose();
        this.visual = this.snapshot = undefined;
    }
}
