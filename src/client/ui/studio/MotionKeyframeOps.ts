import { MOTION_LIMITS, type MotionTrack, type MotionValue } from "../../../../server/shared/viperMotionContract";

export type KeyframeEditResult = { index: number; error?: never } | { index?: never; error: string };
const unsupported = new Set(["blur", "brightness", "draw", "scramble", "morph", "motionPath"]);

/** Materialize the legacy even spacing only when an edit actually needs explicit times. */
export function motionKeyframeTimes(track: MotionTrack, property: string): number[] | null {
	const values = track.properties[property];
	if (!Array.isArray(values) || unsupported.has(property) || values.length < 2) return null;
	if (track.keyframeTimes?.[property]) return [...track.keyframeTimes[property]!];
	if (!Number.isInteger(track.duration) || track.duration < values.length - 1) return null;
	const times = values.map((_, index) => Math.round(index * track.duration / (values.length - 1)));
	return times.every((time, index) => index === 0 || time > times[index - 1]!) ? times : null;
}

export function insertMotionKeyframe(track: MotionTrack, property: string, offset: number, value?: MotionValue): KeyframeEditResult {
	const values = track.properties[property];
	const times = motionKeyframeTimes(track, property);
	if (!Array.isArray(values) || !times) return { error: `${property}: esta propiedad no admite fotogramas con tiempo exacto.` };
	if (!Number.isInteger(offset) || offset <= 0 || offset >= track.duration) return { error: `El fotograma debe estar dentro de la pista (1–${track.duration - 1} ms).` };
	const existing = times.indexOf(offset);
	if (existing >= 0) {
		if (value !== undefined) values[existing] = structuredClone(value);
		return { index: existing };
	}
	if (values.length >= MOTION_LIMITS.keyframes) return { error: `Máximo ${MOTION_LIMITS.keyframes} fotogramas por propiedad.` };
	const index = times.findIndex((time) => time > offset);
	if (index < 1) return { error: "No hay espacio temporal para insertar el fotograma." };
	values.splice(index, 0, structuredClone(value ?? values[index - 1]!));
	times.splice(index, 0, offset);
	const eases = track.segmentEases?.[property];
	if (eases) eases.splice(index - 1, 0, structuredClone(eases[index - 1]!));
	(track.keyframeTimes ||= {})[property] = times;
	return { index };
}

export function moveMotionKeyframe(track: MotionTrack, property: string, index: number, offset: number): KeyframeEditResult {
	const times = motionKeyframeTimes(track, property);
	if (!times || index <= 0 || index >= times.length - 1) return { error: "Selecciona un fotograma interior para moverlo." };
	if (!Number.isInteger(offset) || offset <= times[index - 1]! || offset >= times[index + 1]!) return { error: `Usa un tiempo entre ${times[index - 1]! + 1} y ${times[index + 1]! - 1} ms.` };
	times[index] = offset;
	(track.keyframeTimes ||= {})[property] = times;
	return { index };
}

export function deleteMotionKeyframe(track: MotionTrack, property: string, index: number): KeyframeEditResult {
	const values = track.properties[property];
	const times = motionKeyframeTimes(track, property);
	if (!Array.isArray(values) || !times || index <= 0 || index >= times.length - 1) return { error: "Solo se puede eliminar un fotograma interior; los extremos definen la pista." };
	values.splice(index, 1);
	times.splice(index, 1);
	const eases = track.segmentEases?.[property];
	if (eases) eases.splice(index, 1);
	(track.keyframeTimes ||= {})[property] = times;
	return { index: Math.min(index, values.length - 1) };
}

/** Moves a selection as one transaction. Occupied times and endpoints never get overwritten. */
export function shiftMotionKeyframes(track: MotionTrack, property: string, indices: number[], delta: number): KeyframeEditResult {
	const times = motionKeyframeTimes(track, property);
	if (!times || !indices.length || !Number.isInteger(delta) || new Set(indices).size !== indices.length || indices.some(index => !Number.isInteger(index) || index <= 0 || index >= times.length - 1)) {
		return { error: "Selecciona fotogramas interiores de una misma propiedad." };
	}
	const next = times.map((time, index) => indices.includes(index) ? time + delta : time);
	if (next.some((time, index) => index > 0 && time <= next[index - 1]!)) return { error: "El desplazamiento colisiona con otro fotograma." };
	(track.keyframeTimes ||= {})[property] = next;
	return { index: indices[0]! };
}
