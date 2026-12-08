import { animate } from "animejs/animation";
import { createDeathCubeScene, type DeathCubeScene } from "./DeathCubeBackground";
import {
	DEATH_ONLY_LAYER_TYPES,
	MOTION_LIMITS,
	formatMotionText,
	getMotionInitialValues,
	getMotionPhaseDuration,
	splitMotionTimeline,
	validateMotionCss,
	type MotionComposition,
	type MotionRuntimeContext,
} from "./ViperMotion";

export interface MotionProgress {
	value: number | null;
	percent: number | null;
	stage: string;
	label: string;
}

export interface MotionRendererOptions {
	context: MotionRuntimeContext;
	variables?: Record<string, string>;
	reducedMotion?: boolean;
	/** id del elemento raíz; se usa como ámbito del CSS. Por defecto `viper-motion-<n>`. */
	scopeId?: string;
}

export interface MotionRenderer {
	readonly element: HTMLElement;
	start(options?: { covered?: boolean }): void;
	setVariables(variables: Record<string, string>): void;
	setProgress(progress: MotionProgress): void;
	/** Cancela lo ambiental, reproduce las pistas exit y resuelve al terminar (≤ 2000 ms). Idempotente. */
	playExit(): Promise<void>;
	dispose(): void;
}

interface CancelableAnimation {
	cancel(): void;
}

interface TextBinding {
	node: HTMLElement;
	template: string;
}

interface ProgressBarBinding {
	node: HTMLElement;
	fill: HTMLElement;
	indeterminate: boolean;
	indeterminateAnim: CancelableAnimation | null;
}

const SAFE_SCOPE_ID = /^[a-z][a-z0-9_-]{0,63}$/;
const TEXT_LAYER_TYPES = new Set(["title", "subtitle", "text", "badge"]);
const PX_STYLE_KEYS = new Set(["fontSize", "borderWidth", "borderRadius", "padding"]);

let rendererSeq = 0;

function resolveScopeId(scopeId?: string): string {
	if (typeof scopeId === "string" && SAFE_SCOPE_ID.test(scopeId)) return scopeId;
	return `viper-motion-${++rendererSeq}`;
}

function applyLayerStyle(node: HTMLElement, style?: Record<string, string | number>): void {
	if (!style) return;
	const cssStyle = node.style as unknown as Record<string, string>;
	for (const [key, value] of Object.entries(style)) {
		if (key === "rotation" || key === "scaleX" || key === "scaleY" || key === "gradient") continue;
		if (PX_STYLE_KEYS.has(key)) {
			cssStyle[key] = typeof value === "number" ? `${value}px` : String(value);
		} else {
			cssStyle[key] = String(value);
		}
	}
	if (style.borderWidth !== undefined) {
		node.style.borderStyle = "solid";
	}
	if (style.gradient !== undefined) {
		node.style.background = String(style.gradient);
	}
	if (style.rotation !== undefined) {
		node.style.rotate = typeof style.rotation === "number" ? `${style.rotation}deg` : String(style.rotation);
	}
	if (style.scaleX !== undefined || style.scaleY !== undefined) {
		const sx = style.scaleX ?? 1;
		const sy = style.scaleY ?? 1;
		node.style.scale = `${sx} ${sy}`;
	}
	if (style.textAlign === "center") {
		node.style.justifyContent = "center";
	} else if (style.textAlign === "right") {
		node.style.justifyContent = "flex-end";
	} else if (style.textAlign === "left") {
		node.style.justifyContent = "flex-start";
	}
}

function applyMotionValues(node: HTMLElement, values: Record<string, number | string>): void {
	if (values.opacity !== undefined) node.style.opacity = String(values.opacity);
	if (values.color !== undefined) node.style.color = String(values.color);
	if (values.backgroundColor !== undefined) node.style.backgroundColor = String(values.backgroundColor);
	const transforms = [
		values.translateX !== undefined ? `translateX(${values.translateX}px)` : "",
		values.translateY !== undefined ? `translateY(${values.translateY}px)` : "",
		values.scale !== undefined ? `scale(${values.scale})` : "",
		values.rotate !== undefined ? `rotate(${values.rotate}deg)` : "",
	].filter(Boolean);
	if (transforms.length) {
		node.style.transform = transforms.join(" ");
	}
}

