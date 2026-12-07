/**
 * Main ShaderBrew application.
 * Coordinates rendering, GUI, presets, and export.
 */
import * as THREE from "three";
import WebGL from "three/addons/capabilities/WebGL.js";
import Stats from "three/addons/libs/stats.module.js";
import { OrbitControls } from "three/addons/controls/OrbitControls.js";
import { FxgenShader } from "./pixy-api.js";
import { getDefaultEffectController, getDefaultEffectParameters } from "./defaults.js";
import { RenderPipeline } from "./render-pipeline.js";
import { SpriteSheet } from "./sprite-sheet.js";
import { AlphaExport } from "./alpha-export.js";
import { NoiseSphere } from "./noise-sphere.js";
import { GuiSetup } from "./ui/gui-setup.js";
import { PresetLoader } from "./preset-loader.js";
import { LayerManager } from "./layer-manager.js";
import { Compositor } from "./compositor.js";
import { LayerPanel } from "./ui/layer-panel.js";
import { GradientEditor } from "./gradient-editor.js";
import { GradientPass } from "./gradient-pass.js";
import { TilePreviewPass } from "./tile-preview-pass.js";
import { Toolbar } from "./ui/toolbar.js";
import { PBRGenerator } from "./pbr-generator.js";
import { PBRPanel } from "./ui/pbr-panel.js";
import { Preview3D } from "./preview-3d.js";
import { History } from "./history.js";
import { ExportManager } from "./export.js";
import { ExportPanel } from "./ui/export-panel.js";
import { ActionDock } from "./ui/action-dock.js";
import { LayoutPanel } from "./ui/layout-panel.js";
import { QuickStart } from "./ui/quickstart.js";
import { CustomShaderPanel } from "./ui/custom-shader-panel.js";
import { isCustomEffect, getCustomShaderKey } from "./custom-shader-registry.js";
import { SHADERS } from "../shader-defs.js";

if (!WebGL.isWebGL2Available()) {
	document.body.appendChild(WebGL.getWebGLErrorMessage());
}

class App {
	constructor() {
		this.mouse = new THREE.Vector2(0.5, 0.5);
		this.clock = new THREE.Clock();
		this.preventSave = false;
		this.colorTarget = null;
		this.finalTarget = null;
		this.liveRender = true;
		this.needsRender = true;
		this.historySuspended = false;
		this.layout = {
			showLayers: true,
			showParams: true,
			showToolbar: true,
			showStats: false,
			autoLayout: true,
			panelDock: "center"
		};
	}

	init() {
		this._initGraphics();
		this._initEffectController();
		this._initPipeline();
		this._initLayers();
		this._initGradient();
		this._initTilePreview();
		this._initPBR();
		this._initPreview3D();
		this._initNoiseSphere();
		this._initSpriteSheet();
		this._initAlphaExport();
		this._initGui();
		this._initLayerPanel();
		this._initToolbar();
		this._initHistory();
		this._initExport();
		this._initPresets();
		this._initCustomShaders();
		this._initLayoutPanel();
		this._initActionDock();
		this._initQuickStart();
		this._initShortcuts();
		this.updateLayout();
		setTimeout(() => this.updateLayout(), 0);
		console.log("[fxgen] initialized");
	}

	_initGraphics() {
		this.renderer = new THREE.WebGLRenderer({ preserveDrawingBuffer: true });
		this.renderer.setSize(512, 512);
		if (this.renderer.capabilities.isWebGL2) console.log("[fxgen] WebGL2");

		this.canvas = this.renderer.domElement;
		this.canvas.addEventListener("mousemove", e => {
			this.mouse.x = e.offsetX / this.canvas.width;
			this.mouse.y = e.offsetY / this.canvas.height;
		});
		document.body.appendChild(this.canvas);

		this.stats = new Stats();
		this.stats.dom.id = "stats";
		document.body.appendChild(this.stats.dom);

		this.camera = new THREE.PerspectiveCamera(45, 1, 1, 1000);
		this.camera.position.set(0, 0, 3.8);

		this.controls = new OrbitControls(this.camera, this.canvas);
		this.controls.target.set(0, 0, 0);
		this.controls.addEventListener("change", () => this.requestRender());

		this.grungeTexture = new THREE.TextureLoader().load("/shaderbrew/images/grunge.png");
		this.grungeTexture.wrapS = this.grungeTexture.wrapT = THREE.RepeatWrapping;
		this.grungeTexture.minFilter = THREE.LinearFilter;
		this.grungeTexture.magFilter = THREE.LinearFilter;
		this.grungeTexture.anisotropy = 16;
	}

