export const STANDARD_CAMERA_PROFILE_ID = "standard";

export const STANDARD_CAMERA_PRESET_PROFILE = {
	style: "third-person" as const,
	behavior: "standard" as const,
	distance: 1.5,
	height: 2,
	shoulder: 0.4,
	fov: 75,
	smoothing: 0,
	transition: "smooth" as const,
	transitionSeconds: 0.6,
	orientationMode: "free" as const,
	orientationReference: "target-heading" as const,
	recenterDelaySeconds: 1.5,
	recenterSpeed: 3,
	recenterDeadZoneDeg: 4,
	recenterPitch: false,
	anticipationSeconds: 0,
	maxAngularLagDeg: 24,
	collisionResponse: "pull-in" as const,
	collisionMinDistance: 0.3,
	collisionMaxRise: 3,
	collisionRecoverSpeed: 8,
};

export function createStandardCameraProfile(id = STANDARD_CAMERA_PROFILE_ID, name = "Cámara estándar") {
	return {
		id,
		name,
		...STANDARD_CAMERA_PRESET_PROFILE,
	};
}
