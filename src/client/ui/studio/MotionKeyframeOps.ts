import { MOTION_LIMITS, type MotionComposition, type MotionEase, type MotionTrack, type MotionValue } from "../../../../server/shared/viperMotionContract";

export type KeyframeEditResult = { index: number; error?: never } | { index?: never; error: string };
const unsupported = new Set(["blur", "brightness", "draw", "scramble", "morph", "motionPath"]);

export interface CopiedMotionKeyframe {
	value: MotionValue;
	/** The curve leading into this keyframe, when explicitly authored. */
	incomingEase?: MotionEase | null;
}

export function copyMotionKeyframe(track: MotionTrack, property: string, index: number): CopiedMotionKeyframe | null {
	const values = track.properties[property];
	const times = motionKeyframeTimes(track, property);
	if (!Array.isArray(values) || !times || !Number.isInteger(index) || index < 0 || index >= times.length) return null;
	const incomingEase = index > 0 ? track.segmentEases?.[property]?.[index - 1] : undefined;
	return { value: structuredClone(values[index]!), ...(incomingEase !== undefined ? { incomingEase: structuredClone(incomingEase) } : {}) };
}

/** Paste is insert-only: an occupied time must never silently replace a creator's value or curve. */
export function pasteMotionKeyframe(track: MotionTrack, property: string, offset: number, copied: CopiedMotionKeyframe): KeyframeEditResult {
	const times = motionKeyframeTimes(track, property);
	if (!times) return { error: `${property}: esta propiedad no admite fotogramas con tiempo exacto.` };
	if (times.includes(offset)) return { error: `Ya existe un fotograma a ${offset} ms en ${property}.` };
	const inserted = insertMotionKeyframe(track, property, offset, copied.value);
	if (inserted.error) return inserted;
	if (copied.incomingEase !== undefined) {
		const eases = (track.segmentEases ||= {})[property] ||= Array.from({ length: times.length }, () => null);
		eases[inserted.index - 1] = structuredClone(copied.incomingEase);
	}
	return inserted;
}

/** Resizes exact keyframe offsets with their track; values and per-segment curves keep their indices. */
export function resizeMotionTrack(track: MotionTrack, duration: number): { error?: string } {
	if (!Number.isInteger(duration) || duration < 0 || duration > MOTION_LIMITS.durationMs) return { error: `La duración debe estar entre 0 y ${MOTION_LIMITS.durationMs} ms.` };
	const priorDuration = track.duration;
	const retimed: Record<string, number[]> = {};
	for (const property of Object.keys(track.keyframeTimes || {})) {
		const times = motionKeyframeTimes(track, property);
		if (!times) return { error: `${property}: los tiempos de fotogramas no son válidos.` };
		if (duration < times.length - 1) return { error: `${property}: la duración necesita al menos ${times.length - 1} ms para conservar todos los fotogramas.` };
		const next = [0];
		for (let index = 1; index < times.length - 1; index++) {
			const scaled = Math.round(times[index]! / priorDuration * duration);
			next.push(Math.max(next[index - 1]! + 1, Math.min(scaled, duration - (times.length - 1 - index))));
		}
		next.push(duration);
		retimed[property] = next;
	}
	track.duration = duration;
	if (track.keyframeTimes) Object.assign(track.keyframeTimes, retimed);
	return {};
}

/** Auto-Key a numeric property while keeping every other property's exact timing and curves intact. */
export function setMotionNumericKeyframe(track: MotionTrack, property: string, offset: number, initial: number, value: number): KeyframeEditResult {
	if (!Number.isInteger(offset) || offset <= 0 || offset > MOTION_LIMITS.durationMs || !Number.isFinite(initial) || !Number.isFinite(value)) return { error: "El fotograma necesita un tiempo y valores numéricos válidos." };
	return setMotionKeyframe(track, property, offset, initial, value);
}

/** Auto-Key a validated number or color without retiming any other property's inner keyframes. */
export function setMotionKeyframe(track: MotionTrack, property: string, offset: number, initial: MotionValue, value: MotionValue): KeyframeEditResult {
	if (!Number.isInteger(offset) || offset <= 0 || offset > MOTION_LIMITS.durationMs) return { error: "El fotograma necesita un tiempo y valores válidos." };
	const values = track.properties[property];
	if (values !== undefined && !Array.isArray(values)) return { error: `${property}: la propiedad no admite Auto-Key.` };
	if (offset > track.duration) {
		for (const [key, list] of Object.entries(track.properties)) {
			if (!Array.isArray(list) || !motionKeyframeTimes(track, key) || list.length >= MOTION_LIMITS.keyframes) return { error: `${key}: no se puede ampliar la pista sin alterar sus fotogramas.` };
		}
		for (const [key, list] of Object.entries(track.properties)) {
			const times = motionKeyframeTimes(track, key)!;
			const keyframes = list as MotionValue[];
			keyframes.push(key === property ? value : structuredClone(keyframes[keyframes.length - 1]!));
			(track.keyframeTimes ||= {})[key] = [...times, offset];
			track.segmentEases?.[key]?.push(null);
		}
		track.duration = offset;
		if (values === undefined) {
			track.properties[property] = [initial, value];
			(track.keyframeTimes ||= {})[property] = [0, offset];
		}
		return { index: (track.properties[property] as MotionValue[]).length - 1 };
	}
	if (values === undefined) {
		track.properties[property] = offset === track.duration ? [initial, value] : [initial, value, value];
		(track.keyframeTimes ||= {})[property] = offset === track.duration ? [0, offset] : [0, offset, track.duration];
		return { index: 1 };
	}
	const times = motionKeyframeTimes(track, property);
	if (!times) return { error: `${property}: la pista no admite tiempos exactos.` };
	const existing = times.indexOf(offset);
	if (existing >= 0) {
		values[existing] = value;
		return { index: existing };
	}
	return insertMotionKeyframe(track, property, offset, value);
}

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

/** Moves keyframes from several properties atomically; every property keeps its own ordering. */
export function shiftMotionKeyframeSelection(
	track: MotionTrack,
	selection: Array<{ property: string; indices: number[] }>,
	delta: number,
): KeyframeEditResult {
	if (!selection.length || !Number.isInteger(delta)) return { error: "Selecciona fotogramas interiores para mover." };
	const candidate = structuredClone(track);
	for (const group of selection) {
		const result = shiftMotionKeyframes(candidate, group.property, group.indices, delta);
		if (result.error) return result;
	}
	track.keyframeTimes = candidate.keyframeTimes;
	return { index: selection[0]!.indices[0] };
}

/** Multi-track counterpart: either every selected property moves or the composition is unchanged. */
export function shiftMotionKeyframesAcrossTracks(
	composition: MotionComposition,
	selection: Array<{ trackIndex: number; property: string; indices: number[] }>,
	delta: number,
): KeyframeEditResult {
	if (!selection.length) return { error: "Selecciona fotogramas interiores para mover." };
	const candidate = structuredClone(composition);
	for (const group of selection) {
		const track = candidate.timeline[group.trackIndex];
		if (!track) return { error: "Una de las pistas seleccionadas ya no existe." };
		const result = shiftMotionKeyframes(track, group.property, group.indices, delta);
		if (result.error) return result;
	}
	for (const index of new Set(selection.map(group => group.trackIndex))) {
		composition.timeline[index]!.keyframeTimes = candidate.timeline[index]!.keyframeTimes;
	}
	return { index: selection[0]!.indices[0] };
}