	_initEffectController() {
		this.effectController = Object.assign(
			getDefaultEffectController(),
			getDefaultEffectParameters()
		);
	}

	_initPipeline() {
		this.pipeline = new RenderPipeline(this.renderer, this.canvas.width, this.canvas.height);
		const basePass = this.pipeline.buildPasses(this.effectController.type);
		this.baseDefaultUniforms = basePass.defaultUniforms;
		this.colorTarget = this._createColorTarget(this.canvas.width, this.canvas.height);
	}

	_initLayers() {
		this.layerManager = new LayerManager(this.renderer);
		const firstLayer = this.layerManager.addLayer(this.canvas.width, this.canvas.height, this.effectController.type);
		firstLayer.effectController = this.effectController;
		firstLayer.pipeline = this.pipeline;
		this.compositor = new Compositor(this.renderer, this.canvas.width, this.canvas.height);
	}

	_initGradient() {
		this.gradientEditor = new GradientEditor();
		this.gradientEditor.buildUI();
		this.gradientEditor.onChange = () => this.requestRender();
		this.gradientPass = new GradientPass(this.renderer, this.canvas.width, this.canvas.height);
	}

	_initTilePreview() {
		this.tilePreviewPass = new TilePreviewPass(this.renderer, this.canvas.width, this.canvas.height);
	}

	_initPBR() {
		this.pbrGenerator = new PBRGenerator(this.renderer, this.canvas.width, this.canvas.height);
		this.pbrPanel = new PBRPanel(this.pbrGenerator, () => this.requestRender());
		this.pbrPanel.build();
	}

	_initPreview3D() {
		this.preview3D = new Preview3D(this.pbrGenerator);
		this.preview3D.build();
	}

	_initToolbar() {
		this.toolbar = new Toolbar(this);
		this.toolbar.build();
	}

	_initExport() {
		this.exportManager = new ExportManager(this);
		this.exportPanel = new ExportPanel(this.exportManager);
		this.exportPanel.build();
	}

	_initHistory() {
		this.history = new History();
		this.history.init(
			() => ({ ...this.effectController }),
			snapshot => {
				Object.assign(this.effectController, snapshot);
				const type = this.effectController.type;
				const al = this.layerManager.getActiveLayer();
				const p = al ? al.pipeline : this.pipeline;
				let basePass;
				if (isCustomEffect(type)) {
					const k = getCustomShaderKey(type);
					const s = k && SHADERS[k];
					basePass = s ? p.buildCustomPass(s) : p.buildPasses("Wood");
				} else {
					basePass = p.buildPasses(type);
				}
				this.baseDefaultUniforms = basePass.defaultUniforms;
				this.gui.rebuildParameters(type, this.effectController, this.baseDefaultUniforms);
				this.gui.refreshAllDisplays();
				this.requestRender();
			}
		);
	}

	_initLayerPanel() {
		this.layerPanel = new LayerPanel(this.layerManager, () => this._onLayerChange());
		this.layerPanel.build();
		this.layerPanel.setRenderer(this.renderer);
	}

	_onLayerChange() {
		const active = this.layerManager.getActiveLayer();
		if (active) {
			this.effectController = active.effectController;
			this.pipeline = active.pipeline;
			this.baseDefaultUniforms = active.pipeline.layers[0]?.defaultUniforms || {};
			this.gui.rebuildParameters(this.effectController.type, this.effectController, this.baseDefaultUniforms);
			this.gui.refreshAllDisplays();
		}
		this.requestRender();
		if (this.history && !this.historySuspended) this.history.recordImmediate();
	}

	_initNoiseSphere() {
		this.noiseSphere = new NoiseSphere();
	}

	_initSpriteSheet() {
		this.spriteSheet = new SpriteSheet(this.renderer, this.canvas.width, this.canvas.height);
	}

	_initAlphaExport() {
		this.alphaExport = new AlphaExport();
		this.alphaExport.attachToDOM(document.body);
	}

