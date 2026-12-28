import { vehicleCollider } from '../vehicles/vehicleDefinition';
import { isShaderProp } from "../fx/ShaderProps";
import type { MotorbikeVisual } from "../vehicles/MotorbikeModel";
import { motorbikeBodies } from "../vehicles/MotorbikePhysics";
import { curvatureCollider, supportsCurvature } from "../utils/CurvatureUtils";
import * as THREE from "three";
import RAPIER from "@dimforge/rapier3d-compat";
import { StairsUtils } from "../utils/StairsUtils";
import { RampUtils } from "../utils/RampUtils";
import type { Game } from "../Game";
import { syncDoorBody } from "../utils/Doors";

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

export function regenerateObjectPhysics(this: Game, objectMesh: THREE.Object3D) {
	buildPhysics.call(this, objectMesh);
	syncDoorBody(objectMesh?.userData.rigidBody, objectMesh?.userData.logicProperties);
}

function buildPhysics(this: Game, objectMesh: THREE.Object3D) {
	if (!objectMesh) return;
	if (objectMesh.userData.mapObjectType === "viper_actor") {
		if (objectMesh.userData.rigidBody && this.world) this.world.removeRigidBody(objectMesh.userData.rigidBody);
		objectMesh.userData.rigidBody = null;
		return;
	}
	if (!this.world || objectMesh.userData.mapObjectType==="paint_area") return;
	if (objectMesh.userData.isRoadTrack && (objectMesh as any).rebuildRoadPhysics) {
        (objectMesh as any).syncTransformFromMesh();
        (objectMesh as any).rebuildRoadPhysics();
        return;
    }

	if (objectMesh.userData.rigidBody) {
		this.world.removeRigidBody(objectMesh.userData.rigidBody);
		objectMesh.userData.rigidBody = null;
	}

	const dims = objectMesh.userData.originalScale || { x: 1, y: 1, z: 1 };

	const bodyDesc = RAPIER.RigidBodyDesc.fixed()
		.setTranslation(objectMesh.position.x, objectMesh.position.y, objectMesh.position.z)
		.setRotation(objectMesh.quaternion);

	const rigidBody = this.world.createRigidBody(bodyDesc);
	objectMesh.userData.rigidBody = rigidBody;

	if (isShaderProp(objectMesh.userData.mapObjectType) || objectMesh.userData.mapObjectType === "grass") return;

	let colDesc: any;
	if (supportsCurvature(objectMesh.userData.mapObjectType) && dims.curvature?.enabled && (objectMesh as THREE.Mesh).geometry) {
		colDesc = curvatureCollider((objectMesh as THREE.Mesh).geometry, RAPIER);
		this.world.createCollider(colDesc, rigidBody);
	} else if (objectMesh.userData.mapObjectType === "motorbike") {
		this.world.createCollider(vehicleCollider(dims, objectMesh.userData.logicProperties), rigidBody);
		motorbikeBodies.set(rigidBody, objectMesh as MotorbikeVisual);
	} else if (objectMesh.userData.mapObjectType === "interaction_button") {
		this.world.createCollider(RAPIER.ColliderDesc.cylinder(0.05, 0.3).setTranslation(0, 0.05, 0), rigidBody);
	} else if (objectMesh.userData.mapObjectType === "ramp") {
		colDesc = RampUtils.createColliderDesc(dims, RAPIER);
		this.world.createCollider(colDesc, rigidBody);
	} else if (objectMesh.userData.mapObjectType === "stairs") {
		const steps = StairsUtils.calculateSteps(dims);
		steps.forEach((step: any) => {
			const col = RAPIER.ColliderDesc.cuboid(step.size.x / 2, step.size.y / 2, step.size.z / 2)
				.setTranslation(step.position.x, step.position.y, step.position.z);
			this.world.createCollider(col, rigidBody);
		});
	} else if (objectMesh.userData.mapObjectType === "ladder") {
		colDesc = RAPIER.ColliderDesc.cuboid(dims.x / 2, dims.y / 2, 0.2)
			.setSensor(true);
		this.world.createCollider(colDesc, rigidBody);

		const railHalfW = 0.05;
		const railHalfH = dims.y / 2;
		const railHalfD = 0.05;

		const leftRailCol = RAPIER.ColliderDesc.cuboid(railHalfW, railHalfH, railHalfD)
			.setTranslation(-dims.x / 2, 0, 0);
		this.world.createCollider(leftRailCol, rigidBody);

		const rightRailCol = RAPIER.ColliderDesc.cuboid(railHalfW, railHalfH, railHalfD)
			.setTranslation(dims.x / 2, 0, 0);
		this.world.createCollider(rightRailCol, rigidBody);
	} else if (["spawn_point", "impulse_jump", "impulse_lateral", "impulse_neon", "farming_zone", "fuel_zone", "gravity_pad"].includes(objectMesh.userData.mapObjectType)) {
		colDesc = RAPIER.ColliderDesc.cuboid(dims.x / 2, dims.y / 2, dims.z / 2)
			.setSensor(true);
		this.world.createCollider(colDesc, rigidBody);
	} else if (objectMesh.userData.mapObjectType === "sphere" || objectMesh.userData.shapeType === "sphere" || objectMesh.userData.logicProperties?.shapeType === "sphere") {
		let r = 1.0;
		if (dims.radius !== undefined) {
			r = dims.radius;
		} else if (objectMesh.userData.logicProperties && objectMesh.userData.logicProperties.radius) {
			r = objectMesh.userData.logicProperties.radius;
		} else if (objectMesh.userData.radius) {
			r = objectMesh.userData.radius;
		} else {
			r = dims.x / 2;
		}

		colDesc = RAPIER.ColliderDesc.ball(r);
		this.world.createCollider(colDesc, rigidBody);
	} else if (objectMesh.userData.mapObjectType === "cylinder") {
		const r = dims.radius !== undefined ? dims.radius : (dims.x / 2 || 1.0);
		const h = dims.y || 1.0;
		colDesc = RAPIER.ColliderDesc.cylinder(h / 2, r);
		this.world.createCollider(colDesc, rigidBody);
	} else if (objectMesh.userData.mapObjectType === "circle") {
		const r = dims.radius !== undefined ? dims.radius : (dims.x / 2 || 1.0);
		const h = dims.y || 0.05;
		colDesc = RAPIER.ColliderDesc.cylinder(h / 2, r);
		this.world.createCollider(colDesc, rigidBody);
	} else if (objectMesh.userData.mapObjectType === "cone") {
		const r = dims.radius !== undefined ? dims.radius : (dims.x / 2 || 1.0);
		const h = dims.y || 1.0;
		colDesc = RAPIER.ColliderDesc.cone(h / 2, r);
		this.world.createCollider(colDesc, rigidBody);
	} else if (objectMesh.userData.mapObjectType === "spiked_floor") {
		colDesc = RAPIER.ColliderDesc.cuboid(dims.x / 2, dims.y / 2, dims.z / 2);
		this.world.createCollider(colDesc, rigidBody);
	} else if (objectMesh.userData.mapObjectType === "tube") {
		const radius = dims.radius !== undefined ? dims.radius : 0.5;
		const segments = getTubeSegments(dims);

		objectMesh.updateMatrixWorld(true);
		objectMesh.traverse((child: any) => {
			if (child.isMesh && (child.userData.isTubeSegment || child.userData.isTubeElbow)) {
				const localMat = objectMesh.matrixWorld.clone().invert().multiply(child.matrixWorld);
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
					this.world.createCollider(col, rigidBody);
				} else if (child.userData.isTubeElbow) {
					const col = RAPIER.ColliderDesc.ball(radius)
						.setTranslation(pos.x, pos.y, pos.z);
					this.world.createCollider(col, rigidBody);
				}
			}
		});
	} else if (objectMesh.userData.mapObjectType === "road_track") {
		if (objectMesh instanceof THREE.Mesh && objectMesh.geometry) {
			const positions = objectMesh.geometry.getAttribute("position");
			if (positions && positions.count > 0) {
				const vertices = new Float32Array(positions.count * 3);
				for (let i = 0; i < positions.count; i++) {
					vertices.set([positions.getX(i), positions.getY(i), positions.getZ(i)], i * 3);
				}
				const indices = objectMesh.geometry.index
					? new Uint32Array(objectMesh.geometry.index.array)
					: Uint32Array.from({ length: positions.count }, (_, i) => i);
				colDesc = RAPIER.ColliderDesc.trimesh(vertices, indices);
				colDesc.setFriction(1.3);
				colDesc.setRestitution(0.05);
				this.world.createCollider(colDesc, rigidBody);
			}
		}
	} else {
		colDesc = RAPIER.ColliderDesc.cuboid(dims.x / 2, dims.y / 2, dims.z / 2);
		this.world.createCollider(colDesc, rigidBody);
	}

	if (objectMesh.userData.logicProperties && objectMesh.userData.logicProperties.isTraversable) {
		const n = rigidBody.numColliders();
		for (let i = 0; i < n; i++) {
			rigidBody.collider(i).setSensor(true);
		}
	}
}

export function updateObjectPhysics(this: Game, object: THREE.Object3D) {
	this.regenerateObjectPhysics(object);
}
