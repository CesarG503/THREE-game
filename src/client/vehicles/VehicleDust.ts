import * as THREE from "three";

const COUNT = 56, HIDDEN = new THREE.Matrix4().makeScale(0, 0, 0);
interface Puff { at: THREE.Vector3; speed: THREE.Vector3; life: number; total: number; size: number; turn: number; }

/** Dust and tyre smoke: a fixed handful of puffs drawn in one call, recycled oldest first. Costs nothing while none is alive. */
export class VehicleDust {
	private mesh: THREE.InstancedMesh | null = null;
	private puffs: Puff[] = [];
	private next = 0;
	private alive = 0;
	private matrix = new THREE.Matrix4();
	private turn = new THREE.Quaternion();
	private scale = new THREE.Vector3();
	private tint = new THREE.Color();
	/** `flat`: foam, that lies on the water with a soft edge instead of rising. */
	constructor(private scene: THREE.Scene, private flat = false) {}
	get count() { return this.alive; }

	emit(point: THREE.Vector3, up: THREE.Vector3, push: THREE.Vector3, color: string, size: number, life = 0.7) {
		const { flat } = this;
		const mesh = this.mesh ??= this.create(), i = this.next;
		this.next = (i + 1) % COUNT;
		const puff = this.puffs[i] ??= { at: new THREE.Vector3(), speed: new THREE.Vector3(), life: 0, total: 1, size: 0, turn: 0 };
		puff.at.copy(point); if (!flat) puff.at.addScaledVector(up, size * 0.4);
		puff.speed.copy(push); if (!flat) puff.speed.addScaledVector(up, 0.7 + Math.random() * 0.8); puff.speed.x += Math.random() - 0.5; puff.speed.z += Math.random() - 0.5;
		puff.life = puff.total = life * (0.7 + Math.random() * 0.6); puff.size = size * (0.7 + Math.random() * 0.6); puff.turn = Math.random() * 6;
		mesh.setColorAt(i, this.tint.set(color)); mesh.instanceColor!.needsUpdate = true;
		if (!this.alive) this.scene.add(mesh);
		this.alive = Math.max(1, this.alive);
	}
	update(dt: number) {
		if (!this.alive || !this.mesh) return;
		this.alive = 0;
		for (let i = 0; i < COUNT; i++) {
			const puff = this.puffs[i];
			if (!puff || puff.life <= 0) { this.mesh.setMatrixAt(i, HIDDEN); continue; }
			puff.life -= dt; this.alive++;
			puff.speed.multiplyScalar(Math.exp(-2.2 * dt)); puff.at.addScaledVector(puff.speed, dt);
			const age = 1 - Math.max(0, puff.life) / puff.total;
			this.mesh.setMatrixAt(i, this.matrix.compose(puff.at, this.turn.setFromAxisAngle(this.flat ? UP : AXIS, puff.turn + (this.flat ? 0 : age)), this.scale.setScalar(Math.max(0, puff.size * (0.4 + age * 1.5) * Math.min(1, (1 - age) * 2.4))).multiply(this.flat ? FLAT : ROUND)));
		}
		this.mesh.instanceMatrix.needsUpdate = true;
		if (!this.alive) this.mesh.removeFromParent();
	}
	private create() {
		const mesh = this.flat ? new THREE.InstancedMesh(softDisc(), new THREE.MeshLambertMaterial({ transparent: true, opacity: 0.6, depthWrite: false, vertexColors: true }), COUNT)
			: new THREE.InstancedMesh(new THREE.IcosahedronGeometry(0.5, 0), new THREE.MeshLambertMaterial({ transparent: true, opacity: 0.42, depthWrite: false, flatShading: true }), COUNT);
		mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage); mesh.frustumCulled = false; mesh.raycast = () => {};
		mesh.userData.ignoreRaycast = mesh.userData.ignorePlacementRaycast = true; mesh.name = "vehicle-dust";
		for (let i = 0; i < COUNT; i++) mesh.setMatrixAt(i, HIDDEN);
		return mesh;
	}
	dispose() { this.mesh?.removeFromParent(); this.mesh?.geometry.dispose(); (this.mesh?.material as THREE.Material | undefined)?.dispose(); this.mesh?.dispose(); this.mesh = null; this.puffs = []; this.alive = 0; }
}
/** White in the middle, nothing at the edge. */
function softDisc() {
	const g = new THREE.CircleGeometry(0.5, 18).rotateX(-Math.PI / 2), n = g.attributes.position.count, color = new Float32Array(n * 4).fill(1);
	for (let i = 1; i < n; i++) color[i * 4 + 3] = 0;
	return g.setAttribute("color", new THREE.BufferAttribute(color, 4));
}
const UP = new THREE.Vector3(0, 1, 0), FLAT = new THREE.Vector3(1.5, 0.09, 1.5), ROUND = new THREE.Vector3(1, 1, 1);
const AXIS = new THREE.Vector3(0.4, 1, 0.2).normalize();
