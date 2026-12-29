export function validateRaceNodes(raw: unknown): string[] {
	if (raw === undefined) return [];
	if (!Array.isArray(raw)) return ["objects: usa una lista."];
	const errors: string[] = [];
	let count = 0;
	for (let i = 0; i < raw.length; i++) {
		const race = (raw[i] as any)?.logicProperties?.race;
		if (race === undefined) continue;
		const path = `objects[${i}].logicProperties.race`; count++;
		if (!race || typeof race !== "object" || Array.isArray(race)) { errors.push(`${path}: usa un objeto.`); continue; }
		if (typeof race.id !== "string" || !/^[\w-]{1,64}$/.test(race.id)) errors.push(`${path}.id: usa 1-64 caracteres alfanuméricos, guion o guion bajo.`);
		if (!["start", "checkpoint", "finish"].includes(race.role)) errors.push(`${path}.role: usa start, checkpoint o finish.`);
		if (race.role === "checkpoint" && (!Number.isInteger(race.index) || race.index < 0 || race.index > 99)) errors.push(`${path}.index: usa un entero entre 0 y 99.`);
		if (race.role !== "checkpoint" && race.index !== undefined) errors.push(`${path}.index: solo se permite en checkpoints.`);
		if (race.role === "start" && race.countdownSeconds !== undefined && (typeof race.countdownSeconds !== "number" || !Number.isFinite(race.countdownSeconds) || race.countdownSeconds < 0 || race.countdownSeconds > 60)) errors.push(`${path}.countdownSeconds: número entre 0 y 60.`);
		if (race.role !== "start" && race.countdownSeconds !== undefined) errors.push(`${path}.countdownSeconds: solo se permite en start.`);
	}
	if (count > 128) errors.push("race: máximo 128 nodos por mapa.");
	return errors;
}

export function validateCameraZones(raw: unknown): string[] {
	if (raw === undefined) return [];
	if (!Array.isArray(raw)) return ["objects: usa una lista."];
	const errors: string[] = [];
	for (let i = 0; i < raw.length; i++) {
		const zone = (raw[i] as any)?.logicProperties?.cameraZone;
		if (zone === undefined || zone === null) continue;
		const path = `objects[${i}].logicProperties.cameraZone`;
		if (!zone || typeof zone !== "object" || Array.isArray(zone)) { errors.push(`${path}: usa un objeto.`); continue; }
		if (typeof zone.cameraId !== "string" || !/^[\w-]{1,64}$/.test(zone.cameraId)) errors.push(`${path}.cameraId: usa 1-64 caracteres alfanuméricos, guion o guion bajo.`);
		if (zone.restore !== "on-exit") errors.push(`${path}.restore: valor desconocido.`);
	}
	return errors;
}