	_initGui() {
		this.gui = new GuiSetup(this);
		this.gui.build(this.effectController, this.spriteSheet, this.alphaExport);
		this.gui.rebuildParameters(this.effectController.type, this.effectController, this.baseDefaultUniforms);
	}

	_initPresets() {
		this.presetLoader = new PresetLoader(this);
		this.presetLoader.buildUI({ showToggle: false });
	}

	_initLayoutPanel() {
		this.layoutPanel = new LayoutPanel(this);
		this.layoutPanel.build();
	}

	_initCustomShaders() {
		this.customShaderPanel = new CustomShaderPanel(this);
		this.customShaderPanel.build();
	}

	_initActionDock() {
		this.actionDock = new ActionDock(this);
		this.actionDock.build();
	}

	_initQuickStart() {
		this.quickStart = new QuickStart(this);
		this.quickStart.build();
	}

	_initShortcuts() {
		const SHORTCUT_MAP = {
			b: "presets", g: "gradient", p: "pbr",
			e: "export", "3": "preview3d", l: "layout", c: "customglsl"
		};

		document.addEventListener("keydown", e => {
			if (e.repeat) return;
			if (e.metaKey || e.ctrlKey || e.altKey) return;
			const tag = e.target && e.target.tagName ? e.target.tagName.toUpperCase() : "";
			if (tag === "INPUT" || tag === "TEXTAREA" || e.target.isContentEditable) return;

			const panelId = SHORTCUT_MAP[e.key.toLowerCase()];
			if (!panelId) return;

			e.preventDefault();
			if (this.actionDock) this.actionDock.togglePanel(panelId);
		});
	}

	// --- Event handlers called from GUI ---

	onResolutionChange(val) {
		this.canvas.width = val;
		this.canvas.height = val;
		this._onResize();
	}

	onTypeChange(type) {
		const active = this.layerManager.getActiveLayer();
		const pipe = active ? active.pipeline : this.pipeline;
		let basePass;
		if (isCustomEffect(type)) {
			const key = getCustomShaderKey(type);
			const src = key && SHADERS[key];
			if (src) {
				basePass = pipe.buildCustomPass(src);
			} else {
				basePass = pipe.buildPasses("Wood");
			}
		} else {
			basePass = pipe.buildPasses(type);
		}
		this.baseDefaultUniforms = basePass.defaultUniforms;
		this.gui.rebuildParameters(type, this.effectController, this.baseDefaultUniforms);

		// Update active layer's name
		if (active) {
			const displayName = isCustomEffect(type) ? type.slice(5) : type;
			active.name = displayName + " " + active.id;
			if (this.layerPanel) this.layerPanel.refresh();
		}
		this.requestRender();
		if (this.history && !this.historySuspended) this.history.recordImmediate();
	}

	onResetEffectParameters() {
		const defaults = getDefaultEffectParameters();
		Object.assign(this.effectController, defaults);
		this.gui.rebuildParameters(this.effectController.type, this.effectController, this.baseDefaultUniforms);
		this.requestRender();
		if (this.history && !this.historySuspended) this.history.recordImmediate();
	}

	onResetColorBalance() {
		this.effectController.cColorBalanceShadowsR = 0;
		this.effectController.cColorBalanceShadowsG = 0;
		this.effectController.cColorBalanceShadowsB = 0;
		this.effectController.cColorBalanceMidtonesR = 0;
		this.effectController.cColorBalanceMidtonesG = 0;
		this.effectController.cColorBalanceMidtonesB = 0;
		this.effectController.cColorBalanceHighlightsR = 0;
		this.effectController.cColorBalanceHighlightsG = 0;
		this.effectController.cColorBalanceHighlightsB = 0;
		for (const k in this.gui.cb.controllers) this.gui.cb.controllers[k].updateDisplay();
		this.requestRender();
		if (this.history && !this.historySuspended) this.history.recordImmediate();
	}

	onAlphaVisibilityChange(visible) {
		if (visible) {
			this.canvas.style.display = "none";
			this.alphaExport.alphaCanvas.style.display = null;
			this.alphaExport.needsUpdate = true;
		} else {
			this.canvas.style.display = null;
			this.alphaExport.alphaCanvas.style.display = "none";
		}
		this.requestRender();
	}

	load() { this.gui.fileInput.click(); }

