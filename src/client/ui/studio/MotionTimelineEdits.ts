import { resolveTrackStart, type MotionComposition, type MotionTrack } from "./ViperMotion";

export function scaleMotionTracks(composition: MotionComposition, indices: number[], factor: number): string | null {
	if (!Number.isFinite(factor) || factor < 0.25 || factor > 4) return "El factor debe estar entre 0.25 y 4.";
	const tracks = [...new Set(indices)].map((index) => composition.timeline[index]).filter((track): track is MotionTrack => Boolean(track));
	if (!tracks.length) return "Selecciona al menos una pista.";
	const origin = Math.min(...tracks.map((track) => resolveTrackStart(track, composition.labels)));
	const scaled = tracks.map((track) => ({ track, start: Math.round(origin + (resolveTrackStart(track, composition.labels) - origin) * factor), duration: Math.round(track.duration * factor) }));
	if (scaled.some(({ start, duration }) => start < 0 || start + duration > composition.durationMs)) return "El retime excede durationMs de la composición.";
	for (const { track, start, duration } of scaled) {
		if (typeof track.at === "number") track.at = start;
		else track.at = { ...track.at, offset: (track.at.offset ?? 0) + start - resolveTrackStart(track, composition.labels) };
		track.duration = duration;
	}
	return null;
}

export function shiftMotionTracks(composition: MotionComposition, indices: number[], deltaMs: number): string | null {
	if (!Number.isFinite(deltaMs)) return "El desplazamiento debe ser un número finito.";
	const tracks = [...new Set(indices)].map((index) => composition.timeline[index]).filter((track): track is MotionTrack => Boolean(track));
	if (!tracks.length) return "Selecciona al menos una pista.";
	if (tracks.some((track) => resolveTrackStart(track, composition.labels) + deltaMs < 0 || resolveTrackStart(track, composition.labels) + deltaMs + track.duration > composition.durationMs)) return "El desplazamiento excede los límites de durationMs.";
	for (const track of tracks) {
		if (typeof track.at === "number") track.at += deltaMs;
		else track.at = { ...track.at, offset: (track.at.offset ?? 0) + deltaMs };
	}
	return null;
}

export function createMotionLabel(labels: Record<string, number>, timeMs: number): string {
	let suffix = 1;
	while (Object.hasOwn(labels, `marca_${suffix}`)) suffix++;
	labels[`marca_${suffix}`] = Math.max(0, Math.round(timeMs));
	return `marca_${suffix}`;
}

export function renameMotionLabel(labels: Record<string, number>, oldName: string, nextName: string): string | null {
	const name = nextName.trim();
	if (!/^[a-z][a-z0-9_]{0,31}$/.test(name)) return "Usa minúsculas, números o _; empieza por una letra (máximo 32 caracteres).";
	if (!Object.hasOwn(labels, oldName)) return "La marca ya no existe.";
	if (name !== oldName && Object.hasOwn(labels, name)) return "Ya existe una marca con ese nombre.";
	if (name !== oldName) { labels[name] = labels[oldName]!; delete labels[oldName]; }
	return null;
}
