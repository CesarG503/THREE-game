import { normalizeCameraTimeSequence, type CameraTimeSequence } from "../../../../server/shared/cameraTimeSequence";
import type { CameraProfile } from "../../camera/cameraProfiles";

type Options = {
	config: Record<string, unknown>;
	profiles: CameraProfile[];
	onChange(sequence: CameraTimeSequence): void;
	onLoadCinematicSequence(): void;
	onSave(): Promise<void>;
};

export function createCameraTimeSequenceEditor({ config, profiles, onChange, onLoadCinematicSequence, onSave }: Options): HTMLElement {
	let sequence = normalizeCameraTimeSequence(config.cameraTimeSequence, profiles);
	const section = document.createElement("section");
	section.className = "camera-time-sequence";
	const header = document.createElement("div");
	header.className = "camera-time-sequence-header";
	const heading = document.createElement("div");
	const title = document.createElement("h3"); title.textContent = "Cámaras por tiempo de carrera";
	const help = document.createElement("p"); help.textContent = "Elige una cámara y el segundo en que empieza cada fase. El tiempo se cuenta desde la salida; al terminar la carrera vuelve la cámara correspondiente al rol o vehículo.";
	heading.append(title, help);
	const enabledLabel = document.createElement("label"); enabledLabel.className = "camera-time-sequence-toggle";
	const enabled = document.createElement("input"); enabled.type = "checkbox"; enabled.checked = sequence.enabled;
	const enabledText = document.createElement("span"); enabledText.textContent = "Activar secuencia en carreras";
	enabledLabel.append(enabled, enabledText);
	header.append(heading, enabledLabel);
	section.appendChild(header);
	const rows = document.createElement("div"); rows.className = "camera-time-sequence-rows";
	section.appendChild(rows);
	const footer = document.createElement("div"); footer.className = "camera-time-sequence-footer";
	const note = document.createElement("small"); note.className = "camera-time-sequence-note";
	const add = document.createElement("button"); add.type = "button"; add.textContent = "＋ Añadir fase"; add.disabled = profiles.length === 0;
	const cinematic = document.createElement("button"); cinematic.type = "button"; cinematic.className = "camera-sequence-cinematic"; cinematic.textContent = "Crear secuencia recomendada"; cinematic.title = "Carga fases y perfiles de cámara recomendados para una carrera";
	const save = document.createElement("button"); save.type = "button"; save.textContent = "Guardar mapa";
	footer.append(note, add, cinematic, save); section.appendChild(footer);

	const commit = () => {
		sequence = normalizeCameraTimeSequence(sequence, profiles);
		config.cameraTimeSequence = sequence;
		onChange(sequence);
		renderRows();
	};
	const makeSelect = (selectedId: string, onSelect: (id: string) => void) => {
		const select = document.createElement("select"); select.setAttribute("aria-label", "Cámara de esta fase");
		for (const profile of profiles) {
			const option = document.createElement("option"); option.value = profile.id;
			option.textContent = `${profile.name} · ${profile.style === "first-person" ? "Primera persona" : profile.style === "fixed" ? "Cámara fija" : profile.style === "top-down" ? "Vista superior" : "Tercera persona"}`;
			select.appendChild(option);
		}
		select.value = selectedId;
		select.onchange = () => onSelect(select.value);
		return select;
	};
	const renderRows = () => {
		rows.replaceChildren();
		sequence.phases.forEach((phase, index) => {
			const row = document.createElement("div"); row.className = "camera-time-sequence-row";
			const atLabel = document.createElement("label"); atLabel.textContent = `Fase ${index + 1} · desde`;
			const seconds = document.createElement("input"); seconds.type = "number"; seconds.min = "0"; seconds.max = "3600"; seconds.step = "0.5"; seconds.value = String(phase.startSeconds); seconds.setAttribute("aria-label", `Inicio de fase ${index + 1}, en segundos`);
			const unit = document.createElement("span"); unit.textContent = "s";
			const select = makeSelect(phase.profileId, id => { sequence.phases[index].profileId = id; commit(); });
			const remove = document.createElement("button"); remove.type = "button"; remove.textContent = "Quitar"; remove.setAttribute("aria-label", `Quitar fase ${index + 1}`);
			seconds.onchange = () => {
				const nextTime = Math.max(0, Math.min(3600, Number(seconds.value) || 0));
				if (sequence.phases.some((candidate, candidateIndex) => candidateIndex !== index && candidate.startSeconds === nextTime)) {
					seconds.value = String(phase.startSeconds);
					note.textContent = "Cada fase debe comenzar en un tiempo distinto.";
					return;
				}
				sequence.phases[index].startSeconds = nextTime;
				sequence.phases.sort((a, b) => a.startSeconds - b.startSeconds);
				commit();
			};
			remove.disabled = sequence.phases.length <= 2;
			remove.onclick = () => { sequence.phases.splice(index, 1); commit(); };
			row.append(atLabel, seconds, unit, select, remove); rows.appendChild(row);
		});
		note.textContent = sequence.enabled
			? `Activa · ${sequence.phases.length} fases. La última continúa hasta acabar la carrera.`
			: sequence.phases.length >= 2
				? "Preparada, todavía no activa."
				: "Carga la secuencia recomendada o crea primero varios perfiles.";
		enabled.checked = sequence.enabled;
	};
	enabled.onchange = () => { sequence.enabled = enabled.checked && sequence.phases.length >= 2; commit(); };
	add.onclick = () => {
		if (!profiles.length || sequence.phases.length >= 8) return;
		const startSeconds = sequence.phases.length ? sequence.phases[sequence.phases.length - 1].startSeconds + 10 : 0;
		sequence.phases.push({ startSeconds: Math.min(3600, startSeconds), profileId: profiles[0].id });
		sequence.phases.sort((a, b) => a.startSeconds - b.startSeconds);
		commit();
	};
	cinematic.onclick = onLoadCinematicSequence;
	save.onclick = async () => {
		save.disabled = true;
		try { await onSave(); note.textContent = "Mapa guardado con la secuencia."; }
		catch (error) { note.textContent = error instanceof Error ? error.message : "No se pudo guardar el mapa."; }
		finally { save.disabled = false; }
	};
	renderRows();
	return section;
}