	onLoadFile(fileInput) {
		const reader = new FileReader();
		reader.addEventListener("load", e => {
			const payload = JSON.parse(e.target.result);
			if (payload && Array.isArray(payload.layers)) {
				this.applyProject(payload);
			} else {
				this.applyPreset(payload);
			}
		}, false);
		reader.readAsText(fileInput.files[0]);
	}

	applyPreset(preset) {
		this.canvas.width = preset.resolution;
		this.canvas.height = preset.resolution;
		this._onResize();

		const basePass = this.pipeline.buildPasses(preset.type);
		this.baseDefaultUniforms = basePass.defaultUniforms;
		this.effectController.type = preset.type;
		this.gui.rebuildParameters(preset.type, this.effectController, this.baseDefaultUniforms);

		for (const key in preset) {
			this.effectController[key] = preset[key];
		}
		this.gui.refreshAllDisplays();
		this.requestRender();
		if (this.history && !this.historySuspended) this.history.recordImmediate();
	}

	applyProject(project) {
		if (!project || !Array.isArray(project.layers) || project.layers.length === 0) return;

		const resolution = project.resolution || this.canvas.width;
		this.canvas.width = resolution;
		this.canvas.height = resolution;

		this.layerManager.fromJSON(project.layers, resolution, resolution);
		for (const layer of this.layerManager.layers) {
			layer.effectController.resolution = resolution;
		}

		const active = this.layerManager.getActiveLayer();
		if (active) {
			this.effectController = active.effectController;
			this.pipeline = active.pipeline;
			this.baseDefaultUniforms = active.pipeline.layers[0]?.defaultUniforms || {};
			this.gui.rebuildParameters(this.effectController.type, this.effectController, this.baseDefaultUniforms);
			this.gui.refreshAllDisplays();
		}

		if (project.gradient) this.gradientEditor.setState(project.gradient);
        this.pbrGenerator.enabled = !!project.pbr?.enabled;
        Object.assign(this.pbrGenerator.params, project.pbr?.params);
		if (this.layerPanel) this.layerPanel.refresh();

		this._onResize();
		this.requestRender();
		if (this.history && !this.historySuspended) this.history.recordImmediate();
	}

	saveProject() {
		const project = {
			resolution: this.canvas.width,
			layers: this.layerManager.toJSON(),
			gradient: this.gradientEditor.getState(),
            pbr: { enabled: this.pbrGenerator.enabled, params: { ...this.pbrGenerator.params } }
		};
		let json;
		try {
			json = JSON.stringify(project, null, "\t");
			json = json.replace(/[\n\t]+([\d.e\-[\]]+)/g, "$1");
		} catch {
			json = JSON.stringify(project);
		}
		const blob = new Blob([json], { type: "text/plain" });
		const a = document.createElement("a");
		a.href = URL.createObjectURL(blob);
		a.download = "ShaderBrew_Project.json";
		a.click();
	}

	getProjectState() {
		return {
			resolution: this.canvas.width,
			layers: this.layerManager.toJSON(),
			gradient: this.gradientEditor.getState(),
            pbr: { enabled: this.pbrGenerator.enabled, params: { ...this.pbrGenerator.params } }
		};
	}

	restoreProjectState(state) {
		if (!state || !Array.isArray(state.layers)) return;
		this.applyProject(state);
	}

	save() {
		let json;
		try {
			json = JSON.stringify(this.effectController, null, "\t");
			json = json.replace(/[\n\t]+([\d.e\-[\]]+)/g, "$1");
		} catch {
			json = JSON.stringify(this.effectController);
		}

		const blob = new Blob([json], { type: "text/plain" });
		const a = document.createElement("a");
		a.href = URL.createObjectURL(blob);
		a.download = "ShaderBrew_Untitled.json";
		a.click();
	}

	onSaveImage() {
		this.render();
		const dataUrl = this.canvas.toDataURL();
		window.open("about:blank").document.write("<img src='" + dataUrl + "'/>");
	}

	onSavePng() { this.render(); this.alphaExport.savePng(this.canvas, this.effectController.type); }
	onDownloadPng() { this.render(); this.alphaExport.downloadPng(this.canvas, this.effectController.type); }

