import { applyDeathOverlay } from "../deathScreen/DeathAmbientFx";
import type { Timeline } from "animejs/timeline";
import { createDeathCubeScene, type DeathCubeScene } from "./DeathCubeBackground";
import { createSpatialCompositionScene, type SpatialCompositionScene } from "./SpatialCompositionScene";
import { getAssetFileBlob } from "../../platform/api";
import { MotionAudioCues } from "./MotionAudioCues";
import { motionLayerBox } from "./MotionLayout";
import { MotionParticleField } from "./MotionParticles";
import { MotionLayerLifecycle } from "./MotionLayerLifecycle";
import { applyMotionAlphaMattes, applyMotionIdentity, applyMotionLayerClip, motionMatteSourceIds } from "./MotionLayerDecor";
export { motionLayerBox } from "./MotionLayout";
import { buildProgressBar, type HudLiveWidget } from "../deathScreen/DeathHudRuntime";
import { applyMotionFinalStates, applyMotionInitialStates, createMotionPreviewTimeline, getMotionPhaseSpan, playMotionTracks, type MotionAnimation, type MotionPreviewController, type MotionTimelineExtension } from "./MotionTimeline";
import {
	MotionDataBindingEvaluator,
	MotionStateMachineRunner,
	applyStateStylesToNodes,
	type AuthorizedDataSnapshot,
	type InteractiveEventPayload,
	type StateTransitionRecord,
} from "./InteractiveMotionRuntime";
import {
	DEATH_ONLY_LAYER_TYPES,
	MOTION_PARTICLE_LAYER_TYPES,
	MOTION_FONTS,
	buildMotionVector,
	compileLayerMaskCss,
	formatMotionText,
	reducedMotionCss,
	isMotionStyleKey,
	motionGroups,
	splitMotionLayers,
	splitMotionTimeline,
	getMotionPhaseDuration,
	resolveMotionColorRef,
	trackLayerIds,
	validateMotionCss,
	validateMotionJson,
	type MotionComposition,
	type MotionLayer,
	type MotionRuntimeContext,
	type MotionSegmentIndex,
	type MotionTrack,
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
	/**
	 * live (default): the game plays phases as they happen. preview: one seekable timeline with the three
	 * phases (renderer.preview). poster: the composed frame after the entrance, nothing moves (thumbnails).
	 */
	mode?: "live" | "preview" | "poster";
	/**
	 * Plays the composition's sound cues (off by default: thumbnails and posters stay silent). Sounds load
	 * through the same authorized asset path as image layers and stop on exit/dispose.
	 */
	playAudio?: boolean;
	/** Optional trusted renderer hook; joins the same Anime.js timeline used by 2D/SVG preview. */
	previewTimelineExtension?: (timeline: Timeline, composition: MotionComposition, phases: MotionPreviewController["phases"]) => MotionTimelineExtension | void;
}

export interface MotionRenderer {
	readonly element: HTMLElement;
	start(options?: { covered?: boolean }): void;
	setVariables(variables: Record<string, string>): void;
	setProgress(progress: MotionProgress): void;
	/** Updates reactive data bindings incrementally without rebuilding the composition. */
	setAuthorizedData?(snapshot: AuthorizedDataSnapshot): void;
	/** Dispatches an authorized read-only presentation event to the composition state machine. */
	dispatchEvent?(event: InteractiveEventPayload): StateTransitionRecord | null;
	/** Cancela lo ambiental, reproduce las pistas exit y resuelve cuando terminan. Idempotente. */
	playExit(): Promise<void>;
	dispose(): void;
	/** Set after start() in preview mode (null with reduced motion: the composed frame is shown). */
	readonly preview: MotionPreviewController | null;
}

type CancelableAnimation = MotionAnimation;

interface TextBinding {
	layerId: string;
	node: HTMLElement;
	template: string;
	lastText: string;
}

