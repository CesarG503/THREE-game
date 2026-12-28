export type CameraTimeSequencePhase = { startSeconds: number; profileId: string };
export type CameraTimeSequence = { enabled: boolean; phases: CameraTimeSequencePhase[] };

export const MAX_CAMERA_SEQUENCE_PHASES = 8;
export const MAX_CAMERA_SEQUENCE_SECONDS = 3600;

function usableProfileIds(profiles: unknown): Set<string> {
	return new Set(Array.isArray(profiles)
		? profiles.map((profile: any) => profile?.id).filter((id: unknown): id is string => typeof id === "string" && id.trim().length > 0 && id.length <= 64)
		: []);
}

export function validateCameraTimeSequence(raw: unknown, profiles: unknown): string[] {
	if (raw === undefined || raw === null) return [];
	if (typeof raw !== "object" || Array.isArray(raw)) return ["gameConfig.cameraTimeSequence: usa un objeto { enabled, phases }."];
	const value = raw as Record<string, unknown>;
	const errors: string[] = [];
	if (typeof value.enabled !== "boolean") errors.push("gameConfig.cameraTimeSequence.enabled: debe ser booleano.");
	if (!Array.isArray(value.phases) || value.phases.length > MAX_CAMERA_SEQUENCE_PHASES) {
		return [...errors, `gameConfig.cameraTimeSequence.phases: usa una lista de hasta ${MAX_CAMERA_SEQUENCE_PHASES} fases.`];
	}
	const ids = usableProfileIds(profiles);
	let previous = -1;
	value.phases.forEach((phase: any, index) => {
		const path = `gameConfig.cameraTimeSequence.phases[${index}]`;
		if (!phase || typeof phase !== "object" || Array.isArray(phase)) { errors.push(`${path}: usa un objeto.`); return; }
		if (typeof phase.startSeconds !== "number" || !Number.isFinite(phase.startSeconds) || phase.startSeconds < 0 || phase.startSeconds > MAX_CAMERA_SEQUENCE_SECONDS) {
			errors.push(`${path}.startSeconds: número fuera de 0–${MAX_CAMERA_SEQUENCE_SECONDS} segundos.`);
		} else if (phase.startSeconds <= previous) errors.push(`${path}.startSeconds: las fases deben estar en orden y no repetir tiempos.`);
		else previous = phase.startSeconds;
		if (typeof phase.profileId !== "string" || !ids.has(phase.profileId)) errors.push(`${path}.profileId: selecciona un perfil de cámara existente.`);
	});
	if (value.enabled === true && (value.phases.length < 2 || new Set(value.phases.map((phase: any) => phase?.profileId)).size < 2)) errors.push("gameConfig.cameraTimeSequence: activa la secuencia con al menos dos fases y dos perfiles distintos.");
	return errors;
}

export function normalizeCameraTimeSequence(raw: unknown, profiles: unknown): CameraTimeSequence {
	if (!raw || typeof raw !== "object" || Array.isArray(raw)) return { enabled: false, phases: [] };
	const value = raw as Record<string, unknown>;
	const ids = usableProfileIds(profiles);
	const phases = Array.isArray(value.phases)
		? value.phases.slice(0, MAX_CAMERA_SEQUENCE_PHASES).flatMap((phase: any) => {
			if (!phase || typeof phase !== "object" || Array.isArray(phase)) return [];
			const startSeconds = Number(phase.startSeconds);
			if (!Number.isFinite(startSeconds) || startSeconds < 0 || startSeconds > MAX_CAMERA_SEQUENCE_SECONDS || typeof phase.profileId !== "string" || !ids.has(phase.profileId)) return [];
			return [{ startSeconds, profileId: phase.profileId }];
		}).sort((a, b) => a.startSeconds - b.startSeconds)
		: [];
	const unique: CameraTimeSequencePhase[] = [];
	for (const phase of phases) {
		const last = unique[unique.length - 1];
		if (!last || phase.startSeconds > last.startSeconds) unique.push(phase);
	}
	return { enabled: value.enabled === true && unique.length >= 2 && new Set(unique.map(phase => phase.profileId)).size >= 2, phases: unique };
}

export function cameraTimeSequencePhaseAt(sequence: CameraTimeSequence, elapsedSeconds: number): CameraTimeSequencePhase | null {
	if (!sequence.enabled || !Number.isFinite(elapsedSeconds) || elapsedSeconds < 0) return null;
	let active: CameraTimeSequencePhase | null = null;
	for (const phase of sequence.phases) {
		if (phase.startSeconds > elapsedSeconds) break;
		active = phase;
	}
	return active;
}