	onSaveSpriteSheet() {
		this.spriteSheet.capture(time => {
			this.effectController.time = time;
			this.render();
			return this.getFinalTexture() || this.colorTarget.texture;
		}, this.canvas);

		if (!this.preventSave) {
			const dataUrl = this.canvas.toDataURL();
			window.open("about:blank").document.write("<img src='" + dataUrl + "'/>");
		}
	}

	onSaveSpriteSheetPng() {
		this.preventSave = true;
		this.onSaveSpriteSheet();
		this.preventSave = false;
		this.alphaExport.savePng(this.canvas, this.effectController.type);
	}

	onDownloadSpriteSheetPng() {
		this.preventSave = true;
		this.onSaveSpriteSheet();
		this.preventSave = false;
		this.alphaExport.downloadPng(this.canvas, this.effectController.type);
	}

	// --- Core loop ---

	animate() {
		// Check if ANY layer is animating, not just the active one
		let anyAnimating = false;
		const dt = this.clock.getDelta();
		for (const layer of this.layerManager.layers) {
			if (layer.effectController.animate) {
				layer.effectController.time += dt;
				anyAnimating = true;
			}
		}

		const timeStr = this.effectController.time.toString() + "0000000";
		const timeEl = document.getElementById("time");
		if (timeEl) timeEl.innerHTML = this.effectController.time === 0 ? "0.00000000" : timeStr.slice(0, 8);

		requestAnimationFrame(() => this.animate());

		if (anyAnimating) {
			this.render();
			return;
		}

		if (this.liveRender) {
			this.render();
			return;
		}

		if (this.needsRender) {
			this.needsRender = false;
			this.render();
		}
	}

	render() {
		this.needsRender = false;
		this.stats.update();

		let baseTexture = null;
		let baseTarget = null;

        const results = this.layerManager.renderAll(this.mouse, this.camera, this.grungeTexture);
        baseTexture = this.compositor.composite(results);
        baseTarget = this.compositor.lastOutput;

		let finalTexture = baseTexture;
		let finalTarget = baseTarget;

		if (this.gradientEditor.enabled && baseTexture) {
			this.gradientPass.apply(baseTexture, this.gradientEditor.getTexture(), this.gradientEditor.intensity, this.gradientPass.renderTarget);
			finalTexture = this.gradientPass.renderTarget.texture;
			finalTarget = this.gradientPass.renderTarget;
		}

		this.finalTarget = finalTarget;

		if (finalTexture) {
			if (this.tilePreviewPass.enabled) {
				this.tilePreviewPass.apply(finalTexture, null);
			} else {
				this.compositor._blit(finalTexture, null);
			}
		}

		if (this.effectController.cNoiseSphereEnable && finalTexture) {
			this.noiseSphere.render(this.renderer, this.camera, finalTexture);
		}

		if (this.pbrGenerator.enabled && finalTexture) {
			this.pbrGenerator.generate(finalTexture);
			this.pbrPanel.updatePreviews(this.renderer, finalTarget);
		}

		if (this.preview3D.visible && finalTexture) {
			this.preview3D.updateFromCanvas(this.canvas);
			this.preview3D.setStatus?.({
				gradientEnabled: this.gradientEditor.enabled,
				gradientIntensity: this.gradientEditor.intensity,
				colorBalanceActive: this._isColorBalanceActive()
			});
			this.preview3D.render();
		}

		if (this.alphaExport.visible && (this.effectController.animate || this.alphaExport.needsUpdate)) {
			this.alphaExport.updateAlphaPreview(this.canvas, this.effectController.type);
			this.alphaExport.needsUpdate = false;
		}
	}

	_onResize() {
		this.renderer.setSize(this.canvas.width, this.canvas.height);
		this.pipeline.resize(this.canvas.width, this.canvas.height);
		this.layerManager.resize(this.canvas.width, this.canvas.height);
		this.compositor.resize(this.canvas.width, this.canvas.height);
		this.gradientPass.resize(this.canvas.width, this.canvas.height);
		this.pbrGenerator.resize(this.canvas.width, this.canvas.height);
		this.spriteSheet.resize(this.canvas.width, this.canvas.height);
		if (this.colorTarget) {
			this.colorTarget.dispose();
			this.colorTarget = this._createColorTarget(this.canvas.width, this.canvas.height);
		}
		if (this.toolbar) this.toolbar.updateResolution(this.canvas.width, this.canvas.height);
		this.updateLayout();
		this.requestRender();
	}