export function createMotionRenderer(composition: MotionComposition, options: MotionRendererOptions): MotionRenderer {
	const scopeId = resolveScopeId(options.scopeId);
	const reducedMotion = Boolean(options.reducedMotion);
	const currentVariables: Record<string, string> = { ...(options.variables ?? {}) };
	const phases = splitMotionTimeline(composition.timeline || []);

	const root = document.createElement("div");
	root.id = scopeId;
	root.className = "viper-motion-root";
	root.dataset.motionContext = options.context;
	root.style.cssText = "position:absolute;inset:0;overflow:hidden;pointer-events:none;contain:layout paint;";
	root.style.setProperty("--vm-progress", "0");

	let cubeScene: DeathCubeScene | null = null;
	if (composition.backgroundPreset === "bg_voxel_cubes") {
		cubeScene = createDeathCubeScene(composition.backgroundScene, reducedMotion);
		root.appendChild(cubeScene.element);
	} else if (composition.backgroundPreset === "bg_3d_vignette") {
		const bg = document.createElement("div");
		bg.className = "viper-death-bg";
		bg.style.cssText = "position:absolute;inset:0;pointer-events:none;background:radial-gradient(ellipse at center, rgba(10,14,22,.35) 0%, rgba(3,5,9,.92) 70%);";
		root.appendChild(bg);
	} else if (composition.backgroundPreset === "bg_proc_competitivo") {
		const bg = document.createElement("div");
		bg.className = "viper-death-bg";
		bg.style.cssText = "position:absolute;inset:0;pointer-events:none;background:linear-gradient(160deg, #071019 0%, #0b1622 55%, #050812 100%);";
		root.appendChild(bg);
	}

	let styleEl: HTMLStyleElement | null = null;
	if (composition.css) {
		const checked = validateMotionCss(composition.css, `#${scopeId}`);
		if (!checked.errors.length) {
			styleEl = document.createElement("style");
			styleEl.textContent = checked.css;
			root.appendChild(styleEl);
		} else {
			console.warn("[MotionCompositionRenderer] CSS inválido ignorado:", checked.errors);
		}
	}

	const layerNodes = new Map<string, HTMLElement>();
	const textBindings: TextBinding[] = [];
	const progressBars: ProgressBarBinding[] = [];
	const isNonDeath = options.context === "loading" || options.context === "transition";

	for (const layer of composition.layers || []) {
		if (isNonDeath && (DEATH_ONLY_LAYER_TYPES.has(layer.type) || layer.action !== undefined)) {
			continue;
		}
		if (layer.type === "image") {
			continue;
		}

		const wrapper = document.createElement("div");
		wrapper.style.position = "absolute";
		wrapper.style.left = `${layer.x ?? 50}%`;
		wrapper.style.top = `${layer.y ?? 50}%`;
		if (layer.width !== undefined) wrapper.style.width = `${layer.width}%`;
		if (layer.height !== undefined) wrapper.style.height = `${layer.height}%`;
		wrapper.style.transform = "translate(-50%, -50%)";
		wrapper.style.boxSizing = "border-box";

		const node = document.createElement("div");
		node.dataset.elementId = layer.id;
		node.dataset.layerType = layer.type;
		node.style.width = "100%";
		node.style.height = "100%";
		node.style.display = "flex";
		node.style.alignItems = "center";
		node.style.boxSizing = "border-box";

		applyLayerStyle(node, layer.style);

		if (TEXT_LAYER_TYPES.has(layer.type)) {
			const template = layer.content ?? "";
			node.textContent = formatMotionText(template, currentVariables);
			textBindings.push({ node, template });
		} else if (layer.type === "progress_bar") {
			node.style.overflow = "hidden";
			node.classList.add("vm-indeterminate");
			node.dataset.progressState = "indeterminate";
			const fill = document.createElement("div");
			fill.className = "vm-progress-fill";
			fill.style.height = "100%";
			fill.style.background = "currentColor";
			fill.style.width = "30%";
			node.appendChild(fill);
			progressBars.push({ node, fill, indeterminate: true, indeterminateAnim: null });
		} else if (!isNonDeath && typeof layer.content === "string") {
			node.textContent = formatMotionText(layer.content, currentVariables);
			textBindings.push({ node, template: layer.content });
		}

		wrapper.appendChild(node);
		root.appendChild(wrapper);
		layerNodes.set(layer.id, node);
	}

	const enterAnimations: CancelableAnimation[] = [];
	const ambientAnimations: CancelableAnimation[] = [];
	const exitAnimations: CancelableAnimation[] = [];

	let started = false;
	let exiting = false;
	let disposed = false;
	let exitPromise: Promise<void> | null = null;
	let exitTimer: ReturnType<typeof setTimeout> | null = null;
	let exitResolve: (() => void) | null = null;

	const refreshTextBindings = (): void => {
		for (const binding of textBindings) {
			binding.node.textContent = formatMotionText(binding.template, currentVariables);
		}
	};

	const startIndeterminateBar = (bar: ProgressBarBinding): void => {
		if (reducedMotion || disposed || exiting || !started || !bar.indeterminate || bar.indeterminateAnim) return;
		bar.indeterminateAnim = animate(bar.fill, {
			translateX: ["-100%", "330%"],
			duration: 1200,
			ease: "linear",
			loop: true,
		});
	};

	const cancelIndeterminateBars = (): void => {
		for (const bar of progressBars) {
			if (bar.indeterminateAnim) {
				bar.indeterminateAnim.cancel();
				bar.indeterminateAnim = null;
			}
		}
	};

	const cancelAmbient = (): void => {
		for (const anim of ambientAnimations) anim.cancel();
		ambientAnimations.length = 0;
		cancelIndeterminateBars();
	};

	const applyEnterFinalValues = (): void => {
		const finalValues = new Map<string, Record<string, number | string>>();
		for (const track of [...phases.enter].sort((a, b) => (a.at + a.duration) - (b.at + b.duration))) {
			const values = finalValues.get(track.target) || {};
			for (const [key, pair] of Object.entries(track.properties)) {
				values[key] = pair[1];
			}
			finalValues.set(track.target, values);
		}
		for (const [targetId, values] of finalValues) {
			const node = layerNodes.get(targetId);
			if (node) applyMotionValues(node, values);
		}
	};

	const start = (startOptions?: { covered?: boolean }): void => {
		if (started || disposed) return;
		started = true;

		if (reducedMotion) {
			applyEnterFinalValues();
			return;
		}

		if (startOptions?.covered) {
			applyEnterFinalValues();
		} else {
			const initialValues = getMotionInitialValues(phases.enter);
			for (const [targetId, values] of initialValues) {
				const node = layerNodes.get(targetId);
				if (node) applyMotionValues(node, values);
			}

			for (const track of phases.enter) {
				const node = layerNodes.get(track.target);
				if (!node) continue;
				const properties = Object.fromEntries(Object.entries(track.properties).map(([key, values]) => [key, values]));
				enterAnimations.push(
					animate(node, {
						...properties,
						duration: track.duration,
						delay: track.at,
						ease: track.ease || "linear",
					})
				);
			}
		}

		cubeScene?.play(composition.backgroundTimeline || []);

		for (const track of phases.ambient) {
			const node = layerNodes.get(track.target);
			if (!node) continue;
			const properties = Object.fromEntries(Object.entries(track.properties).map(([key, values]) => [key, values]));
			ambientAnimations.push(
				animate(node, {
					...properties,
					duration: track.duration,
					delay: track.at,
					ease: track.ease || "linear",
					loop: true,
					alternate: track.alternate ?? true,
				})
			);
		}

		for (const bar of progressBars) {
			startIndeterminateBar(bar);
		}
	};

	const setVariables = (variables: Record<string, string>): void => {
		if (disposed) return;
		Object.assign(currentVariables, variables);
		refreshTextBindings();
	};

	const setProgress = (progress: MotionProgress): void => {
		if (disposed) return;
		let pct: number | null = null;
		let ratio = 0;

		if (progress.percent !== null && Number.isFinite(progress.percent)) {
			pct = Math.max(0, Math.min(100, progress.percent));
			ratio = progress.value !== null && Number.isFinite(progress.value)
				? Math.max(0, Math.min(1, progress.value))
				: pct / 100;
		} else if (progress.value !== null && Number.isFinite(progress.value)) {
			ratio = Math.max(0, Math.min(1, progress.value));
			pct = ratio * 100;
		}

		root.style.setProperty("--vm-progress", String(ratio));

		if (pct !== null) {
			currentVariables.percent = String(Math.round(pct));
		} else {
			delete currentVariables.percent;
		}
		if (progress.stage) {
			currentVariables.stage = progress.stage;
		} else {
			delete currentVariables.stage;
		}
		if (progress.label) {
			currentVariables.progress_label = progress.label;
		} else {
			delete currentVariables.progress_label;
		}

		refreshTextBindings();

		for (const bar of progressBars) {
			if (pct !== null) {
				bar.indeterminate = false;
				if (bar.indeterminateAnim) {
					bar.indeterminateAnim.cancel();
					bar.indeterminateAnim = null;
				}
				bar.node.classList.remove("vm-indeterminate");
				bar.node.dataset.progressState = "determinate";
				bar.fill.style.transform = "";
				bar.fill.style.width = `${pct}%`;
			} else {
				bar.indeterminate = true;
				bar.node.classList.add("vm-indeterminate");
				bar.node.dataset.progressState = "indeterminate";
				bar.fill.style.width = "30%";
				startIndeterminateBar(bar);
			}
		}
	};

	const playExit = (): Promise<void> => {
		if (exitPromise) return exitPromise;
		exiting = true;
		cancelAmbient();

		const exitDuration = Math.min(MOTION_LIMITS.exitMs, getMotionPhaseDuration(phases.exit));
		if (disposed || reducedMotion || phases.exit.length === 0 || exitDuration <= 0) {
			exitPromise = Promise.resolve();
			return exitPromise;
		}

		for (const track of phases.exit) {
			const node = layerNodes.get(track.target);
			if (!node) continue;
			const properties = Object.fromEntries(Object.entries(track.properties).map(([key, values]) => [key, values]));
			exitAnimations.push(
				animate(node, {
					...properties,
					duration: track.duration,
					delay: track.at,
					ease: track.ease || "linear",
				})
			);
		}

		exitPromise = new Promise<void>((resolve) => {
			exitResolve = resolve;
			exitTimer = setTimeout(() => {
				exitTimer = null;
				exitResolve = null;
				resolve();
			}, exitDuration);
		});
		return exitPromise;
	};

	const dispose = (): void => {
		if (disposed) return;
		disposed = true;
		for (const anim of enterAnimations) anim.cancel();
		enterAnimations.length = 0;
		cancelAmbient();
		for (const anim of exitAnimations) anim.cancel();
		exitAnimations.length = 0;
		if (exitTimer !== null) {
			clearTimeout(exitTimer);
			exitTimer = null;
		}
		if (exitResolve) {
			exitResolve();
			exitResolve = null;
		}
		cubeScene?.dispose();
		cubeScene = null;
		styleEl?.remove();
		styleEl = null;
		root.remove();
	};

	return {
		element: root,
		start,
		setVariables,
		setProgress,
		playExit,
		dispose,
	};
}
