import * as THREE from "three";

type Centroids = { base: THREE.Vector3; delta: THREE.Vector3[]; size: number };
const cache = new WeakMap<THREE.BufferGeometry, Centroids>();
function centroids(geometry: THREE.BufferGeometry): Centroids {
	const old = cache.get(geometry); if (old) return old;
	const position = geometry.getAttribute("position"), mean = (a: THREE.BufferAttribute | THREE.InterleavedBufferAttribute) => { const v = new THREE.Vector3(); for (let i = 0; i < a.count; i++) v.add(new THREE.Vector3(a.getX(i), a.getY(i), a.getZ(i))); return v.multiplyScalar(1 / Math.max(1, a.count)); };
	const base = mean(position), delta = (geometry.morphAttributes.position ?? []).map(a => { const v = mean(a); return geometry.morphTargetsRelative ? v : v.sub(base); });
	const box = new THREE.Box3(), point = new THREE.Vector3(); for (let i = 0; i < position.count; i++) box.expandByPoint(point.set(position.getX(i), position.getY(i), position.getZ(i))); const size = box.getSize(new THREE.Vector3()).length();
	const result = { base, delta, size }; cache.set(geometry, result); return result;
}
function linear(matrix: THREE.Matrix4, v: THREE.Vector3) { const e = matrix.elements, { x, y, z } = v; return new THREE.Vector3(e[0]*x+e[4]*y+e[8]*z, e[1]*x+e[5]*y+e[9]*z, e[2]*x+e[6]*y+e[10]*z); }
function relative(root: THREE.Object3D, node: THREE.Object3D) { return (root.parent ? new THREE.Matrix4().copy(root.parent.matrixWorld).invert() : new THREE.Matrix4()).multiply(node.matrixWorld); }
function horizontal(root: THREE.Object3D, parent: THREE.Object3D, v: THREE.Vector3) { const matrix = relative(root, parent), inRoot = linear(matrix, v); inRoot.y = 0; return linear(matrix.invert(), inRoot); }
export interface ClipTravelResult { clip: THREE.AnimationClip; stride?: number; confidence: number; footBased?: boolean }
const median = (values: number[]) => { const a = [...values].sort((x, y) => x - y), i = Math.floor(a.length / 2); return a.length % 2 ? a[i] : (a[i - 1] + a[i]) / 2; };
/** Measures the backward motion of low, moving extremities in vehicle space. */
export function measureFootStride(root: THREE.Object3D, clip: THREE.AnimationClip, samples = 40): { stride?: number; confidence: number } {
	if (!(clip.duration > 0) || samples < 8 || /(^|[\s_|-])(idle|attack|death|flying|flight|fly|jump|hit|eating)([\s_|-]|$)/i.test(clip.name)) return { confidence: 0 };
	const nodes: THREE.Object3D[] = [], saved: { node: THREE.Object3D; p: THREE.Vector3; q: THREE.Quaternion; s: THREE.Vector3; morph?: number[] }[] = [];
	root.traverse(node => { const mesh = node as THREE.Mesh; saved.push({ node, p: node.position.clone(), q: node.quaternion.clone(), s: node.scale.clone(), morph: mesh.morphTargetInfluences?.slice() }); if ((node as THREE.Bone).isBone || !node.children.length && !mesh.isMesh) nodes.push(node); });
	if (!nodes.length) return { confidence: 0 };
	const positions = nodes.map(() => [] as THREE.Vector3[]), mixer = new THREE.AnimationMixer(root), action = mixer.clipAction(clip); action.play();
	try {
		for (let i = 0; i < samples; i++) { mixer.setTime(clip.duration * i / samples); root.updateWorldMatrix(true, true); const inverse = root.parent ? root.parent.matrixWorld.clone().invert() : new THREE.Matrix4(); nodes.forEach((node, j) => positions[j].push(new THREE.Vector3().setFromMatrixPosition(node.matrixWorld).applyMatrix4(inverse))); }
	} finally { mixer.stopAllAction(); mixer.uncacheRoot(root); for (const v of saved) { v.node.position.copy(v.p); v.node.quaternion.copy(v.q); v.node.scale.copy(v.s); if (v.morph) (v.node as THREE.Mesh).morphTargetInfluences = v.morph; } root.updateWorldMatrix(true, true); }
	const lows = positions.map(p => Math.min(...p.map(v => v.y))), ground = Math.min(...lows), top = Math.max(...positions.flatMap(p => p.map(v => v.y))), height = top - ground, dt = clip.duration / samples, speeds: number[] = [];
	for (let j = 0; j < nodes.length; j++) {
		const p = positions[j], low = lows[j], high = Math.max(...p.map(v => v.y)), rise = high - low;
		if (low > ground + height * 0.15 || rise < Math.max(height * 0.005, 0.0001)) continue;
		const support: number[] = [];
		for (let i = 0; i < samples; i++) { const a = p[i], b = p[(i + 1) % samples]; if (a.y <= low + rise * 0.15 && b.y <= low + rise * 0.15) support.push((b.z - a.z) / dt); }
		if (support.length >= 2) { const speed = median(support); if (Math.abs(speed) > Math.max(height * 0.005 / clip.duration, 0.0001)) speeds.push(speed); }
	}
	if (speeds.length < 2) return { confidence: 0 };
	const signed = median(speeds), stride = Math.abs(signed), dispersion = median(speeds.map(v => Math.abs(v - signed))) / stride;
	return stride >= 0.1 && dispersion < 0.25 ? { stride, confidence: 1 - dispersion } : { confidence: 0 };
}
/** Removes large body travel without changing the source clip. */
export function clipTravel(root: THREE.Object3D, source: THREE.AnimationClip): ClipTravelResult {
	root.updateWorldMatrix(true, true); const clip = source.clone(); let stride: number | undefined, confidence = 0;
	for (const track of clip.tracks) {
		const parsed = THREE.PropertyBinding.parseTrackName(track.name), target = THREE.PropertyBinding.findNode(root, parsed.nodeName) as THREE.SkinnedMesh | null, node = parsed.objectName === "bones" ? target?.skeleton?.getBoneByName(String(parsed.objectIndex)) : target;
		if (parsed.propertyName !== "position" || !node || !node.parent || !(node === root || node.parent === root || (node as THREE.Bone).isBone && !(node.parent as THREE.Bone | null)?.isBone) || track.getValueSize() !== 3) continue;
		if ((node as THREE.Mesh).isMesh && clip.tracks.some(t => { const p = THREE.PropertyBinding.parseTrackName(t.name); return p.propertyName === "morphTargetInfluences" && THREE.PropertyBinding.findNode(root, p.nodeName) === node; })) continue;
		const first = new THREE.Vector3().fromArray(track.values as ArrayLike<number>), parent = node.parent;
		for (let i = 0; i < track.values.length; i += 3) { const v = new THREE.Vector3().fromArray(track.values as ArrayLike<number>, i), removed = horizontal(root, parent, v.clone().sub(first)); v.sub(removed); track.values[i] = v.x; track.values[i + 1] = v.y; track.values[i + 2] = v.z; }
	}
	for (const track of [...clip.tracks]) {
		const parsed = THREE.PropertyBinding.parseTrackName(track.name), mesh = THREE.PropertyBinding.findNode(root, parsed.nodeName) as THREE.Mesh | null;
		if (parsed.propertyName !== "morphTargetInfluences" || parsed.propertyIndex != null || !mesh?.isMesh || !mesh.parent || !mesh.geometry.getAttribute("position")) continue;
		const c = centroids(mesh.geometry), count = track.getValueSize(); if (!c.delta.length || count !== c.delta.length) continue;
		const toParent = new THREE.Matrix4().compose(new THREE.Vector3(), mesh.quaternion, mesh.scale), offsets: THREE.Vector3[] = [];
		for (let i = 0; i < track.times.length; i++) { const v = new THREE.Vector3(); for (let j = 0; j < count; j++) v.addScaledVector(c.delta[j], track.values[i * count + j]); offsets.push(horizontal(root, mesh.parent, linear(toParent, v))); }
		const origin = offsets[0].clone(); for (const v of offsets) v.sub(origin);
		const inRoot = relative(root, mesh.parent), distances = offsets.map(v => linear(inRoot, v).length()), max = Math.max(...distances), bodySize = linear(relative(root, mesh), new THREE.Vector3(c.size, 0, 0)).length();
		if (max < Math.max(0.15, bodySize * 0.12)) continue;
		let peak = distances.indexOf(max); if (peak > 0 && track.times[peak] > track.times[0]) { stride = max / (track.times[peak] - track.times[0]); confidence = 1; }
		const existing = clip.tracks.find(t => { const p = THREE.PropertyBinding.parseTrackName(t.name); return p.propertyName === "position" && THREE.PropertyBinding.findNode(root, p.nodeName) === mesh; });
		const times = [...new Set([...track.times, ...(existing ? [...existing.times] : [])])].sort((a,b) => a-b), morph = (track as any).createInterpolant(), position = (existing as any)?.createInterpolant(), values: number[] = [];
		for (const time of times) { const weights = morph.evaluate(time), v = new THREE.Vector3(); for (let j = 0; j < count; j++) v.addScaledVector(c.delta[j], weights[j]); const correction = horizontal(root, mesh.parent, linear(toParent, v)).sub(origin); const p = position ? new THREE.Vector3().fromArray(position.evaluate(time)) : mesh.position.clone(); p.sub(correction); values.push(p.x,p.y,p.z); }
		if (existing) clip.tracks.splice(clip.tracks.indexOf(existing), 1);
		clip.tracks.push(new THREE.VectorKeyframeTrack(`${parsed.nodeName}.position`, times, values));
	}
	let footBased = false; if (!stride) { ({ stride, confidence } = measureFootStride(root, clip)); footBased = !!stride; }
	return { clip, stride, confidence, ...(footBased ? { footBased } : {}) };
}

/** An animal that only brought its walk, standing: the middle of the whole stride, where the legs hang straight and none is ahead. */
export function standingClip(clip: THREE.AnimationClip, samples = 32): THREE.AnimationClip {
	const tracks = clip.tracks.map((track) => {
		const size = track.getValueSize(), read = (track as unknown as { createInterpolant(): THREE.Interpolant }).createInterpolant(), mean = new Array<number>(size).fill(0), turns = track instanceof THREE.QuaternionKeyframeTrack; let first: number[] | null = null;
		for (let i = 0; i < samples; i++) { const value = Array.from(read.evaluate(clip.duration * i / samples) as ArrayLike<number>); first ??= value; const sign = turns && value.reduce((sum, v, k) => sum + v * first![k], 0) < 0 ? -1 : 1; value.forEach((v, k) => { mean[k] += v * sign / samples; }); }
		if (turns) { const length = Math.hypot(...mean); if (length > 1e-6) mean.forEach((v, k) => { mean[k] = v / length; }); else mean.splice(0, size, ...first!); }
		const still = track.clone(); still.times = new Float32Array([0]); still.values = new Float32Array(mean); return still;
	});
	return new THREE.AnimationClip(`${clip.name} · quieto`, 1, tracks);
}