/** Same progress bar as the built-in loading screen (DeathHudRuntime.buildProgressBar). */
interface ProgressBarBinding {
	node: HTMLElement;
	widget: HudLiveWidget;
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
		// Only contract style keys reach the DOM (never cssText or other element.style members).
		if (!isMotionStyleKey(key)) continue;
		if (key === "rotation" || key === "scaleX" || key === "scaleY" || key === "gradient") continue;
		if (key === "fontFamily" && typeof value === "string" && Object.prototype.hasOwnProperty.call(MOTION_FONTS, value)) { node.style.fontFamily = MOTION_FONTS[value]!; continue; }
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

export function createMotionRenderer(input: MotionComposition, options: MotionRendererOptions): MotionRenderer {
	// The renderer never trusts its caller: it plays the validated copy, and an invalid composition falls back
	// to the basic screen (the caller catches this error).
	const checked = validateMotionJson(input, { context: options.context });
	if (!checked.composition) throw new Error(`Viper Motion: composición no válida para ${options.context}: ${checked.errors.slice(0, 3).join(" · ")}`);
	const composition = checked.composition;
	const scopeId = resolveScopeId(options.scopeId);
	const mode = options.mode ?? "live";

	const reducedMotion = Boolean(options.reducedMotion) || mode === "poster";
	const currentVariables: Record<string, string> = { ...(options.variables ?? {}) };
	const phases = splitMotionTimeline(composition.timeline || []);
	const groups = motionGroups(composition);
	const splitLayerIds = new Set((composition.layers || []).filter((l) => Boolean(l.split)).map((l) => l.id));

	const root = document.createElement("div");
	root.id = scopeId;
	root.className = "viper-motion-root";
	root.dataset.motionContext = options.context;
	// container-type:size lets compositions size text with cqw/cqh: the same CSS fits the full screen in the game
	// and the small preview stage in the editor (vw would always measure the browser window).
	// Base text color owned by the composition, not by whichever host mounts it: the Studio shows text white, and
	// the death screen host set no color (dark text on a dark screen, NEON-03).
	root.style.cssText = "position:absolute;inset:0;overflow:hidden;pointer-events:none;contain:layout paint;container-type:size;color:#ffffff;";
	root.style.setProperty("--vm-progress", "0");
	// Simple-level parameters, published as CSS custom properties for the composition CSS and styles.
	for (const [id, param] of Object.entries(composition.params ?? {})) {
		const value = param.type === "font" ? MOTION_FONTS[String(param.value)] : param.type === "number" ? String(param.value) : String(param.value);
		if (value !== undefined) root.style.setProperty(`--vm-${id}`, value);
	}
	// Shared Creative Identity tokens (--vm-id-*), scoped strictly to this composition root.
	applyMotionIdentity(root, composition.identity);

	let cubeScene: DeathCubeScene | null = null;
	let backgroundEl: HTMLElement | null = null;
	if (composition.backgroundPreset === "bg_voxel_cubes") {
		cubeScene = createDeathCubeScene(composition.backgroundScene, reducedMotion);
		backgroundEl = cubeScene.element;
		root.appendChild(cubeScene.element);
	} else if (composition.backgroundPreset === "bg_3d_vignette") {
		const bg = document.createElement("div");
		bg.className = "viper-death-bg";
		bg.style.cssText = "position:absolute;inset:0;pointer-events:none;background:radial-gradient(ellipse at center, rgba(10,14,22,.35) 0%, rgba(3,5,9,.92) 70%);";
		backgroundEl = bg;
		root.appendChild(bg);
	} else if (composition.backgroundPreset === "bg_proc_competitivo") {
		const bg = document.createElement("div");
		bg.className = "viper-death-bg";
		bg.style.cssText = "position:absolute;inset:0;pointer-events:none;background:linear-gradient(160deg, #071019 0%, #0b1622 55%, #050812 100%);";
		backgroundEl = bg;
		root.appendChild(bg);
	}
	const spatialHost = composition.layers.some((layer) => layer.spatial) && !options.previewTimelineExtension ? document.createElement("div") : null;
	if (spatialHost) {
		spatialHost.className = "viper-motion-spatial-scene";
		spatialHost.style.cssText = "position:absolute;inset:0;z-index:0;pointer-events:none;overflow:hidden";
		root.appendChild(spatialHost);
	}
	let spatialScene: SpatialCompositionScene | null = null;
	const mountSpatialScene = (): SpatialCompositionScene | null => {
		if (!spatialHost) return null;
		try { return createSpatialCompositionScene(spatialHost, composition); }
		catch (error) { console.warn("[Viper Motion] Escena espacial no disponible:", error); return null; }
	};

	let styleEl: HTMLStyleElement | null = null;
	if (composition.css) {
		const checked = validateMotionCss(composition.css, `#${scopeId}`);
		if (!checked.errors.length) {
			styleEl = document.createElement("style");
			styleEl.textContent = reducedMotion ? `${checked.css}
${reducedMotionCss(`#${scopeId}`)}` : checked.css;
			root.appendChild(styleEl);
		} else {
			console.warn("[MotionCompositionRenderer] CSS inválido ignorado:", checked.errors);
		}
	}

	// Creative particles: off with reduced motion on live screens; posters show one composed frame.
	const particles = new MotionParticleField({ enter: { start: 0 }, ambient: { start: 0 } });
	const showParticles = mode === "poster" || !reducedMotion;
	let disconnectPreviewParticles: (() => void) | null = null;
	const layerNodes = new Map<string, HTMLElement>();
	const mediaAbort = new AbortController();
	const mediaUrls = new Set<string>();
	const loadAudioSource = async (assetId: string): Promise<string> => {
		const blob = await getAssetFileBlob(assetId, mediaAbort.signal);
		if (mediaAbort.signal.aborted) throw new Error("aborted");
		if (!/^audio\//.test(blob.type)) throw new Error("El recurso no es un sonido compatible.");
		const url = URL.createObjectURL(blob); mediaUrls.add(url);
		return url;
	};
	const audioCues = new MotionAudioCues(composition.audio ?? [], loadAudioSource, !options.playAudio || mode === "poster");
	const textBindings: TextBinding[] = [];
	const progressBars: ProgressBarBinding[] = [];
	const isNonDeath = options.context !== "death";

	const matteSourceIds = motionMatteSourceIds(composition);
	const layersById = new Map((composition.layers || []).map((l) => [l.id, l]));

	const renderPrecompInto = (host: HTMLElement, precompId: string, overrides: Record<string, string | number> | undefined, depth: number) => {
		const precomp = composition.precomps?.[precompId];
		if (!precomp || depth > 3) return;
		host.style.position = "relative";
		host.style.overflow = "hidden";
		for (const [pid, param] of Object.entries(precomp.params ?? {})) {
			const rawVal = overrides && Object.prototype.hasOwnProperty.call(overrides, pid) ? overrides[pid] : param.value;
			const cssVal = param.type === "font" ? (MOTION_FONTS[String(rawVal)] ?? String(rawVal)) : String(rawVal);
			host.style.setProperty(`--vm-${pid}`, cssVal);
		}
		for (const child of precomp.layers || []) {
			const cWrap = document.createElement("div");
			cWrap.style.position = "absolute";
			cWrap.style.left = `${child.x ?? 50}%`;
			cWrap.style.top = `${child.y ?? 50}%`;
			if (child.width !== undefined) cWrap.style.width = `${child.width}%`;
			if (child.height !== undefined) cWrap.style.height = `${child.height}%`;
			cWrap.style.transform = "translate(-50%, -50%)";
			cWrap.style.boxSizing = "border-box";
			const cNode = document.createElement("div");
			cNode.dataset.elementId = child.id;
			cNode.dataset.layerType = child.type;
			cNode.style.cssText = "width:100%;height:100%;display:flex;align-items:center;box-sizing:border-box;";
			applyLayerStyle(cNode, child.style);
			if (child.mask && !child.style?.clipPath) cNode.style.clipPath = compileLayerMaskCss(child.mask);
			if (child.hidden) { cWrap.style.visibility = "hidden"; cWrap.style.pointerEvents = "none"; }
			if (child.type === "vector") cNode.appendChild(buildMotionVector(child).svg);
			else if (TEXT_LAYER_TYPES.has(child.type)) cNode.textContent = formatMotionText(child.content ?? "", currentVariables);
			else if (child.type === "precomp" && child.precompId) renderPrecompInto(cNode, child.precompId, child.paramOverrides, depth + 1);
			cWrap.appendChild(cNode);
			host.appendChild(cWrap);
		}
	};

	for (const layer of composition.layers || []) {
		if (isNonDeath && (DEATH_ONLY_LAYER_TYPES.has(layer.type) || layer.action !== undefined)) {
			continue;
		}

		const wrapper = document.createElement("div");
		wrapper.style.position = "absolute";
		const box = motionLayerBox(layer);
		wrapper.style.left = box.left;
		wrapper.style.top = box.top;
		if (box.width) wrapper.style.width = box.width;
		if (box.height) wrapper.style.height = box.height;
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
		if (layer.particles && showParticles && MOTION_PARTICLE_LAYER_TYPES.has(layer.type)) particles.attach(node, { ...layer.particles, colors: layer.particles.colors.map((c) => resolveMotionColorRef(c, composition) ?? c) });
		applyMotionLayerClip(node, layer, layersById);
		if (layer.hidden || matteSourceIds.has(layer.id)) {
			wrapper.style.visibility = "hidden";
			wrapper.style.pointerEvents = "none";
		}

		if (layer.type === "precomp" && layer.precompId) {
			renderPrecompInto(node, layer.precompId, layer.paramOverrides, 1);
		} else if (layer.type === "vector") {
			node.appendChild(buildMotionVector(layer).svg);
		} else if (layer.type === "image") {
			const fallback = layer.alt ?? layer.content ?? "";
			node.textContent = fallback;
			if (layer.assetId) {
				void getAssetFileBlob(layer.assetId, mediaAbort.signal).then(blob => {
					if (mediaAbort.signal.aborted) return;
					if (!/^image\/(png|jpeg|webp|gif|avif)$/.test(blob.type)) throw new Error("El recurso no es una imagen compatible.");
					const url = URL.createObjectURL(blob); mediaUrls.add(url);
					const img = document.createElement("img"); img.alt = fallback;
					img.style.cssText = `width:100%;height:100%;object-fit:${layer.fit ?? "contain"};`;
					img.onload = () => { if (!mediaAbort.signal.aborted) node.replaceChildren(img); };
					img.onerror = () => { URL.revokeObjectURL(url); mediaUrls.delete(url); };
					img.src = url;
				}).catch(err => { if (!mediaAbort.signal.aborted) console.warn(`[Motion] Imagen ${layer.id}:`, err.message); });
			}
		} else if (TEXT_LAYER_TYPES.has(layer.type)) {
			const template = layer.content ?? "";
			const text = formatMotionText(template, currentVariables);
			node.textContent = text;
			// Explicit line breaks are the creator's intent; automatic wrapping stays as before.
			if (template.includes("\n") && !layer.style?.whiteSpace) node.style.whiteSpace = "pre-line";
			textBindings.push({ layerId: layer.id, node, template, lastText: text });
		} else if (layer.type === "effect_overlay") {
			// The same light overlays the death screen uses (vignette, scanlines, streaks, grid, flash, heartbeat):
			// one CSS implementation for every screen, still with reduced motion.
			applyDeathOverlay(node, layer.content, typeof layer.style?.color === "string" ? layer.style.color : "var(--vm-id-primary, #00e5ff)", { reducedMotion });
		} else if (layer.type === "progress_bar") {
			// The indeterminate sweep is the built-in loading screen CSS (ScreenExperiencePlayer styles).
			node.classList.add("viper-screen-progress-bar");
			node.dataset.indeterminate = "true";
			node.dataset.progressState = "indeterminate";
			progressBars.push({ node, widget: buildProgressBar(node, "currentColor") });
		} else if (!isNonDeath && typeof layer.content === "string") {
			const text = formatMotionText(layer.content, currentVariables);
			node.textContent = text;
			textBindings.push({ layerId: layer.id, node, template: layer.content, lastText: text });
		}

		wrapper.appendChild(node);
		root.appendChild(wrapper);
		layerNodes.set(layer.id, node);
	}
	// 2D → 3D → 2D: the one 3D canvas moves just above the chosen layer; later layers still paint over it.
	const spatialAbove = composition.spatialScene?.above ? layerNodes.get(composition.spatialScene.above)?.parentElement : undefined;
	if (spatialHost && spatialAbove?.parentElement === root) spatialAbove.after(spatialHost);

	const enterAnimations: CancelableAnimation[] = [];
	const ambientAnimations: CancelableAnimation[] = [];
	const exitAnimations: CancelableAnimation[] = [];

	let started = false;
	let segmentIndex: MotionSegmentIndex | null = null;
	let preview: MotionPreviewController | null = null;
	let disconnectPreviewAudio: (() => void) | null = null;
	let disconnectPreviewLife: (() => void) | null = null;
	let exiting = false;
	let disposed = false;
	let exitPromise: Promise<void> | null = null;
	let exitTimer: ReturnType<typeof setTimeout> | null = null;
	let exitResolve: (() => void) | null = null;

	const resolveNode = (targetId: string): HTMLElement | undefined => layerNodes.get(targetId);
	const lifecycle = new MotionLayerLifecycle(composition, resolveNode);
	const enterEnd = (): number => getMotionPhaseDuration(phases.enter, composition.labels) / (composition.speed ?? 1);

	const cancelDetachedAnimations = (list: CancelableAnimation[]): void => {
		for (let i = list.length - 1; i >= 0; i--) {
			const anim = list[i]!;
			if (anim.targetNode && !root.contains(anim.targetNode)) {
				anim.cancel();
				list.splice(i, 1);
			}
		}
	};

	const segmentTracksForLayers = (phaseTracks: MotionTrack[], layerIds: ReadonlySet<string>): MotionTrack[] => {
		const out: MotionTrack[] = [];
		for (const track of phaseTracks) {
			if (!track.segments) continue;
			const ids = trackLayerIds(track, groups);
			const matched = ids.filter((id) => layerIds.has(id));
			if (!matched.length) continue;
			if (matched.length === ids.length) {
				out.push(track);
			} else {
				const copy: MotionTrack = { ...track, targets: matched };
				delete copy.target;
				delete copy.group;
				out.push(copy);
			}
		}
		return out;
	};

	const buildPreviewTimeline = (seekTime: number, shouldPlay: boolean): void => {
		disconnectPreviewAudio?.();
		disconnectPreviewAudio = null;
		audioCues.stopAll();
		preview?.dispose();
		spatialScene?.dispose();
		spatialScene = mountSpatialScene();
		const scene = cubeScene;
		preview = createMotionPreviewTimeline(resolveNode, composition, {
			cssRoot: root,
			background: scene ? { seek: (time, paused) => scene.seek(time, paused) } : undefined,
			segments: segmentIndex ?? undefined,
			minEnterMs: lifecycle.lastInstant,
			extendTimeline: options.previewTimelineExtension ?? (spatialScene ? (timeline, _composition, ranges) => { spatialScene?.installTimeline(timeline, ranges); return spatialScene ?? undefined; } : undefined),
		});
		scene?.play(composition.backgroundTimeline || [], false, {
			labels: composition.labels,
			ambientStart: preview.phases.ambient.start,
		});
		preview.seek(Math.min(seekTime, preview.duration));
		disconnectPreviewAudio = audioCues.connectPreview(preview);
		disconnectPreviewLife?.();
		disconnectPreviewLife = lifecycle.connectPreview(preview);
		lifecycle.apply(preview.time);
		disconnectPreviewParticles?.();
		disconnectPreviewParticles = null;
		if (particles.size) {
			particles.setPhases(preview.phases);
			const current = preview;
			disconnectPreviewParticles = current.onUpdate((time) => particles.draw(time));
			particles.draw(current.time);
		}
		if (shouldPlay) preview.play();
	};

	const refreshTextBindings = (): void => {
		const resplitLayers = new Set<string>();
		for (const binding of textBindings) {
			const nextText = formatMotionText(binding.template, currentVariables);
			if (nextText === binding.lastText) continue;
			binding.lastText = nextText;
			if (segmentIndex && splitLayerIds.has(binding.layerId)) {
				if (segmentIndex.updateInPlace(binding.layerId, nextText)) continue;
				segmentIndex.revertLayer(binding.layerId);
				binding.node.textContent = nextText;
				segmentIndex.resplit(binding.layerId);
				resplitLayers.add(binding.layerId);
			} else {
				binding.node.textContent = nextText;
			}
		}
		if (!resplitLayers.size || !started || disposed || reducedMotion) return;

		if (mode === "preview") {
			const currentTime = preview?.time ?? 0;
			const wasPlaying = preview?.playing ?? false;
			buildPreviewTimeline(currentTime, wasPlaying);
			return;
		}

		cancelDetachedAnimations(enterAnimations);
		cancelDetachedAnimations(ambientAnimations);
		cancelDetachedAnimations(exitAnimations);

		if (exiting) {
			const exitSegTracks = segmentTracksForLayers(phases.exit, resplitLayers);
			if (exitSegTracks.length) {
				exitAnimations.push(...playMotionTracks(resolveNode, exitSegTracks, { composition, segments: segmentIndex ?? undefined }));
			}
			return;
		}

		const enterSegTracks = segmentTracksForLayers(phases.enter, resplitLayers);
		if (enterSegTracks.length) {
			applyMotionFinalStates(resolveNode, enterSegTracks, { composition, segments: segmentIndex ?? undefined });
		}
		const ambientSegTracks = segmentTracksForLayers(phases.ambient, resplitLayers);
		if (ambientSegTracks.length) {
			ambientAnimations.push(...playMotionTracks(resolveNode, ambientSegTracks, { loop: true, composition, segments: segmentIndex ?? undefined }));
		}
	};

	const cancelAmbient = (): void => {
		for (const anim of ambientAnimations) anim.cancel();
		ambientAnimations.length = 0;
	};

	/** Once the root is in the page and fonts are ready, alpha mattes replace the geometric fallback. */
	// Each layer node sits in an untransformed wrapper: that wrapper is its box.
	const applyAlphaMattes = (): void => applyMotionAlphaMattes(composition, (id) => layerNodes.get(id), (node) => node.parentElement, () => disposed);

	const start = (startOptions?: { covered?: boolean }): void => {
		if (started || disposed) return;
		started = true;
		applyAlphaMattes();

		if (reducedMotion) {
			if (mode === "poster" && particles.size) {
				// The composed frame: particles a moment after the entrance began.
				const frame = () => { if (!disposed) particles.draw(700); };
				frame();
				if (typeof requestAnimationFrame !== "undefined") requestAnimationFrame(frame);
			}
			spatialScene = mountSpatialScene();
			applyMotionFinalStates(resolveNode, phases.enter, { composition });
			lifecycle.applyFinal(enterEnd());
			cubeScene?.play(composition.backgroundTimeline || [], false, { labels: composition.labels });
			audioCues.playPhase("enter");
			audioCues.playPhase("ambient");
			return;
		}

		segmentIndex = splitMotionLayers(resolveNode, composition);

		if (mode === "preview") {
			buildPreviewTimeline(0, false);
			return;
		}
		spatialScene = mountSpatialScene();

		let enterSpan = 0;
		if (startOptions?.covered) {
			applyMotionFinalStates(resolveNode, phases.enter, { composition, segments: segmentIndex });
			lifecycle.applyFinal(enterEnd());
		} else {
			lifecycle.playLive();
			applyMotionInitialStates(resolveNode, phases.enter, { composition, segments: segmentIndex });
			enterSpan = getMotionPhaseSpan(resolveNode, phases.enter, { composition, segments: segmentIndex });
			enterAnimations.push(...playMotionTracks(resolveNode, phases.enter, { composition, segments: segmentIndex }));
		}
		audioCues.playPhase("enter");

		cubeScene?.play(composition.backgroundTimeline || [], true, { labels: composition.labels, ambientStart: enterSpan });
		spatialScene?.playLive(enterSpan);
		particles.setPhases({ enter: { start: 0 }, ambient: { start: enterSpan } });
		particles.playLive();
		audioCues.playPhase("ambient", enterSpan);
		ambientAnimations.push(...playMotionTracks(resolveNode, phases.ambient, { loop: true, offset: enterSpan, composition, segments: segmentIndex }));
	};

	const setVariables = (variables: Record<string, string>): void => {
		if (disposed) return;
		Object.assign(currentVariables, variables);
		refreshTextBindings();
	};

	const bindingEvaluator = composition.bindings?.length ? new MotionDataBindingEvaluator(composition.bindings) : null;
	const stateRunner = composition.stateMachine ? new MotionStateMachineRunner(composition.stateMachine) : null;
	let lastAuthorizedData: AuthorizedDataSnapshot = currentVariables.map_name ? { map_name: currentVariables.map_name } : {};

	const setAuthorizedData = (snapshot: AuthorizedDataSnapshot): void => {
		if (disposed) return;
		lastAuthorizedData = { ...lastAuthorizedData, ...snapshot };
		bindingEvaluator?.applyToNodes(lastAuthorizedData, layerNodes);
	};

	const dispatchEvent = (event: InteractiveEventPayload): StateTransitionRecord | null => {
		if (disposed || !stateRunner || !composition.stateMachine) return null;
		if (event.data) {
			lastAuthorizedData = { ...lastAuthorizedData, ...event.data };
			bindingEvaluator?.applyToNodes(lastAuthorizedData, layerNodes);
		}
		const transition = stateRunner.dispatch(event, lastAuthorizedData);
		if (transition) {
			applyStateStylesToNodes(composition.stateMachine, transition.to, layerNodes);
		}
		return transition;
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

		// Real loading data for Interactive Motion: bindings follow progress, and a new loading stage is a phase change.
		if (bindingEvaluator || stateRunner) {
			const data: AuthorizedDataSnapshot = { ...(pct !== null ? { progress: Math.round(ratio * 1000) / 1000 } : {}), ...(progress.stage ? { phase: progress.stage } : {}) };
			const stageChanged = Boolean(progress.stage) && progress.stage !== lastAuthorizedData.phase;
			setAuthorizedData(data);
			if (stageChanged) dispatchEvent({ type: "phase_change", data });
		}

		for (const bar of progressBars) {
			if (pct !== null) {
				delete bar.node.dataset.indeterminate;
				bar.node.dataset.progressState = "determinate";
				bar.widget.update(pct / 100, 0);
			} else {
				bar.node.dataset.indeterminate = "true";
				bar.node.dataset.progressState = "indeterminate";
			}
		}
	};

	const playExit = (): Promise<void> => {
		if (exitPromise) return exitPromise;
		exiting = true;
		cancelAmbient();
		audioCues.stopAll();
		for (const anim of enterAnimations.splice(0)) anim.cancel();

		if (disposed || reducedMotion || phases.exit.length === 0) {
			audioCues.stopAll();
			exitPromise = Promise.resolve();
			return exitPromise;
		}
		// The artistic length is free (within durationMs). Screens never wait for it: the engine has
		// already moved on when an exit plays (see ScreenExperiencePlayer.detachForMotionExit).
		const exitDuration = getMotionPhaseSpan(resolveNode, phases.exit, { composition, segments: segmentIndex ?? undefined });
		if (exitDuration <= 0) {
			audioCues.stopAll();
			exitPromise = Promise.resolve();
			return exitPromise;
		}
		audioCues.playPhase("exit");
		particles.stopEmittingNow();

		exitAnimations.push(...playMotionTracks(resolveNode, phases.exit, { composition, segments: segmentIndex ?? undefined }));
		spatialScene?.playExit();
		// The background preset is not a layer, so it fades with the exit to reveal what is underneath.
		if (backgroundEl) {
			backgroundEl.style.transition = `opacity ${exitDuration}ms ease-in-out`;
			backgroundEl.style.opacity = "0";
		}

		exitPromise = new Promise<void>((resolve) => {
			exitResolve = resolve;
			exitTimer = setTimeout(() => {
				exitTimer = null;
				exitResolve = null;
				audioCues.stopAll();
				resolve();
			}, exitDuration);
		});
		return exitPromise;
	};

	const dispose = (): void => {
		if (disposed) return;
		disposed = true;
		mediaAbort.abort();
		lifecycle.stop();
		disconnectPreviewLife?.();
		disconnectPreviewLife = null;
		disconnectPreviewAudio?.();
		disconnectPreviewAudio = null;
		audioCues.dispose();
		disconnectPreviewParticles?.();
		disconnectPreviewParticles = null;
		particles.dispose();
		for (const url of mediaUrls) URL.revokeObjectURL(url);
		mediaUrls.clear();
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
		preview?.dispose();
		preview = null;
		spatialScene?.dispose();
		spatialScene = null;
		segmentIndex?.revert();
		segmentIndex = null;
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
		setAuthorizedData,
		dispatchEvent,
		playExit,
		dispose,
		get preview() { return preview; },
	};
}
