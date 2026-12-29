import type { PlatformAsset } from "../../platform/api";
import type { MotionAudioCue, MotionComposition } from "../../../../server/shared/viperMotionContract";
import { createVpButton, injectVpSystemStyles } from "@viper/ui-components";
import { MotionAudioCues } from "./MotionAudioCues";

export function createMotionAudioPanel(options: {
	composition: MotionComposition;
	/** Applies the cues to the composition (history + validation); false when the contract rejected them. */
	onChange(next: MotionAudioCue[]): boolean;
	listAudioAssets(): Promise<PlatformAsset[]>;
	loadSource(assetId: string): Promise<string>;
}): HTMLElement {
	injectVpSystemStyles();
	const panel = document.createElement("div");
	panel.className = "vp-motion-audio";
	const title = document.createElement("span"); title.textContent = "SONIDO"; title.className = "vp-motion-audio-title"; panel.appendChild(title);
	const previewNote = document.createElement("span"); previewNote.textContent = "Vista previa: inicia desde 0; pausar o buscar detiene el audio."; previewNote.className = "vp-motion-help";
	let cues = structuredClone(options.composition.audio ?? []);
	let assets: PlatformAsset[] = [];
	let testAudio: MotionAudioCues | null = null;
	const notice = document.createElement("span"); notice.setAttribute("role", "status"); notice.className = "vp-motion-audio-notice";
	const emit = (next: MotionAudioCue[]) => {
		if (options.onChange(structuredClone(next))) { cues = next; notice.textContent = ""; }
		else notice.textContent = "Ese ajuste no cumple el contrato de sonido; se mantiene el anterior.";
		render();
	};
	const field = (label: string, value: number, min: number, max: number, step: number, change: (value: number) => void) => {
		const wrap = document.createElement("label"); wrap.className = "vp-motion-audio-field"; wrap.append(label);
		const input = document.createElement("input"); input.type = "number"; input.className = "vp-input"; input.min = String(min); input.max = String(max); input.step = String(step); input.value = String(value);
		input.onchange = () => { const n = Number(input.value); if (Number.isFinite(n) && n >= min && n <= max) change(n); }; wrap.appendChild(input); return wrap;
	};
	const render = () => {
		panel.replaceChildren(title, previewNote, notice);
		cues.forEach((cue, index) => {
			const row = document.createElement("div"); row.className = "vp-card vp-motion-audio-card";
			const select = document.createElement("select"); select.className = "vp-select";
			const placeholder = document.createElement("option"); placeholder.value = ""; placeholder.textContent = "Elegir sonido…"; select.appendChild(placeholder);
			for (const asset of assets) { const opt = document.createElement("option"); opt.value = asset.id; opt.textContent = asset.name; select.appendChild(opt); }
			select.value = cue.assetId; select.onchange = () => update(index, { assetId: select.value });
			const phase = document.createElement("select"); phase.className = "vp-select";
			for (const [value, label] of [["enter", "Entrada"], ["ambient", "Ambiente"], ["exit", "Salida"]]) { const opt = document.createElement("option"); opt.value = value; opt.textContent = label; phase.appendChild(opt); }
			phase.value = cue.phase; phase.onchange = () => { const next = { ...cue, phase: phase.value as MotionAudioCue["phase"] }; if (next.phase !== "ambient") delete next.loop; update(index, next); };
			const controls = document.createElement("div"); controls.className = "vp-motion-audio-grid";
			controls.append(field("Momento (ms)", cue.at ?? 0, 0, options.composition.durationMs, 1, (at) => update(index, { at })));
			controls.append(field("Volumen", cue.volume ?? 0.8, 0, 1, 0.05, (volume) => update(index, { volume })));
			controls.append(field("Fundido entrada", cue.fadeInMs ?? 0, 0, 5000, 1, (fadeInMs) => update(index, { fadeInMs })));
			controls.append(field("Fundido salida", cue.fadeOutMs ?? 0, 0, 5000, 1, (fadeOutMs) => update(index, { fadeOutMs })));
			if (cue.phase === "ambient") { const loopLabel = document.createElement("label"); loopLabel.className = "vp-check-row vp-motion-audio-loop"; const loop = document.createElement("input"); loop.type = "checkbox"; loop.className = "vp-check"; loop.checked = cue.loop ?? false; loop.onchange = () => update(index, { loop: loop.checked }); loopLabel.append(loop, "Bucle"); controls.append(loopLabel); }
			const actions = document.createElement("div"); actions.className = "vp-motion-actions";
			const test = createVpButton({ label: "Probar", icon: "play", variant: "secondary", size: "xs", onClick: () => { testAudio?.dispose(); const oneShot = { ...cue, loop: false }; testAudio = new MotionAudioCues([oneShot], options.loadSource); testAudio.playCue(oneShot); } });
			const remove = createVpButton({ label: "Quitar", icon: "delete", variant: "danger", size: "xs", onClick: () => emit(cues.filter((_, i) => i !== index)) }); actions.append(test, remove);
			row.append(select, phase, controls, actions); panel.appendChild(row);
		});
		const add = createVpButton({ label: "Añadir sonido", icon: "add", variant: "tinted", accent: "var(--vp-accent)", size: "sm", disabled: cues.length >= 8, onClick: async () => {
			if (cues.length >= 8) return;
			try { if (!assets.length) assets = (await options.listAudioAssets()).filter((item) => item.kind === "SOUND"); } catch { notice.textContent = "No se pudo leer tu biblioteca de sonidos."; return; }
			const asset = assets[0];
			if (!asset) { notice.textContent = "Sube un sonido a tu biblioteca para añadirlo aquí."; return; }
			emit([...cues, { id: `audio_${Date.now().toString(36)}`, assetId: asset.id, phase: "ambient", volume: 0.8 }]);
		} });
		panel.appendChild(add);
	};
	const update = (index: number, patch: Partial<MotionAudioCue>) => emit(cues.map((cue, i) => i === index ? { ...cue, ...patch } : cue));
	void options.listAudioAssets().then((items) => { assets = items.filter((asset) => asset.kind === "SOUND"); render(); }).catch(() => {});
	render();
	return panel;
}
