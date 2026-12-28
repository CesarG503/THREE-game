import type { PlatformAsset } from "../../platform/api";
import type { MotionAudioCue, MotionComposition } from "../../../../server/shared/viperMotionContract";
import { MotionAudioCues } from "./MotionAudioCues";
import { StudioTokens } from "./StudioTokens";

export function createMotionAudioPanel(options: {
	composition: MotionComposition;
	/** Applies the cues to the composition (history + validation); false when the contract rejected them. */
	onChange(next: MotionAudioCue[]): boolean;
	listAudioAssets(): Promise<PlatformAsset[]>;
	loadSource(assetId: string): Promise<string>;
}): HTMLElement {
	const panel = document.createElement("div");
	panel.style.cssText = `display:flex;flex-direction:column;gap:7px;border-top:1px solid ${StudioTokens.colors.borderSubtle};padding-top:10px;`;
	const title = document.createElement("span"); title.textContent = "SONIDO"; title.style.cssText = `font-size:10px;font-weight:700;color:${StudioTokens.colors.accent};letter-spacing:.5px;`; panel.appendChild(title);
	const previewNote = document.createElement("span"); previewNote.textContent = "Vista previa: inicia desde 0; pausar o buscar detiene el audio."; previewNote.style.cssText = `font-size:9px;color:${StudioTokens.colors.textSecondary};`;
	let cues = structuredClone(options.composition.audio ?? []);
	let assets: PlatformAsset[] = [];
	let testAudio: MotionAudioCues | null = null;
	const notice = document.createElement("span"); notice.setAttribute("role", "status"); notice.style.cssText = `font-size:10px;color:${StudioTokens.colors.warning ?? StudioTokens.colors.textSecondary};`;
	const emit = (next: MotionAudioCue[]) => {
		if (options.onChange(structuredClone(next))) { cues = next; notice.textContent = ""; }
		else notice.textContent = "Ese ajuste no cumple el contrato de sonido; se mantiene el anterior.";
		render();
	};
	const field = (label: string, value: number, min: number, max: number, step: number, change: (value: number) => void) => {
		const wrap = document.createElement("label"); wrap.style.cssText = `display:flex;align-items:center;justify-content:space-between;gap:6px;font-size:10px;color:${StudioTokens.colors.textSecondary};`; wrap.append(label);
		const input = document.createElement("input"); input.type = "number"; input.min = String(min); input.max = String(max); input.step = String(step); input.value = String(value); input.style.cssText = `width:72px;background:${StudioTokens.colors.surface2};border:1px solid ${StudioTokens.colors.borderNormal};border-radius:4px;color:${StudioTokens.colors.textPrimary};padding:4px;`;
		input.onchange = () => { const n = Number(input.value); if (Number.isFinite(n) && n >= min && n <= max) change(n); }; wrap.appendChild(input); return wrap;
	};
	const render = () => {
		panel.replaceChildren(title, previewNote, notice);
		cues.forEach((cue, index) => {
			const row = document.createElement("div"); row.style.cssText = `display:flex;flex-direction:column;gap:5px;padding:7px;background:${StudioTokens.colors.surface2};border:1px solid ${StudioTokens.colors.borderSubtle};border-radius:5px;`;
			const select = document.createElement("select"); select.style.cssText = `background:${StudioTokens.colors.surface1};color:${StudioTokens.colors.textPrimary};border:1px solid ${StudioTokens.colors.borderNormal};padding:4px;border-radius:4px;`;
			const placeholder = document.createElement("option"); placeholder.value = ""; placeholder.textContent = "Elegir sonido…"; select.appendChild(placeholder);
			for (const asset of assets) { const opt = document.createElement("option"); opt.value = asset.id; opt.textContent = asset.name; select.appendChild(opt); }
			select.value = cue.assetId; select.onchange = () => update(index, { assetId: select.value });
			const phase = document.createElement("select"); phase.style.cssText = select.style.cssText;
			for (const [value, label] of [["enter", "Entrada"], ["ambient", "Ambiente"], ["exit", "Salida"]]) { const opt = document.createElement("option"); opt.value = value; opt.textContent = label; phase.appendChild(opt); }
			phase.value = cue.phase; phase.onchange = () => { const next = { ...cue, phase: phase.value as MotionAudioCue["phase"] }; if (next.phase !== "ambient") delete next.loop; update(index, next); };
			const controls = document.createElement("div"); controls.style.cssText = `display:grid;grid-template-columns:1fr 1fr;gap:4px;`;
			controls.append(field("Momento (ms)", cue.at ?? 0, 0, options.composition.durationMs, 1, (at) => update(index, { at })));
			controls.append(field("Volumen", cue.volume ?? 0.8, 0, 1, 0.05, (volume) => update(index, { volume })));
			controls.append(field("Fundido entrada", cue.fadeInMs ?? 0, 0, 5000, 1, (fadeInMs) => update(index, { fadeInMs })));
			controls.append(field("Fundido salida", cue.fadeOutMs ?? 0, 0, 5000, 1, (fadeOutMs) => update(index, { fadeOutMs })));
			if (cue.phase === "ambient") { const loopLabel = document.createElement("label"); loopLabel.style.cssText = `font-size:10px;color:${StudioTokens.colors.textSecondary};`; const loop = document.createElement("input"); loop.type = "checkbox"; loop.checked = cue.loop ?? false; loop.onchange = () => update(index, { loop: loop.checked }); loopLabel.append(loop, " Bucle"); controls.append(loopLabel); }
			const actions = document.createElement("div"); actions.style.cssText = `display:flex;gap:5px;`;
			const test = document.createElement("button"); test.type = "button"; test.textContent = "Probar"; test.onclick = () => { testAudio?.dispose(); const oneShot = { ...cue, loop: false }; testAudio = new MotionAudioCues([oneShot], options.loadSource); testAudio.playCue(oneShot); };
			const remove = document.createElement("button"); remove.type = "button"; remove.textContent = "Quitar"; remove.onclick = () => emit(cues.filter((_, i) => i !== index)); actions.append(test, remove);
			row.append(select, phase, controls, actions); panel.appendChild(row);
		});
		const add = document.createElement("button"); add.type = "button"; add.textContent = "＋ Añadir sonido"; add.onclick = async () => {
			if (cues.length >= 8) return;
			try { if (!assets.length) assets = (await options.listAudioAssets()).filter((item) => item.kind === "SOUND"); } catch { notice.textContent = "No se pudo leer tu biblioteca de sonidos."; return; }
			const asset = assets[0];
			if (!asset) { notice.textContent = "Sube un sonido a tu biblioteca para añadirlo aquí."; return; }
			emit([...cues, { id: `audio_${Date.now().toString(36)}`, assetId: asset.id, phase: "ambient", volume: 0.8 }]);
		};
		add.disabled = cues.length >= 8; panel.appendChild(add);
	};
	const update = (index: number, patch: Partial<MotionAudioCue>) => emit(cues.map((cue, i) => i === index ? { ...cue, ...patch } : cue));
	void options.listAudioAssets().then((items) => { assets = items.filter((asset) => asset.kind === "SOUND"); render(); }).catch(() => {});
	render();
	return panel;
}