	updateLayout() {
		const navHeight = parseInt(getComputedStyle(document.documentElement).getPropertyValue("--top-nav-height")) || 0;
		const w = window.innerWidth || 1200;
		const auto = !!this.layout.autoLayout;
		const showLayers = this.layout.showLayers && (!auto || w >= 900);
		const showParams = this.layout.showParams && (!auto || w >= 1100);
		const showToolbar = this.layout.showToolbar && (!auto || w >= 800);

		const left = showLayers ? 260 : 0;
		const right = showParams ? 300 : 0;
		const toolbarHeight = showToolbar ? 36 : 0;

		if (this.canvas) {
			this.canvas.style.left = `${left}px`;
			this.canvas.style.right = `${right}px`;
			this.canvas.style.top = `${navHeight + toolbarHeight}px`;
			this.canvas.style.bottom = "44px";
		}

		if (this.toolbar && this.toolbar.container) {
			this.toolbar.container.style.display = showToolbar ? "flex" : "none";
			this.toolbar.container.style.left = `${left}px`;
			this.toolbar.container.style.right = `${right}px`;
			this.toolbar.container.style.top = `${navHeight}px`;
		}

		if (this.layerPanel && this.layerPanel.container) {
			this.layerPanel.container.style.display = showLayers ? "flex" : "none";
			this.layerPanel.container.style.top = `${navHeight}px`;
		}

		if (this.gui && this.gui.root && this.gui.root.domElement) {
			this.gui.root.domElement.style.display = showParams ? "block" : "none";
		}

		if (this.stats && this.stats.dom) {
			this.stats.dom.style.display = this.layout.showStats ? "block" : "none";
			this.stats.dom.style.position = "fixed";
			this.stats.dom.style.left = `${left + 8}px`;
			this.stats.dom.style.top = `${navHeight + toolbarHeight + 8}px`;
			this.stats.dom.style.zIndex = "10001";
		}

		if (this.preview3D && this.preview3D.container) {
			this.preview3D.container.style.right = showParams ? "300px" : "0px";
			this.preview3D.container.style.top = `${navHeight + toolbarHeight}px`;
		}

		const dock = this.layout.panelDock || "center";
		const dockPanel = panel => {
			if (!panel) return;
			const el = panel.container || panel.panel;
			if (!el) return;
			if (dock === "left") {
				el.style.left = "10px";
				el.style.right = "auto";
				el.style.transform = "none";
			} else if (dock === "right") {
				el.style.right = "10px";
				el.style.left = "auto";
				el.style.transform = "none";
			} else {
				el.style.left = "50%";
				el.style.right = "auto";
				el.style.transform = "translateX(-50%)";
			}
		};

		dockPanel(this.presetLoader);
		dockPanel(this.gradientEditor);
		dockPanel(this.pbrPanel);
		dockPanel(this.exportPanel);
		dockPanel(this.layoutPanel);
		dockPanel(this.customShaderPanel);
	}

	requestRender() {
		this.needsRender = true;
		const anyAnimating = this.layerManager.layers.some(l => l.effectController.animate);
		if (anyAnimating || this.liveRender) {
			this.render();
		}
	}

	getFinalRenderTarget() {
		return this.finalTarget;
	}

	getFinalTexture() {
		return this.finalTarget ? this.finalTarget.texture : null;
	}

	_createColorTarget(width, height) {
		return new THREE.WebGLRenderTarget(width, height, {
			minFilter: THREE.LinearFilter,
			magFilter: THREE.LinearFilter,
			stencilBuffer: false
		});
	}

	_isColorBalanceActive() {
		const ec = this.effectController || {};
		const values = [
			ec.cColorBalanceShadowsR, ec.cColorBalanceShadowsG, ec.cColorBalanceShadowsB,
			ec.cColorBalanceMidtonesR, ec.cColorBalanceMidtonesG, ec.cColorBalanceMidtonesB,
			ec.cColorBalanceHighlightsR, ec.cColorBalanceHighlightsG, ec.cColorBalanceHighlightsB
		];
		return values.some(v => Math.abs(v || 0) > 0.001);
	}
}

// Boot
export const app = new App();
app.init();
app.animate();
window.addEventListener("resize", () => app._onResize(), false);
console.log("[fxgen] ready");
