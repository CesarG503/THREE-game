// @ts-nocheck
import { firstActiveGate, requestRoadTest } from "./RoadCircuitTest";
import { RoadJumpPanel } from "./RoadJumpPanel";
import { checkJumps } from "./RoadJumps";
import { RoadBankPanel } from "./RoadBankPanel";
import { bankAt, checkBanks } from "./RoadBanking";
import { RoadLoopPanel } from "./RoadLoopPanel";
import { checkLoops, loopPath } from "./RoadLoops";
import { linkedPoints } from "./RoadCheckpoints";
import { roadRaceChanged } from "./RoadRaceFlow";
import { RoadCheckpointPanel } from "./RoadCheckpointPanel";
import { RoadEditorContext, roadEditorFrame } from "./RoadEditorContext";
import { CityStreetEditor, cityMarkingDragType } from "./CityStreetEditor";
import { type CityStreetNetwork } from "./CityStreetNetwork";
import * as THREE from "three";
import { defaultRoadStructures, resolveRoadStructureSpans, supportLabels, tunnelLabels } from "./RoadStructures";
import { createRoadCurve, planRoad, planFreehandRoad, evaluateRoadHeight, previewLogicalClosure } from "./RoadPathPlanner";
import {
    type RoadTrackSettings,
    type RoadPoint,
    getDefaultRoadSettings,
    calculateTrackLength,
    calculatePointsCenter,
    createPresetShape,
    evaluateHeightProfile,
} from "./RoadTrackData";
import { RoadTrackObject } from "./RoadTrackObject";
import { listAssets, uploadAsset } from "../platform/api";
import { normalizeTextureSettings } from "../utils/TextureMapping";

export class RoadTrackEditor {
    private game: any;
    private constructionMenu: any;
    public isVisible: boolean = false;
    public currentRoad: RoadTrackObject | null = null;
    public settings: RoadTrackSettings;
    public customTextureAssets: any[] = [];

    // History for Undo / Redo
    private history: string[] = [];
    private historyIndex: number = -1;

    // 2D Viewport & Grid (zoom: pixels per meter)
    private zoom: number = 3.5;
    private panX: number = 0; // World meters offset
    private panZ: number = 0;

    // Interaction State
    private isPanning: boolean = false;
    private isDrawing: boolean = false;
    private drawPoints: RoadPoint[] = [];
    private currentDrawMousePos: { x: number; z: number } | null = null;
    private activeMode: "draw" | "points" = "draw";
    private roadContext = new RoadEditorContext();
    private showRoadContext = false;
    private cityEditor = new CityStreetEditor((city, elevation) => this.applyCityEdit(city, elevation),
        () => this.draw2D(), text => this.showPathMessage(text), () => this.cityConnectionPoints());
    private cityPointer: number | null = null;
    private pristineNewRoad = false;
    private transformGesture: {
        road: RoadTrackObject; pointer: number; mode: "move" | "rotate";
        start: { x: number; z: number }; pivot: THREE.Vector3;
        worldPosition: THREE.Vector3; position: THREE.Vector3; quaternion: THREE.Quaternion;
    } | null = null;
    private get cityView() { return this.activeTab === "city" || !!this.settings.city; }
    private jumpPanel?: RoadJumpPanel;
    private selectedJump?: string;
    private bankPanel?: RoadBankPanel;
    private bankTimeline!: HTMLElement;
    private selectedBank?: string;
    private loopPanel?: RoadLoopPanel;
    private selectedLoop?: string;
    private checkpointPanel?: RoadCheckpointPanel;
    private activeTab: "jumps" | "loops" | "checkpoints" | "city" | "draw" | "size" | "curves" | "heights" | "transform" = "draw";
    private selectedPointIndex: number = -1;
    private hoveredPointIndex: number = -1;
    private draggedPointIndex: number = -1;
    private lastMousePos = { x: 0, y: 0 };

    // DOM Elements
    public container!: HTMLElement;
    private canvas!: HTMLCanvasElement;
    private ctx!: CanvasRenderingContext2D;
    private leftSidebar!: HTMLElement;
    private roadSelect!: HTMLSelectElement;
    private roadViewButton!: HTMLButtonElement;
    private trackNameInput!: HTMLInputElement;
    private tabButtons = new Map();
    private tabContentArea!: HTMLElement;
    private zoomReadout!: HTMLElement;
    private pathMessage!: HTMLElement;
    private lastValidSettings: RoadTrackSettings | null = null;

    // Bottom Profile
    private profileContainer!: HTMLElement;
    private profileCanvas!: HTMLCanvasElement;
    private profileCtx!: CanvasRenderingContext2D;
    private draggedHeightPointIndex: number = -1;
    private selectedHeightPointIndex: number = -1;
    private draggedBridgeIndex: number = -1;
    private selectedBridgeIndex: number = -1;
    private playheadNorm: number = 0.0;
    private isScrubbingProfile: boolean = false;
    private profileRangeMin: number = -15;
    private profileRangeMax: number = 25;
    private activeDragRange: { min: number; max: number } | null = null;
    private profileStatsSpan: HTMLElement | null = null;
    private profileCursorInfo: HTMLElement | null = null;
    private profileHeightInput: HTMLInputElement | null = null;
    private profileAddBtn?: HTMLButtonElement;
    private normalProfileHeight?: string;
    private profileDeleteBtn: HTMLButtonElement | null = null;

    // Performance caches for smooth 60fps UI on large / multi-track maps
    private cachedCurveKey: string = "";
    private cachedCurveData: {
        curve: THREE.CatmullRomCurve3;
        length: number;
        samplePts: THREE.Vector3[];
        normals: { nx: number; nz: number }[];
        bridgeDecks: THREE.Vector3[][];
    } | null = null;
    private cachedOtherTracksKey: string = "";
    private cachedOtherTracks: any[] = [];
    private cachedUnderpassKey: string = "";
    private cachedUnderpassMask: Uint8Array | null = null;
    private scrubRafId: number = 0;
    private dragPreviewRafId: number = 0;
    private canvasRafId: number = 0;
    private pointPreviewApplied = false;
    private pointDragRafId: number = 0;
    private hasPendingHeightCommit: boolean = false;
    private hasPendingPointCommit: boolean = false;

    // Position & Rotation UI Inputs
    private inputPosX: HTMLInputElement | null = null;
    private inputPosY: HTMLInputElement | null = null;
    private inputPosZ: HTMLInputElement | null = null;
    private inputRotX: HTMLInputElement | null = null;
    private inputRotY: HTMLInputElement | null = null;
    private inputRotZ: HTMLInputElement | null = null;
    private elevSliderInput: HTMLInputElement | null = null;
    private elevValSpan: HTMLElement | null = null;

    constructor(game: any, constructionMenu: any = null) {
        this.game = game;
        this.constructionMenu = constructionMenu;
        this.settings = getDefaultRoadSettings();

        this.initUI();
        this.setupEventListeners();
    }

    private initUI() {
        // Main Backdrop Overlay
        this.container = document.createElement("div");
        this.container.id = "road-track-editor";
        this.container.style.cssText = `
            position: fixed;
            top: 0;
            left: 0;
            width: 100vw;
            height: 100vh;
            background: rgba(0, 0, 0, 0.75);
            backdrop-filter: blur(8px);
            -webkit-backdrop-filter: blur(8px);
            display: none;
            align-items: center;
            justify-content: center;
            z-index: 10050;
            font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, Helvetica, Arial, sans-serif;
            color: #f1f5f9;
            user-select: none;
        `;

        // Editor Dialog Window (Styling matching lateral right-click panel & EditorExplorer)
        const modal = document.createElement("div");
        modal.style.cssText = `
            width: 95vw;
            max-width: 1560px;
            height: 92vh;
            max-height: 960px;
            background: rgba(15, 15, 15, 0.88);
            backdrop-filter: blur(14px);
            -webkit-backdrop-filter: blur(14px);
            border: 1px solid rgba(255, 255, 255, 0.15);
            border-radius: 12px;
            box-shadow: 0 16px 48px rgba(0, 0, 0, 0.8), inset 0 1px 0 rgba(255, 255, 255, 0.08);
            display: flex;
            flex-direction: column;
            overflow: hidden;
            position: relative;
        `;
        this.container.appendChild(modal);

        // 1. Top Header Bar
        const header = this.buildHeader();
        modal.appendChild(header);
        this.pathMessage = document.createElement("div");
        this.pathMessage.setAttribute("role", "status");
        this.pathMessage.setAttribute("aria-live", "polite");
        this.pathMessage.style.cssText = "display:none;padding:10px 18px;background:#382b13;color:#ffe1a6;font-size:13px;flex-shrink:0;";
        modal.appendChild(this.pathMessage);

        // 2. Main Content Area (Sidebar + Canvas + Bottom Profile)
        const contentArea = document.createElement("div");
        contentArea.style.cssText = `
            display: flex;
            flex: 1;
            width: 100%;
            min-height: 0;
            position: relative;
            overflow: hidden;
        `;
        modal.appendChild(contentArea);

        // Left Sidebar
        this.leftSidebar = this.buildSidebar();
        contentArea.appendChild(this.leftSidebar);

        // Center Area (Canvas + Toolbar + Profile)
        const centerWrapper = document.createElement("div");
        centerWrapper.style.cssText = `
            flex: 1;
            display: flex;
            flex-direction: column;
            position: relative;
            background: #141416;
            min-height: 0;
            overflow: hidden;
        `;
        contentArea.appendChild(centerWrapper);

        // 2D Interactive Grid Canvas
        this.canvas = document.createElement("canvas");
        this.canvas.style.cssText = `
            flex: 1 1 0;
            min-height: 0;
            width: 100%;
            height: 0;
            cursor: crosshair;
            display: block;
            background: #141416;
        `;
        centerWrapper.appendChild(this.canvas);
        this.ctx = this.canvas.getContext("2d")!;

        // Canvas Overlay Toolbar
        const canvasToolbar = this.buildCanvasToolbar();
        centerWrapper.appendChild(canvasToolbar);

        // Bottom Elevation Profile Drawer
        this.profileContainer = this.buildProfileDrawer();
        centerWrapper.appendChild(this.profileContainer);

        document.body.appendChild(this.container);

        // Resize observer
        const ro = new ResizeObserver(() => {
            centerWrapper.style.setProperty("--road-profile-height", this.profileContainer.offsetHeight + "px");
            this.resizeCanvas();
            this.draw2D();
            this.drawProfile();
        });
        ro.observe(this.canvas);
        ro.observe(this.profileContainer);
        ro.observe(this.profileCanvas);
    }

    private updateTestButton?: () => void;

    private buildHeader(): HTMLElement {
        const header = document.createElement("div");
        header.style.cssText = `
            height: 56px;
            background: rgba(0, 0, 0, 0.42);
            border-bottom: 1px solid rgba(255, 255, 255, 0.12);
            display: flex;
            align-items: center;
            justify-content: space-between;
            padding: 0 18px;
            gap: 16px;
            flex-shrink: 0;
            box-sizing: border-box;
        `;

        // Left brand & track name
        const leftBox = document.createElement("div");
        leftBox.style.cssText = "display:flex;align-items:center;gap:10px;min-width:0;";

        const logo = document.createElement("div");
        logo.innerHTML = `<span style="font-size: 16px;">🛣️</span> <span style="font-weight: 700; font-size: 13.5px; letter-spacing: 0.5px; color: #ffffff;">EDITOR DE CALLES Y PISTAS</span>`;

        this.trackNameInput = document.createElement("input");
        this.trackNameInput.type = "text";
        this.settings = structuredClone(this.settings);
        this.lastValidSettings = structuredClone(this.settings);
        this.playheadNorm = 0.0;
        this.selectedHeightPointIndex = -1;
        this.draggedHeightPointIndex = -1;
        this.selectedBridgeIndex = -1;
        this.draggedBridgeIndex = -1;
        this.isScrubbingProfile = false;
        this.activeDragRange = null;
        this.invalidateEditorCaches();
        this.showPathMessage("");
        this.trackNameInput.value = this.settings.name || "Pista 1";
        this.trackNameInput.style.cssText = `
            background: #222;
            border: 1px solid #444;
            border-radius: 4px;
            color: #fff;
            padding: 5px 10px;
            font-size: 12.5px;
            font-weight: bold;
            outline: none;
            width: 160px;
            transition: border-color 0.15s;
        `;
        this.trackNameInput.onchange = () => {
            this.pristineNewRoad = false;
            this.settings.name = this.trackNameInput.value.trim() || "Pista";
            if (this.currentRoad) {
                for (const point of linkedPoints(this.game.sceneManager.scene, this.currentRoad.userData.uuid)) {
                    const props = point.userData.logicProperties;
                    if (props.circuitName === this.currentRoad.name) props.circuitName = this.settings.name;
                }
                if (this.settings.checkpoints?.options?.circuitName === this.currentRoad.name) {
                    this.settings.checkpoints.options.circuitName = this.settings.name;
                    this.currentRoad.roadSettings.checkpoints = structuredClone(this.settings.checkpoints);
                }
                this.currentRoad.name = this.settings.name;
                this.currentRoad.roadSettings.name = this.settings.name;
                this.currentRoad.syncTransformFromMesh(false);
                this.currentRoad.userData.customName = this.settings.name;
                this.game.broadcastObjectUpdate?.(this.currentRoad);
                this.game.constructionMenu?.logicSystem?.configPanel?.flowEditor?.render();
            }
            this.updateRoadSelect();
        };

        leftBox.appendChild(logo);
        leftBox.appendChild(this.trackNameInput);

        this.roadSelect = document.createElement("select");
        this.roadSelect.setAttribute("aria-label", "Carretera activa");
        this.roadSelect.style.cssText = "min-width:0;max-width:220px;background:#222;color:#eee;border:1px solid #444;border-radius:4px;padding:5px 8px;font-size:12px;";
        this.roadSelect.onchange = () => {
            const road = this.mapRoads().find(item => item.userData.uuid === this.roadSelect.value);
            if (!road || road === this.currentRoad) return;
            const previous = this.editorFrame();
            const view = { panX: this.panX, panZ: this.panZ, zoom: this.zoom };
            this.open(road);
            Object.assign(this, view);
            this.transferRoadView(previous);
            this.draw2D();
        };
        leftBox.appendChild(this.roadSelect);

        // Right Action Buttons
        const rightBox = document.createElement("div");
        rightBox.style.cssText = "display: flex; align-items: center; gap: 8px;";

        const viewButton = this.roadViewButton = document.createElement("button");
        viewButton.type = "button";
        viewButton.style.cssText = "display:grid;place-items:center;width:32px;height:32px;background:#282828;border:1px solid #444;border-radius:4px;color:#ddd;cursor:pointer;";
        viewButton.onclick = () => {
            this.showRoadContext = !this.showRoadContext;
            this.updateRoadViewButton();
            this.draw2D();
        };
        this.updateRoadViewButton();

        const testControl = document.createElement("div");
        testControl.style.cssText = "position:relative;z-index:10";
        const play = document.createElement("button");
        play.type = "button";
        play.style.cssText = "display:grid;place-items:center;width:36px;height:32px;border:1px solid;border-radius:6px;cursor:pointer";
        const choices = document.createElement("div");
        choices.style.cssText = "position:absolute;top:100%;right:0;padding-top:6px;width:246px;display:none";
        const list = document.createElement("div");
        list.style.cssText = "display:grid;gap:4px;padding:6px;background:#1b222a;border:1px solid #42505d;border-radius:9px;box-shadow:0 10px 28px #0008";
        choices.append(list);
        testControl.append(play, choices);
        const system = this.game.checkpointSystem;
        const activeId = () => {
            if (!this.currentRoad) return;
            const id = firstActiveGate(this.currentRoad)?.userData.logicProperties.circuitId ?? "road:" + this.currentRoad.userData.uuid;
            return system?.testing.has(id) ? id : undefined;
        };
        const showChoices = (open: boolean) => {
            choices.style.display = open ? "block" : "none";
            play.setAttribute("aria-expanded", String(open));
        };
        this.updateTestButton = () => {
            const stop = !!activeId();
            testControl.hidden = !!this.settings.city;
            play.title = stop ? "Detener prueba" : "Probar circuito";
            play.setAttribute("aria-label", play.title);
            play.style.color = stop ? "#ffd5d5" : "#89ffd0";
            play.style.background = stop ? "#b42337" : "#194b3e";
            play.style.borderColor = stop ? "#ff7480" : "#63deae";
            play.innerHTML = '<svg width="18" height="18" viewBox="0 0 24 24" aria-hidden="true" fill="currentColor">' +
                (stop ? '<rect x="5" y="5" width="14" height="14" rx="2"/>' : '<path d="M6 3 21 12 6 21Z"/>') + '</svg>';
            showChoices(false);
        };
        system?.addEventListener("change", () => {
            if (this.isVisible && !!activeId() !== (play.title === "Detener prueba")) this.updateTestButton();
        });
        play.onclick = () => {
            const id = activeId();
            if (id) system.toggleTest(id);
            else showChoices(true);
        };
        play.onpointermove = play.onpointerenter = e => {
            if (e.pointerType === "mouse" && play.title === "Probar circuito") showChoices(true);
        };
        testControl.onpointerleave = () => showChoices(false);
        testControl.onfocusout = e => { if (!testControl.contains(e.relatedTarget)) showChoices(false); };
        testControl.onkeydown = e => {
            if (e.key === "Escape") { showChoices(false); play.focus(); e.stopPropagation(); }
        };
        for (const shared of [false,true]) {
            const option = document.createElement("button");
            option.type = "button";
            option.textContent = shared ? "Probar con jugadores en el editor" : "Probar solo";
            option.style.cssText = "text-align:left;background:#26313c;color:#f5fafc;border:0;border-radius:5px;font:600 12px system-ui;padding:10px;cursor:pointer";
            option.onmouseenter = () => option.style.background = "#236451";
            option.onmouseleave = () => option.style.background = "#26313c";
            option.onclick = () => {
                showChoices(false);
                if (!this.currentRoad || this.settings.city || this.settings.points.length < 2) {
                    this.showPathMessage("Selecciona o dibuja una pista para probar el circuito.");
                    return;
                }
                if ((this.pointPreviewApplied || JSON.stringify(this.settings) !== JSON.stringify(this.lastValidSettings)) &&
                    !this.syncToRoadObject()) return;
                if (!requestRoadTest(this.game, this.currentRoad, shared)) {
                    this.activeTab = "checkpoints";
                    this.updateSidebarContent();
                    this.showPathMessage("Activa al menos un punto de control para probar este circuito.");
                }
            };
            list.append(option);
        }

        const btnSave = document.createElement("button");
        btnSave.innerHTML = "Listo / Guardar";
        btnSave.style.cssText = `
            background: rgba(255, 255, 255, 0.16);
            border: 1px solid rgba(255, 255, 255, 0.32);
            color: #ffffff;
            padding: 6px 14px;
            border-radius: 4px;
            font-size: 11.5px;
            font-weight: 600;
            cursor: pointer;
            transition: all 0.15s;
        `;
        btnSave.onmouseenter = () => btnSave.style.background = "rgba(255, 255, 255, 0.26)";
        btnSave.onmouseleave = () => btnSave.style.background = "rgba(255, 255, 255, 0.16)";
        btnSave.onclick = () => {
            this.syncToRoadObject();
            this.close();
        };

        const btnClose = document.createElement("button");
        btnClose.innerHTML = "✕";
        btnClose.style.cssText = `
            background: #282828;
            border: 1px solid #444;
            color: #aaa;
            width: 30px;
            height: 30px;
            border-radius: 4px;
            font-size: 13px;
            cursor: pointer;
            display: flex;
            align-items: center;
            justify-content: center;
            transition: all 0.15s;
        `;
        btnClose.onmouseenter = () => {
            btnClose.style.background = "rgba(239, 68, 68, 0.2)";
            btnClose.style.color = "#f87171";
            btnClose.style.borderColor = "#ef4444";
        };
        btnClose.onmouseleave = () => {
            btnClose.style.background = "#282828";
            btnClose.style.color = "#aaa";
            btnClose.style.borderColor = "#444";
        };
        btnClose.onclick = () => this.close();

        if (this.game.gameMode === "editor") rightBox.appendChild(testControl);
        rightBox.appendChild(viewButton);
        rightBox.appendChild(btnSave);
        rightBox.appendChild(btnClose);

        header.appendChild(leftBox);
        header.appendChild(rightBox);

        return header;
    }

    private buildSidebar(): HTMLElement {
        const sidebar = document.createElement("div");
        sidebar.style.cssText = `
            width: 310px;
            background: rgba(18, 18, 18, 0.95);
            border-right: 1px solid rgba(255, 255, 255, 0.12);
            display: flex;
            flex-direction: column;
            padding: 14px;
            gap: 10px;
            overflow-y: auto;
            flex-shrink: 0;
            box-sizing: border-box;
        `;

        // Step Tabs
        const tabsContainer = document.createElement("div");
        tabsContainer.style.cssText = "display: flex; flex-direction: column; gap: 6px;";

        const tabDefs = [
            { id: "draw", num: "1", title: "Trazado", subtitle: "Mano alzada y Formas" },
            { id: "size", num: "2", title: "Dimensiones", subtitle: "Ancho y Escala" },
            { id: "curves", num: "3", title: "Textura y Bordes", subtitle: "Textura, Líneas y Asfalto" },
            { id: "heights", num: "4", title: "Elevación", subtitle: "Alturas y Peralte" },
            { id: "transform", num: "5", title: "Posición y rotación", subtitle: "Ejes X, Y, Z · H o clic derecho" },
            { id: "city", num: "6", title: "Crear calles de ciudad", subtitle: "Cuadrículas, diagonales y rotondas" },
            { id: "checkpoints", num: "7", title: "Puntos de control", subtitle: "Distribución automática y manual" },
            { id: "loops", num: "8", title: "Loops 360°", subtitle: "Pincel y transiciones verticales" },
            { id: "jumps", num: "9", title: "Cortes y saltos", subtitle: "Rampas de salida y recepción" }
        ];

        this.tabButtons = new Map();
        tabDefs.forEach(def => {
            const btn = document.createElement("div");
            btn.style.cssText = `
                display: flex;
                align-items: center;
                gap: 10px;
                padding: 8px 10px;
                background: ${this.activeTab === def.id ? "rgba(255, 255, 255, 0.15)" : "rgba(255, 255, 255, 0.04)"};
                border: 1px solid ${this.activeTab === def.id ? "#666" : "rgba(255, 255, 255, 0.08)"};
                border-radius: 6px;
                cursor: pointer;
                transition: all 0.15s;
            `;

            const badge = document.createElement("span");
            badge.style.cssText = `
                width: 20px;
                height: 20px;
                border-radius: 50%;
                background: ${this.activeTab === def.id ? "#ffffff" : "#333"};
                color: ${this.activeTab === def.id ? "#000" : "#cbd5e1"};
                font-size: 10.5px;
                font-weight: 700;
                display: flex;
                align-items: center;
                justify-content: center;
                flex-shrink: 0;
            `;
            badge.textContent = def.num;

            const textCol = document.createElement("div");
            textCol.style.cssText = "display: flex; flex-direction: column; gap: 1px;";
            textCol.innerHTML = `
                <span style="font-size: 12.5px; font-weight: 600; color: #f8fafc;">${def.title}</span>
                <span style="font-size: 10.5px; color: #888;">${def.subtitle}</span>
            `;

            btn.appendChild(badge);
            btn.appendChild(textCol);

            btn.onclick = () => {
                this.finishTransformGesture(false);
                this.cityEditor.cancel();
                this.showPathMessage("");
                const prior = this.editorFrame();
                this.activeTab = def.id;
                this.transferRoadView(prior);
                this.updateSidebarContent();
                this.draw2D();
                this.drawProfile();
                if (def.id === "checkpoints") this.tabContentArea.scrollIntoView({ block: "start" });
                if (def.id === "loops" || def.id === "jumps") this.tabContentArea.scrollIntoView({ block: "nearest" });
            };

            this.tabButtons.set(def.id, { btn, badge, title: def.title });
            tabsContainer.appendChild(btn);
        });

        sidebar.appendChild(tabsContainer);

        // Dynamic Tab Content Container
        this.tabContentArea = document.createElement("div");
        this.tabContentArea.setAttribute("role", "region");
        this.tabContentArea.style.cssText = `
            display: flex;
            flex-direction: column;
            gap: 12px;
            margin-top: 8px;
            padding-top: 12px;
            border-top: 1px solid rgba(255, 255, 255, 0.08);
        `;
        sidebar.appendChild(this.tabContentArea);

        this.updateSidebarContent();

        return sidebar;
    }

    private updateSidebarContent() {
        this.updateTestButton?.();
        this.tabButtons.forEach((val, id) => {
            val.btn.style.display = this.settings.city && id !== "city" && id !== "transform" ? "none" : "flex";
            const isActive = this.activeTab === id;
            val.btn.style.background = isActive ? "rgba(255, 255, 255, 0.15)" : "rgba(255, 255, 255, 0.04)";
            val.btn.style.borderColor = isActive ? "#666" : "rgba(255, 255, 255, 0.08)";
            val.badge.style.background = isActive ? "#ffffff" : "#333";
            val.badge.style.color = isActive ? "#000" : "#cbd5e1";
        });

        if (this.profileContainer) this.profileContainer.style.display = this.cityView ? "none" : "flex";
        this.container.querySelectorAll<HTMLElement>("[data-track-only]").forEach(el => {
            el.style.display = this.cityView ? "none" : "";
        });
        if (this.structurePanel) {
            const visible = this.activeTab === "curves";
            this.structurePanel.hidden = !visible;
            this.structureDivider.hidden = !visible;
        }
        this.tabContentArea.setAttribute("aria-label", this.tabButtons.get(this.activeTab)?.title ?? "");
        this.tabContentArea.innerHTML = "";
        this.checkpointPanel = undefined;
        this.loopPanel = undefined;
        const cutting = this.jumpPanel?.brush;
        const jumpSide = this.jumpPanel?.side;
        if (this.profileCanvas) {
            if (this.activeTab === "jumps" && !this.normalProfileHeight) {
                this.normalProfileHeight = this.profileCanvas.style.height;
                this.profileCanvas.style.height = Math.max(126,this.profileCanvas.clientHeight)+"px";
            } else if (this.activeTab !== "jumps" && this.normalProfileHeight) {
                this.profileCanvas.style.height = this.normalProfileHeight;
                this.normalProfileHeight = undefined;
            }
        }
        this.jumpPanel = undefined;
        const brushing = this.bankPanel?.brush;
        this.bankPanel = undefined;
        if (this.bankTimeline) {
            this.bankTimeline.replaceChildren();
            this.bankTimeline.hidden = (this.activeTab !== "heights" && this.activeTab !== "jumps") || this.settings.points.length < 2;
        }
        this.updateRoadSelect();
        this.inputPosX = this.inputPosY = this.inputPosZ = null;
        this.inputRotX = this.inputRotY = this.inputRotZ = null;
        this.elevSliderInput = this.elevValSpan = null;

        if (this.activeTab === "city") {
            this.cityEditor.panel(this.tabContentArea);
        } else if (this.activeTab === "draw") {
            this.renderDrawTab(this.tabContentArea);
        } else if (this.activeTab === "size") {
            this.renderSizeTab(this.tabContentArea);
        } else if (this.activeTab === "curves") {
            this.renderCurvesTab(this.tabContentArea);
        } else if (this.activeTab === "heights") {
            this.renderHeightsTab(this.tabContentArea, brushing);
        } else if (this.activeTab === "transform") {
            this.renderTransformTab(this.tabContentArea);
        } else if (this.activeTab === "jumps") {
            if (!this.currentRoad || this.settings.points.length < 2 || !this.bankTimeline) {
                this.tabContentArea.textContent = "Dibuja una pista para añadir cortes y saltos.";
                return;
            }
            const select = id => {
                this.selectedJump = id;
                const item = this.settings.jumps?.find(j=>j.id===id);
                if (item) this.playheadNorm = item.start;
                this.selectedHeightPointIndex = this.selectedBridgeIndex = -1;
                this.showPathMessage("");
                this.updateSidebarContent();
                this.draw2D();
                this.drawProfile();
            };
            this.jumpPanel = new RoadJumpPanel(this.settings,this.selectedJump,this.bankTimeline,
                (jumps,id) => {
                    this.pushHistory();
                    this.settings.jumps = jumps;
                    if (!this.syncToRoadObject()) { this.draw2D(); return; }
                    this.pushHistory();
                    this.game.broadcastObjectUpdate?.(this.currentRoad);
                    select(id);
                }, select, () => this.scheduleProfileScrubRedraw(), msg => this.showPathMessage(msg),
                "Cortes por tramo", "Arrastra para cortar, desplazar o ajustar los extremos");
            this.jumpPanel.brush = cutting ?? true;
            this.jumpPanel.side = jumpSide ?? "launch";
            this.jumpPanel.render(this.tabContentArea);
            this.playheadNorm = this.jumpPanel.cursor ?? this.playheadNorm;
        } else if (this.activeTab === "loops" && this.currentRoad) {
            const refresh = id => {
                this.selectedLoop = id;
                this.showPathMessage("");
                this.updateSidebarContent();
                this.draw2D();
                this.drawProfile();
            };
            this.loopPanel = new RoadLoopPanel(this.settings, this.selectedLoop, (x, z) => this.worldToCanvas(x, z),
                (loops, id) => {
                    this.pushHistory();
                    this.settings.loops = loops;
                    if (!this.syncToRoadObject()) return;
                    this.pushHistory();
                    this.game.broadcastObjectUpdate?.(this.currentRoad);
                    refresh(id);
                    if (id) this.tabContentArea.querySelector("canvas")?.scrollIntoView({ block: "nearest" });
                }, msg => this.showPathMessage(msg), refresh);
            this.loopPanel.render(this.tabContentArea);
        } else if (this.activeTab === "checkpoints" && this.currentRoad) {
            this.checkpointPanel = new RoadCheckpointPanel(this.currentRoad, (x, z) => this.worldToCanvas(x, z), config => {
                this.pushHistory();
                const previous = this.settings.checkpoints;
                this.settings.checkpoints = config;
                this.currentRoad.roadSettings.checkpoints = structuredClone(config);
                this.currentRoad.syncTransformFromMesh();
                this.settings.checkpoints = structuredClone(this.currentRoad.roadSettings.checkpoints);
                roadRaceChanged(this.currentRoad, previous);
                this.lastValidSettings = structuredClone(this.settings);
                this.game.broadcastObjectUpdate?.(this.currentRoad);
                this.pushHistory();
                this.showPathMessage("");
                this.updateSidebarContent();
                if (!previous?.enabled && config.enabled) this.tabContentArea.scrollIntoView({ block:"start" });
                this.draw2D();
            }, message => this.showPathMessage(message));
            this.checkpointPanel.render(this.tabContentArea, () => this.playheadNorm, ids => {
                if (!ids.length) return;
                this.close();
                if (this.constructionMenu.isVisible) this.constructionMenu.toggle();
                this.game.editorExplorer.show();
                this.game.editorExplorer.switchTab("properties");
                this.game.editorSelection.setSelection(ids, ids[0], "road-checkpoints");
                this.game.objectInspector.checkpointSelection.scrollIntoView({ block: "start" });
            }, () => this.close(), () => this.draw2D());
        }
    }

    private renderDrawTab(container: HTMLElement) {
        // Mode Switcher (Draw freehand vs Point editing)
        const modeLabel = document.createElement("div");
        modeLabel.textContent = "MODO DE EDICIÓN";
        modeLabel.style.cssText = "font-size: 10.5px; font-weight: 700; color: #888; letter-spacing: 0.5px;";
        container.appendChild(modeLabel);

        const modeRow = document.createElement("div");
        modeRow.style.cssText = "display: flex; gap: 8px;";

        const btnDraw = document.createElement("button");
        btnDraw.innerHTML = "✏️ Mano Alzada";
        btnDraw.style.cssText = `
            flex: 1;
            padding: 7px;
            background: ${this.activeMode === "draw" ? "rgba(255, 255, 255, 0.18)" : "rgba(255, 255, 255, 0.05)"};
            border: 1px solid ${this.activeMode === "draw" ? "rgba(255, 255, 255, 0.35)" : "rgba(255, 255, 255, 0.12)"};
            color: #fff;
            border-radius: 4px;
            font-size: 11.5px;
            font-weight: 600;
            cursor: pointer;
        `;
        btnDraw.onclick = () => {
            this.activeMode = "draw";
            this.updateSidebarContent();
        };

        const btnPoints = document.createElement("button");
        btnPoints.innerHTML = "📍 Puntos";
        btnPoints.style.cssText = `
            flex: 1;
            padding: 7px;
            background: ${this.activeMode === "points" ? "rgba(255, 255, 255, 0.18)" : "rgba(255, 255, 255, 0.05)"};
            border: 1px solid ${this.activeMode === "points" ? "rgba(255, 255, 255, 0.35)" : "rgba(255, 255, 255, 0.12)"};
            color: #fff;
            border-radius: 4px;
            font-size: 11.5px;
            font-weight: 600;
            cursor: pointer;
        `;
        btnPoints.onclick = () => {
            this.activeMode = "points";
            this.updateSidebarContent();
        };

        modeRow.appendChild(btnDraw);
        modeRow.appendChild(btnPoints);
        container.appendChild(modeRow);

        // Shape Presets
        const shapeLabel = document.createElement("div");
        shapeLabel.textContent = "FORMAS PREDEFINIDAS";
        shapeLabel.style.cssText = "font-size: 10.5px; font-weight: 700; color: #888; letter-spacing: 0.5px; margin-top: 4px;";
        container.appendChild(shapeLabel);

        const shapesGrid = document.createElement("div");
        shapesGrid.style.cssText = "display: grid; grid-template-columns: 1fr 1fr; gap: 6px;";

        const presets = [
            { id: "gp", label: "🏎️ Circuito GP" },
            { id: "oval", label: "🔄 Óvalo" },
            { id: "figure8", label: "♾️ Figura en 8" },
            { id: "rounded_rect", label: "📐 Rectángulo" },
            { id: "s_curve", label: "〰️ Curva S" },
            { id: "circle", label: "🟢 Círculo" },
            { id: "straight", label: "🛣️ Recta / Calle" }
        ];

        presets.forEach(p => {
            const btn = document.createElement("button");
            btn.textContent = p.label;
            btn.style.cssText = `
                padding: 6px 8px;
                background: #282828;
                border: 1px solid #444;
                color: #ddd;
                border-radius: 4px;
                font-size: 11px;
                cursor: pointer;
                text-align: left;
                transition: all 0.15s;
            `;
            btn.onmouseenter = () => btn.style.background = "#383838";
            btn.onmouseleave = () => btn.style.background = "#282828";
            btn.onclick = () => {
                this.pushHistory();
                this.settings.points = createPresetShape(p.id);
                this.settings.loops = [];
                this.settings.banks = [];
                this.settings.jumps = [];
                this.settings.crossingOrderReversed = false;
                this.settings.bridgeCustomHeights = [];
                this.settings.closed = (p.id !== "s_curve" && p.id !== "straight");
                this.selectedPointIndex = -1;
                this.syncToRoadObject();
                this.draw2D();
                this.drawProfile();
            };
            shapesGrid.appendChild(btn);
        });
        container.appendChild(shapesGrid);

        // Circuit Settings Options
        const optLabel = document.createElement("div");
        optLabel.textContent = "OPCIONES DE TRAZADO";
        optLabel.style.cssText = "font-size: 10.5px; font-weight: 700; color: #888; letter-spacing: 0.5px; margin-top: 6px;";
        container.appendChild(optLabel);

        // Closed Circuit Checkbox
        const closedRow = this.createCheckbox(
            "Cerrar Bucle de Circuito",
            this.settings.closed,
            (val) => {
                this.pushHistory();
                this.settings.closed = val;
                if (val && this.settings.autoCloseLoop && this.settings.points.length >= 2) {
                    const p0 = this.settings.points[0];
                    const p1 = this.settings.points[this.settings.points.length - 1];
                    const gap = Math.hypot(p0.x - p1.x, p0.z - p1.z);
                    if (gap > Math.max(this.settings.width * 2, 8)) {
                        const plan = planFreehandRoad(this.settings.points, this.settings);
                        if (plan.ok) {
                            this.settings = plan.settings;
                        }
                    }
                }
                this.syncToRoadObject();
                this.draw2D();
                this.updateSidebarContent();
            }
        );
        container.appendChild(closedRow);

        if (this.settings.closed) {
            const closeSubPanel = document.createElement("div");
            closeSubPanel.style.cssText = `
                margin-left: 10px;
                padding: 8px 10px;
                background: rgba(255, 255, 255, 0.03);
                border-left: 2px solid #22c55e;
                border-radius: 0 6px 6px 0;
                display: flex;
                flex-direction: column;
                gap: 6px;
            `;
            const autoCloseRow = this.createCheckbox(
                "Auto-cerrar aunque esté lejos del origen",
                Boolean(this.settings.autoCloseLoop),
                (val) => {
                    this.settings.autoCloseLoop = val;
                    if (this.currentRoad) {
                        this.currentRoad.roadSettings.autoCloseLoop = val;
                        this.currentRoad.userData.roadSettings = this.currentRoad.roadSettings;
                    }
                    if (this.lastValidSettings) {
                        this.lastValidSettings.autoCloseLoop = val;
                    }
                    this.draw2D();
                }
            );
            closeSubPanel.appendChild(autoCloseRow);

            const autoCloseHint = document.createElement("div");
            autoCloseHint.style.cssText = "font-size: 10.5px; color: #94a3b8; line-height: 1.35;";
            autoCloseHint.textContent = "Completa con lógica el tramo faltante si sueltas lejos del inicio.";
            closeSubPanel.appendChild(autoCloseHint);
            container.appendChild(closeSubPanel);
        }

        const smoothingHint = document.createElement("div");
        smoothingHint.style.cssText = "color:#b8d7ca;font-size:12px;line-height:1.5;";
        smoothingHint.textContent = "Suavizado automático y enderezado si el trazo tiembla o zigzaguea. En cada cruce, el tramo dibujado después pasa por arriba.";
        container.appendChild(smoothingHint);
    }

    private renderSizeTab(container: HTMLElement) {
        const title = document.createElement("div");
        title.textContent = "ANCHO Y ESCALA";
        title.style.cssText = "font-size: 10.5px; font-weight: 700; color: #888; letter-spacing: 0.5px;";
        container.appendChild(title);

        // Road Width
        const widthRow = this.createSlider(
            "Ancho de Calzada (metros)",
            this.settings.width,
            4,
            32,
            1,
            (val) => {
                this.pushHistory();
                this.settings.width = val;
                this.syncToRoadObject();
                this.draw2D();
            },
            "m"
        );
        container.appendChild(widthRow);

        // Subdivision Resolution
        const resRow = this.createSlider(
            "Resolución de Malla (metros por segmento)",
            this.settings.resolution,
            0.5,
            4.0,
            0.25,
            (val) => {
                this.settings.resolution = val;
                this.syncToRoadObject();
            },
            "m"
        );
        container.appendChild(resRow);

        // Scale Quick Buttons
        const scaleLabel = document.createElement("div");
        scaleLabel.textContent = "ESCALA GLOBAL";
        scaleLabel.style.cssText = "font-size: 10.5px; font-weight: 700; color: #888; letter-spacing: 0.5px; margin-top: 6px;";
        container.appendChild(scaleLabel);

        const scaleRow = document.createElement("div");
        scaleRow.style.cssText = "display: flex; gap: 6px;";

        const scaleFactors = [
            { label: "-20%", f: 0.8 },
            { label: "-10%", f: 0.9 },
            { label: "+10%", f: 1.1 },
            { label: "+20%", f: 1.2 }
        ];

        scaleFactors.forEach(sf => {
            const btn = document.createElement("button");
            btn.textContent = sf.label;
            btn.style.cssText = `
                flex: 1; padding: 6px;
                background: #282828;
                border: 1px solid #444;
                color: #ddd; border-radius: 4px; font-size: 11px; cursor: pointer;
            `;
            btn.onclick = () => {
                this.pushHistory();
                const center = calculatePointsCenter(this.settings.points);
                this.settings.points.forEach(p => {
                    p.x = center.x + (p.x - center.x) * sf.f;
                    p.z = center.z + (p.z - center.z) * sf.f;
                });
                this.syncToRoadObject();
                this.draw2D();
            };
            scaleRow.appendChild(btn);
        });
        container.appendChild(scaleRow);

        // Curb Thickness
        const curbRow = this.createSlider(
            "Espesor de Borde 3D (Curb)",
            this.settings.curbHeight,
            0.05,
            0.6,
            0.05,
            (val) => {
                this.settings.curbHeight = val;
                this.syncToRoadObject();
            },
            "m"
        );
        container.appendChild(curbRow);
    }

    public async refreshCustomTextures() {
        try {
            if (this.game?.objectInspector?.customTextureAssets?.length) {
                this.customTextureAssets = this.game.objectInspector.customTextureAssets;
            } else {
                this.customTextureAssets = await listAssets("mine", "TEXTURE");
                if (this.game?.objectInspector) {
                    this.game.objectInspector.customTextureAssets = this.customTextureAssets;
                }
            }
        } catch (err) {
            this.customTextureAssets = [];
            console.warn("No se pudieron cargar las texturas", err);
        }
        if (this.activeTab === "curves") {
            this.updateSidebarContent();
        }
    }

    public updateTextureSetting(key: string, value: any) {
        if (!this.settings.textureSettings) {
            this.settings.textureSettings = normalizeTextureSettings(null);
        }
        (this.settings.textureSettings as any)[key] = value;
        if (this.currentRoad) {
            this.currentRoad.setCustomTexture(
                this.settings.texturePath || null,
                this.settings.textureAssetId || null,
                this.settings.textureSettings
            );
        }
        this.syncToRoadObject();
        this.draw2D();
    }

    private renderStructuresPanel(container: HTMLElement) {
        const panel = document.createElement("details");
        panel.open = Boolean(this.settings.structures);
        panel.style.cssText = "padding:10px;background:#222;border:1px solid #444;border-radius:6px;font-size:12px;";
        const title = document.createElement("summary");
        title.textContent = "Pasos a desnivel y túneles";
        panel.appendChild(title);
        container.appendChild(panel);

        const measurement = document.createElement("div");
        measurement.style.cssText = "margin-top:8px;color:#b9c8c8;";
        const showMeasurements = () => {
            const samples = this.currentRoad?.userData.roadGroundProfile || [];
            const heights = samples.flatMap(sample => [sample.left, sample.right]).filter(value => value !== null);
            const missing = samples.length - samples.filter(sample => sample.left !== null && sample.right !== null).length;
            measurement.textContent = heights.length
                ? `Altura sobre el suelo: ${Math.min(...heights).toFixed(1)} a ${Math.max(...heights).toFixed(1)} m${missing ? " · Hay tramos sin suelo bajo los bordes" : ""}.`
                : samples.length ? "No hay suelo del mapa bajo esta carretera." : "";
        };
        showMeasurements();
        panel.appendChild(measurement);

        const update = (patch) => {
            this.pushHistory();
            this.settings.structures = { ...defaultRoadStructures, ...this.settings.structures, ...patch };
            if (this.syncToRoadObject()) this.pushHistory();
            showMeasurements();
        };
        const select = (label, options, value, onChange) => {
            const row = document.createElement("label");
            row.style.cssText = "display:grid;gap:3px;margin:8px 0;";
            row.append(document.createTextNode(label));
            const input = document.createElement("select");
            input.style.cssText = "background:#292929;color:white;padding:5px;min-width:0;width:100%;";
            for (const [key, text] of options) input.add(new Option(text, key));
            input.value = value || "";
            input.onchange = () => onChange(input.value);
            row.appendChild(input);
            panel.appendChild(row);
            return input;
        };
        const settings = { ...defaultRoadStructures, ...this.settings.structures };
        const automatic = document.createElement("button");
        automatic.type = "button";
        automatic.textContent = "Agregar paso a desnivel automático";
        automatic.style.cssText = "margin-top:8px;background:#343434;color:white;border:1px solid #555;border-radius:4px;padding:6px;cursor:pointer;";
        automatic.onclick = () => {
            update({ support: "round", approach: "fill", deck: "bent", tunnel: "arch", barriers: true });
            this.updateSidebarContent();
        };
        panel.appendChild(automatic);
        if (this.game?.proceduralTerrain?.settings.enabled) {
            const lift = document.createElement("button");
            lift.type = "button";
            lift.style.cssText = automatic.style.cssText;
            lift.textContent = "Elevar pista a 1 m sobre el relieve";
            lift.title = "Sube toda la pista conservando sus pendientes. Mide el centro y los bordes.";
            lift.onclick = () => {
                const road = this.currentRoad;
                if (!road || !this.syncToRoadObject()) return;
                road.updateWorldMatrix(true, false);
                const vertices = road.geometry.getAttribute("position");
                const left = new THREE.Vector3(), right = new THREE.Vector3();
                let delta = -Infinity;
                for (let i = 2; i + 1 < (road.geometry.userData.roadRings ?? vertices.count / 4) * 4; i += 4) {
                    left.fromBufferAttribute(vertices, i).applyMatrix4(road.matrixWorld);
                    right.fromBufferAttribute(vertices, i + 1).applyMatrix4(road.matrixWorld);
                    for (const t of [0, 0.18, 0.5, 0.82, 1]) {
                        const p = left.clone().lerp(right, t);
                        const y = this.game.proceduralTerrain.surfaceHeight(p.x, p.z);
                        if (y != null) delta = Math.max(delta, y + 1 - p.y);
                    }
                }
                if (!Number.isFinite(delta)) {
                    measurement.textContent = "La pista está fuera de los límites del terreno.";
                    return;
                }
                if (delta > 0.001) this.updatePositionFromUI("y", road.position.y + delta);
                showMeasurements();
                this.draw2D();
            };
            panel.appendChild(lift);
        }

        const styles = [
            ["none", "Sin soporte"], ["fill", "Terraplén inclinado"], ["wall", "Muro de contención"],
            ["square", "Pilar cuadrado"], ["round", "Pilar circular"], ["bent", "Doble pilar"]
        ];
        select("Soportes del resto de la carretera", styles, settings.support, support => update({ support }));
        select("Soportes de rampas de cruce", styles, settings.approach, approach => update({ approach }));
        select("Soportes del tablero de cruce", styles, settings.deck, deck => update({ deck }));
        select("Túnel automático del tramo inferior", [
            ["none", "Sin cubierta"], ["arch", "Bóveda"], ["box", "Cajón rectangular"]
        ], settings.tunnel, tunnel => update({ tunnel }));
        panel.appendChild(this.createCheckbox("Pretiles en tramos elevados", settings.barriers, barriers => update({ barriers })));
        panel.appendChild(this.createSlider("Separación entre pilares", settings.spacing, 4, 30, 1,
            spacing => update({ spacing }), "m"));

        const finishes = [["concrete", "Hormigón"], ["stone", "Piedra"], ["earth", "Tierra compactada"], ["steel", "Acero"]];
        for (const [part, label] of [["support", "Apoyos"], ["tunnel", "Túnel"], ["barrier", "Pretiles"]]) {
            const surfaceKey = part + "Surface", textureKey = part + "Texture";
            select("Acabado · " + label, finishes, settings[surfaceKey], surface => update({ [surfaceKey]: surface }));
            const assets = this.customTextureAssets.filter(asset => asset.fileUrl);
            const textures = [["", "Usar acabado integrado"], ...assets.map(asset => [asset.fileUrl, asset.name || "Textura"])];
            if (settings[textureKey] && !assets.some(asset => asset.fileUrl === settings[textureKey])) textures.push([settings[textureKey], "Textura guardada"]);
            const textureSelect = select("Textura · " + label, textures, settings[textureKey], url => update({ [textureKey]: url || undefined }));
            const file = document.createElement("input");
            file.type = "file";
            file.accept = "image/*";
            file.setAttribute("aria-label", "Subir textura para " + label.toLowerCase());
            file.style.cssText = "display:block;width:100%;font-size:11px;";
            const status = document.createElement("span");
            status.setAttribute("role", "status");
            file.onchange = async () => {
                const image = file.files?.[0];
                if (!image) return;
                const road = this.currentRoad;
                file.disabled = true;
                status.textContent = "Subiendo textura…";
                try {
                    const asset = await uploadAsset(image, { kind: "TEXTURE", visibility: "UNLISTED", name: image.name });
                    this.customTextureAssets = [asset, ...this.customTextureAssets.filter(item => item.id !== asset.id)];
                    if (this.isVisible && this.currentRoad === road && panel.isConnected) {
                        textureSelect.add(new Option(asset.name || image.name, asset.fileUrl));
                        textureSelect.value = asset.fileUrl;
                        update({ [textureKey]: asset.fileUrl });
                    }
                    status.textContent = "";
                } catch {
                    status.textContent = "No se pudo subir la textura.";
                } finally {
                    file.disabled = false;
                    file.value = "";
                }
            };
            panel.append(file, status);
        }
    }

    private renderCurvesTab(container: HTMLElement) {
        const title = document.createElement("div");
        title.textContent = "TEXTURAS Y ACABADOS";
        title.style.cssText = "font-size: 10.5px; font-weight: 700; color: #888; letter-spacing: 0.5px;";
        container.appendChild(title);
        this.renderStructuresPanel(container);

        // 1. Base Color of Road (CALZADA)
        const colorLabel = document.createElement("div");
        colorLabel.textContent = "COLOR BASE DE CALZADA";
        colorLabel.style.cssText = "font-size: 10.5px; font-weight: 700; color: #888; letter-spacing: 0.5px; margin-top: 4px;";
        container.appendChild(colorLabel);

        const colorRow = document.createElement("div");
        colorRow.style.cssText = "display: flex; align-items: center; gap: 8px; flex-wrap: wrap;";

        const hasBase = Boolean(this.settings.asphaltColor && this.settings.asphaltColor !== "none" && this.settings.asphaltColor.trim() !== "");

        const colorPicker = document.createElement("input");
        colorPicker.type = "color";
        colorPicker.value = hasBase ? this.settings.asphaltColor! : "#1c1d22";
        colorPicker.style.cssText = `
            width: 38px; height: 32px; border: 1px solid #444; border-radius: 4px;
            background: transparent; cursor: pointer; padding: 0;
        `;

        const colorHex = document.createElement("span");
        colorHex.textContent = hasBase ? this.settings.asphaltColor!.toUpperCase() : "SIN COLOR";
        colorHex.style.cssText = "font-size: 11.5px; color: #cbd5e1; font-family: monospace; min-width: 60px;";

        const applyColor = (hex: string | null) => {
            this.settings.asphaltColor = hex;
            if (hex) {
                colorPicker.value = hex;
                colorHex.textContent = hex.toUpperCase();
            } else {
                colorPicker.value = "#1c1d22";
                colorHex.textContent = "SIN COLOR";
            }
            if (this.currentRoad) {
                this.currentRoad.roadSettings.asphaltColor = hex;
                this.currentRoad.userData.color = hex;
                this.currentRoad.refreshTexture();
            }
            this.syncToRoadObject();
            this.draw2D();
            this.updateSidebarContent();
        };

        colorPicker.oninput = () => applyColor(colorPicker.value);
        colorPicker.onchange = () => applyColor(colorPicker.value);

        colorRow.appendChild(colorPicker);
        colorRow.appendChild(colorHex);

        // "Sin color base" Button
        const btnNoColor = document.createElement("button");
        btnNoColor.textContent = "✕ Sin color base";
        btnNoColor.title = "Desactiva el tinte: muestra la textura en sus colores originales o asfalto estándar neutro";
        btnNoColor.style.cssText = `
            padding: 5px 9px;
            font-size: 10.5px;
            font-weight: 600;
            cursor: pointer;
            border-radius: 4px;
            background: ${!hasBase ? "rgba(255, 255, 255, 0.22)" : "rgba(255, 255, 255, 0.05)"};
            border: 1px solid ${!hasBase ? "#ffffff" : "rgba(255, 255, 255, 0.15)"};
            color: ${!hasBase ? "#ffffff" : "#cbd5e1"};
            transition: all 0.15s;
        `;
        btnNoColor.onmouseenter = () => {
            if (hasBase) btnNoColor.style.background = "rgba(255, 255, 255, 0.12)";
        };
        btnNoColor.onmouseleave = () => {
            if (hasBase) btnNoColor.style.background = "rgba(255, 255, 255, 0.05)";
        };
        btnNoColor.onclick = () => applyColor(null);
        colorRow.appendChild(btnNoColor);

        // Quick Swatches
        const swatchesContainer = document.createElement("div");
        swatchesContainer.style.cssText = "display: flex; gap: 4px; align-items: center; width: 100%; margin-top: 4px;";
        const palette = ["#1b1c20", "#2c303b", "#475569", "#dc2626", "#d97706", "#16a34a", "#2563eb", "#ffffff"];
        palette.forEach(hex => {
            const swatch = document.createElement("div");
            swatch.title = hex;
            swatch.style.cssText = `
                width: 18px; height: 18px; border-radius: 3px; background: ${hex};
                border: 1px solid ${this.settings.asphaltColor === hex ? "#fff" : "#555"};
                cursor: pointer; transition: transform 0.1s;
            `;
            swatch.onmouseenter = () => swatch.style.transform = "scale(1.2)";
            swatch.onmouseleave = () => swatch.style.transform = "scale(1.0)";
            swatch.onclick = () => applyColor(hex);
            swatchesContainer.appendChild(swatch);
        });
        colorRow.appendChild(swatchesContainer);
        container.appendChild(colorRow);

        // 2. Preset Textures Grid
        const texLabel = document.createElement("div");
        texLabel.textContent = "TEXTURAS";
        texLabel.style.cssText = "font-size: 10.5px; font-weight: 700; color: #888; margin-top: 10px;";
        container.appendChild(texLabel);

        const texGrid = document.createElement("div");
        texGrid.style.cssText = "display: grid; grid-template-columns: repeat(3, 1fr); gap: 6px; margin-bottom: 6px;";

        const builtInTextures = [
            { name: "Ninguna", path: null, color: this.settings.asphaltColor || "#1c1d22" },
            { name: "Ladrillo", path: "/assets/textures/obj/brick.png" },
            { name: "Concreto", path: "/assets/textures/obj/concrete.png" },
            { name: "Madera", path: "/assets/textures/obj/wood.png" },
            { name: "Hierro", path: "/assets/textures/obj/hierro.png" }
        ];

        builtInTextures.forEach(tex => {
            const t = document.createElement("div");
            t.title = tex.name;
            const isSelected = (!this.settings.texturePath && !tex.path) || (this.settings.texturePath === tex.path);
            t.style.cssText = `
                aspect-ratio: 1; border: ${isSelected ? "2px solid #ffffff" : "1px solid #444"};
                cursor: pointer; border-radius: 4px;
                background-color: ${tex.color || "#222"};
                background-size: cover; background-position: center;
                box-shadow: ${isSelected ? "0 0 8px rgba(255, 255, 255, 0.4)" : "none"};
                transition: all 0.15s;
                position: relative;
                display: flex; align-items: flex-end; justify-content: center;
            `;
            if (tex.path) {
                t.style.backgroundImage = `url(${tex.path})`;
            }

            const labelTag = document.createElement("div");
            labelTag.textContent = tex.name;
            labelTag.style.cssText = `
                font-size: 9.5px; color: #eee; background: rgba(0,0,0,0.65);
                width: 100%; text-align: center; padding: 2px 0; border-radius: 0 0 3px 3px;
                backdrop-filter: blur(2px);
            `;
            t.appendChild(labelTag);

            t.onclick = () => {
                this.settings.texturePath = tex.path;
                this.settings.textureAssetId = null;
                if (this.currentRoad) {
                    this.currentRoad.setCustomTexture(tex.path, null, this.settings.textureSettings);
                }
                this.updateSidebarContent();
                this.draw2D();
            };
            texGrid.appendChild(t);
        });
        container.appendChild(texGrid);

        // 3. Uploaded Textures Grid
        const uploadedLabel = document.createElement("div");
        uploadedLabel.textContent = "Texturas subidas";
        uploadedLabel.style.cssText = "font-size: 11px; color: #999; margin: 8px 0 4px;";
        container.appendChild(uploadedLabel);

        const customGrid = document.createElement("div");
        customGrid.style.cssText = "display: grid; grid-template-columns: repeat(3, 1fr); gap: 6px; margin-bottom: 8px; min-height: 32px;";

        const customAssets = this.customTextureAssets || this.game?.objectInspector?.customTextureAssets || [];
        if (!customAssets.length) {
            const empty = document.createElement("div");
            empty.textContent = "Sin texturas subidas.";
            empty.style.cssText = "grid-column: 1 / -1; color: #777; font-size: 11px; padding: 6px 0;";
            customGrid.appendChild(empty);
        } else {
            customAssets.forEach(asset => {
                const t = document.createElement("div");
                t.title = asset.name || "Textura subida";
                const isSelected = (this.settings.texturePath === asset.fileUrl);
                t.style.cssText = `
                    aspect-ratio: 1; border: ${isSelected ? "2px solid #ffffff" : "1px solid #444"};
                    cursor: pointer; border-radius: 4px;
                    background-image: url(${asset.fileUrl});
                    background-size: cover; background-position: center; image-rendering: pixelated;
                    box-shadow: ${isSelected ? "0 0 8px rgba(255, 255, 255, 0.4)" : "none"};
                    transition: all 0.15s;
                `;
                t.onclick = () => {
                    this.settings.texturePath = asset.fileUrl;
                    this.settings.textureAssetId = asset.id;
                    if (this.currentRoad) {
                        this.currentRoad.setCustomTexture(asset.fileUrl, asset.id, this.settings.textureSettings);
                    }
                    this.updateSidebarContent();
                    this.draw2D();
                };
                customGrid.appendChild(t);
            });
        }
        container.appendChild(customGrid);

        // 4. "Cargar Textura..." Button
        const uploadBtn = document.createElement("button");
        uploadBtn.textContent = "Cargar Textura...";
        uploadBtn.style.cssText = `
            width: 100%; padding: 7px; cursor: pointer; background: #333; color: white;
            border: 1px solid #555; border-radius: 4px; font-size: 11.5px; font-weight: 600;
            transition: all 0.15s;
        `;
        uploadBtn.onmouseenter = () => uploadBtn.style.background = "#444";
        uploadBtn.onmouseleave = () => uploadBtn.style.background = "#333";

        const fileInput = document.createElement("input");
        fileInput.type = "file";
        fileInput.accept = "image/*";
        fileInput.style.display = "none";
        fileInput.onchange = async (e: any) => {
            const file = e.target?.files?.[0];
            if (file) {
                const originalText = uploadBtn.textContent;
                uploadBtn.textContent = "Subiendo...";
                uploadBtn.disabled = true;
                try {
                    const asset = await uploadAsset(file, {
                        kind: "TEXTURE",
                        visibility: "UNLISTED",
                        name: file.name,
                        metadata: { source: "road-track-editor" }
                    });
                    this.settings.texturePath = asset.fileUrl;
                    this.settings.textureAssetId = asset.id;
                    if (this.currentRoad) {
                        this.currentRoad.setCustomTexture(asset.fileUrl, asset.id, this.settings.textureSettings);
                    }
                    this.customTextureAssets = [asset, ...(this.customTextureAssets || []).filter(item => item.id !== asset.id)];
                    if (this.game?.objectInspector) {
                        this.game.objectInspector.customTextureAssets = this.customTextureAssets;
                    }
                    uploadBtn.textContent = "Textura cargada";
                    this.updateSidebarContent();
                    this.draw2D();
                } catch (err: any) {
                    console.error("No se pudo subir la textura", err);
                    alert(err instanceof Error ? err.message : "No se pudo subir la textura");
                    uploadBtn.textContent = originalText;
                } finally {
                    uploadBtn.disabled = false;
                    fileInput.value = "";
                }
            }
        };
        uploadBtn.onclick = () => fileInput.click();

        container.appendChild(fileInput);
        container.appendChild(uploadBtn);

        // 5. Full Settings Panel (Matching screenshot media_1794443611776_4d933a01.png)
        const texSettings = normalizeTextureSettings(this.settings.textureSettings);
        const settingsPanel = document.createElement("div");
        settingsPanel.style.cssText = `
            display: flex; flex-direction: column; gap: 8px; margin-top: 10px;
            background: rgba(255, 255, 255, 0.04); border: 1px solid #333;
            border-radius: 6px; padding: 8px;
        `;

        // Modo dropdown
        const modeRow = document.createElement("div");
        modeRow.style.cssText = "display: flex; align-items: center; justify-content: space-between; gap: 8px;";
        const modeLabel = document.createElement("span");
        modeLabel.textContent = "Modo";
        modeLabel.style.cssText = "font-size: 11px; color: #aaa;";
        const modeSelect = document.createElement("select");
        modeSelect.style.cssText = "width: 140px; background: #222; color: white; border: 1px solid #444; border-radius: 4px; padding: 4px; font-size: 11px;";
        modeSelect.innerHTML = `
            <option value="auto">Repetir por tamaño</option>
            <option value="stretch">Estirar por cara</option>
        `;
        modeSelect.value = texSettings.fitMode;
        modeSelect.onchange = (e: any) => this.updateTextureSetting("fitMode", e.target.value);
        modeRow.appendChild(modeLabel);
        modeRow.appendChild(modeSelect);
        settingsPanel.appendChild(modeRow);

        // Grid 2 columns for numeric fields
        const settingsGrid = document.createElement("div");
        settingsGrid.style.cssText = "display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 6px;";

        const makeTextureInput = (key: string, label: string, step: number, min: number | null = null) => {
            const wrap = document.createElement("label");
            wrap.style.cssText = "display: flex; flex-direction: column; gap: 3px; color: #aaa; font-size: 10px;";
            const input = document.createElement("input");
            input.type = "number";
            input.step = String(step);
            if (min !== null) input.min = String(min);
            input.style.cssText = "width: 100%; box-sizing: border-box; background: #222; color: white; border: 1px solid #444; border-radius: 4px; padding: 4px; font-size: 11px;";
            input.value = String((texSettings as any)[key] ?? 0);
            input.onchange = (e: any) => {
                const val = parseFloat(e.target.value);
                if (!isNaN(val)) this.updateTextureSetting(key, val);
            };
            wrap.textContent = label;
            wrap.appendChild(input);
            return wrap;
        };

        settingsGrid.appendChild(makeTextureInput("tileSize", "Baldosa", 0.25, 0.1));
        settingsGrid.appendChild(makeTextureInput("repeatX", "Repetir U", 0.25, 0.05));
        settingsGrid.appendChild(makeTextureInput("repeatY", "Repetir V", 0.25, 0.05));
        settingsGrid.appendChild(makeTextureInput("rotation", "Rotación", 5));
        settingsGrid.appendChild(makeTextureInput("globalRotation", "Rotación Global", 5));
        settingsGrid.appendChild(makeTextureInput("offsetX", "Mover U", 0.05));
        settingsGrid.appendChild(makeTextureInput("offsetY", "Mover V", 0.05));
        settingsPanel.appendChild(settingsGrid);

        // Variar patrón por bloque checkbox
        const patternRow = document.createElement("label");
        patternRow.style.cssText = "display: flex; align-items: center; justify-content: space-between; gap: 8px; color: #ddd; font-size: 11px; cursor: pointer;";
        const patternText = document.createElement("span");
        patternText.textContent = "Variar patrón por bloque";
        const patternChk = document.createElement("input");
        patternChk.type = "checkbox";
        patternChk.checked = Boolean(texSettings.patternVariation);
        patternChk.onchange = (e: any) => this.updateTextureSetting("patternVariation", e.target.checked);
        patternRow.appendChild(patternText);
        patternRow.appendChild(patternChk);
        settingsPanel.appendChild(patternRow);

        container.appendChild(settingsPanel);

        // 6. White Border Lines, Center Line & Finish Line Section
        const linesTitle = document.createElement("div");
        linesTitle.textContent = "LÍNEAS, BORDES Y META";
        linesTitle.style.cssText = "font-size: 10.5px; font-weight: 700; color: #888; letter-spacing: 0.5px; margin-top: 12px;";
        container.appendChild(linesTitle);

        const lwRow = this.createSlider(
            "Grosor de Línea Blanca",
            Math.round(this.settings.whiteLineWidth * 1000),
            15,
            70,
            5,
            (val) => {
                this.settings.whiteLineWidth = val / 1000;
                this.syncToRoadObject();
                this.draw2D();
            }
        );
        container.appendChild(lwRow);

        const insetRow = this.createSlider(
            "Margen de Línea al Borde",
            Math.round(this.settings.whiteLineInset * 1000),
            20,
            150,
            5,
            (val) => {
                this.settings.whiteLineInset = val / 1000;
                this.syncToRoadObject();
                this.draw2D();
            }
        );
        container.appendChild(insetRow);

        // Center line toggle
        const centerLineRow = this.createCheckbox(
            "Línea Central Discontinua",
            Boolean(this.settings.hasCenterLine),
            (val) => {
                this.settings.hasCenterLine = val;
                this.syncToRoadObject();
                this.draw2D();
                this.updateSidebarContent();
            }
        );
        container.appendChild(centerLineRow);

        // Sub-controls if center line is active
        if (this.settings.hasCenterLine) {
            const centerSubPanel = document.createElement("div");
            centerSubPanel.style.cssText = `
                margin-left: 10px;
                padding: 8px 10px;
                background: rgba(255, 255, 255, 0.03);
                border-left: 2px solid #3b82f6;
                border-radius: 0 6px 6px 0;
                display: flex;
                flex-direction: column;
                gap: 8px;
            `;

            // Dash Length
            const dashRow = this.createSlider(
                "Largo del Trazo (Dash)",
                this.settings.centerLineDashLength ?? 60,
                10,
                250,
                5,
                (val) => {
                    this.settings.centerLineDashLength = val;
                    this.syncToRoadObject();
                    this.draw2D();
                }
            );
            centerSubPanel.appendChild(dashRow);

            // Gap Length (0 = Continuous Line)
            const gapRow = this.createSlider(
                "Espaciado entre Trazos (Gap)",
                this.settings.centerLineGapLength ?? 45,
                0,
                200,
                5,
                (val) => {
                    this.settings.centerLineGapLength = val;
                    this.syncToRoadObject();
                    this.draw2D();
                }
            );
            centerSubPanel.appendChild(gapRow);

            // Width multiplier
            const widthRow = this.createSlider(
                "Grosor de Línea Central (%)",
                Math.round((this.settings.centerLineWidth ?? 0.55) * 100),
                10,
                250,
                5,
                (val) => {
                    this.settings.centerLineWidth = val / 100;
                    this.syncToRoadObject();
                    this.draw2D();
                },
                "%"
            );
            centerSubPanel.appendChild(widthRow);

            // Center Line Color
            const clColorLabel = document.createElement("div");
            clColorLabel.textContent = "Color de Línea Central";
            clColorLabel.style.cssText = "font-size: 10.5px; color: #888; font-weight: 600;";
            centerSubPanel.appendChild(clColorLabel);

            const clColorRow = document.createElement("div");
            clColorRow.style.cssText = "display: flex; align-items: center; gap: 8px; flex-wrap: wrap;";

            const clColorPicker = document.createElement("input");
            clColorPicker.type = "color";
            clColorPicker.value = this.settings.centerLineColor || "#f4f6fa";
            clColorPicker.style.cssText = "width: 32px; height: 26px; border: 1px solid #444; border-radius: 4px; background: transparent; cursor: pointer; padding: 0;";

            const clApplyColor = (c: string) => {
                this.settings.centerLineColor = c;
                clColorPicker.value = c;
                this.syncToRoadObject();
                this.draw2D();
            };
            clColorPicker.oninput = () => clApplyColor(clColorPicker.value);
            clColorPicker.onchange = () => clApplyColor(clColorPicker.value);

            clColorRow.appendChild(clColorPicker);

            const clSwatches = ["#f4f6fa", "#eab308", "#f97316", "#38bdf8", "#a855f7"];
            clSwatches.forEach(sw => {
                const s = document.createElement("div");
                s.title = sw;
                s.style.cssText = `width: 18px; height: 18px; border-radius: 3px; background: ${sw}; border: 1px solid ${this.settings.centerLineColor === sw ? '#fff' : '#555'}; cursor: pointer; transition: transform 0.1s;`;
                s.onmouseenter = () => s.style.transform = "scale(1.15)";
                s.onmouseleave = () => s.style.transform = "scale(1.0)";
                s.onclick = () => clApplyColor(sw);
                clColorRow.appendChild(s);
            });

            centerSubPanel.appendChild(clColorRow);
            container.appendChild(centerSubPanel);
        }

        // Finish Line Checkbox
        const finishLineRow = this.createCheckbox(
            "🏁 Línea de Meta (Ajedrezada)",
            Boolean(this.settings.hasFinishLine),
            (val) => {
                this.settings.hasFinishLine = val;
                this.syncToRoadObject();
                this.draw2D();
                this.updateSidebarContent();
            }
        );
        container.appendChild(finishLineRow);

        // Sub-controls if finish line is active
        if (this.settings.hasFinishLine) {
            const finishSubPanel = document.createElement("div");
            finishSubPanel.style.cssText = `
                margin-left: 10px;
                padding: 8px 10px;
                background: rgba(255, 255, 255, 0.03);
                border-left: 2px solid #22c55e;
                border-radius: 0 6px 6px 0;
                display: flex;
                flex-direction: column;
                gap: 8px;
            `;

            const finishWidthRow = this.createSlider(
                "Ancho de Franja de Meta",
                this.settings.finishLineWidth ?? 1.4,
                0.6,
                4.0,
                0.1,
                (val) => {
                    this.settings.finishLineWidth = val;
                    this.syncToRoadObject();
                    this.draw2D();
                },
                "m"
            );
            finishSubPanel.appendChild(finishWidthRow);

            const finishPosRow = this.createSlider(
                "Posición en la Pista (%)",
                Math.round((this.settings.finishLineDistanceNorm ?? 0.0) * 100),
                0,
                100,
                1,
                (val) => {
                    this.settings.finishLineDistanceNorm = val / 100;
                    this.syncToRoadObject();
                    this.draw2D();
                },
                "%"
            );
            finishSubPanel.appendChild(finishPosRow);

            container.appendChild(finishSubPanel);
        }
    }

    private renderTransformTab(container: HTMLElement) {
        const hint = document.createElement("p");
        hint.style.cssText = "margin:0;color:#bfc6cc;font-size:12px;line-height:1.45;";
        hint.textContent = "Arrastra la calzada o la cruz azul para moverla. Arrastra el círculo amarillo para girarla.";
        container.append(hint);

        // ── 1. POSICIÓN Section (matching ObjectInspector dark aesthetic) ────
        const posSection = document.createElement("div");
        posSection.style.cssText = `
            border: 1px solid #33363f;
            padding: 10px 12px;
            border-radius: 8px;
            background: rgba(255, 255, 255, 0.04);
            margin-bottom: 12px;
        `;
        const posTitle = document.createElement("div");
        posTitle.textContent = "POSICIÓN";
        posTitle.style.cssText = "font-size: 11.5px; color: #a1a1aa; margin-bottom: 8px; font-weight: 700; text-transform: uppercase; letter-spacing: 0.5px;";
        posSection.appendChild(posTitle);

        const posGrid = document.createElement("div");
        posGrid.style.cssText = "display: grid; grid-template-columns: 1fr 1fr 1fr; gap: 6px;";

        const createAxisPosCol = (axis: 'x' | 'y' | 'z', label: string, color: string) => {
            const col = document.createElement("div");
            col.style.cssText = "display: flex; flex-direction: column; gap: 3px;";

            // Header with colored tag
            const hdr = document.createElement("div");
            hdr.style.cssText = "display: flex; align-items: center; gap: 4px; margin-bottom: 2px;";
            const tag = document.createElement("span");
            tag.style.cssText = `width: 3px; height: 12px; background: ${color}; border-radius: 1px; display: inline-block;`;
            const lbl = document.createElement("span");
            lbl.textContent = label;
            lbl.style.cssText = `font-size: 11px; font-weight: 700; color: ${color};`;
            hdr.appendChild(tag);
            hdr.appendChild(lbl);

            // Input element
            const input = document.createElement("input");
            input.type = "number";
            input.step = "0.5";
            input.style.cssText = `
                width: 100%;
                box-sizing: border-box;
                background: #1c1d22;
                border: 1px solid #3a3b40;
                border-radius: 4px;
                padding: 4px 6px;
                font-size: 11.5px;
                color: #ffffff;
                font-weight: 600;
                outline: none;
            `;
            input.onchange = () => {
                const val = parseFloat(input.value);
                if (!isNaN(val)) this.updatePositionFromUI(axis, val);
            };

            if (axis === 'x') this.inputPosX = input;
            if (axis === 'y') this.inputPosY = input;
            if (axis === 'z') this.inputPosZ = input;

            // Colored underline accent
            const underline = document.createElement("div");
            underline.style.cssText = `height: 2px; width: 100%; background: ${color}; border-radius: 1px; margin: 3px 0 5px 0;`;

            // Nudge buttons (+ and -)
            const btnPlus = document.createElement("button");
            btnPlus.textContent = `+${label}`;
            btnPlus.style.cssText = `
                background: #2b2d33;
                color: #e4e4e7;
                border: 1px solid #3d4048;
                border-radius: 4px;
                padding: 4px 0;
                font-size: 10.5px;
                font-weight: 600;
                cursor: pointer;
                text-align: center;
                transition: background 0.15s;
                margin-bottom: 3px;
            `;
            btnPlus.onmouseenter = () => btnPlus.style.background = "#373a42";
            btnPlus.onmouseleave = () => btnPlus.style.background = "#2b2d33";
            btnPlus.onclick = () => this.nudgePosition(axis, 0.5);

            const btnMinus = document.createElement("button");
            btnMinus.textContent = `-${label}`;
            btnMinus.style.cssText = `
                background: #2b2d33;
                color: #e4e4e7;
                border: 1px solid #3d4048;
                border-radius: 4px;
                padding: 4px 0;
                font-size: 10.5px;
                font-weight: 600;
                cursor: pointer;
                text-align: center;
                transition: background 0.15s;
            `;
            btnMinus.onmouseenter = () => btnMinus.style.background = "#373a42";
            btnMinus.onmouseleave = () => btnMinus.style.background = "#2b2d33";
            btnMinus.onclick = () => this.nudgePosition(axis, -0.5);

            col.appendChild(hdr);
            col.appendChild(input);
            col.appendChild(underline);
            col.appendChild(btnPlus);
            col.appendChild(btnMinus);
            return col;
        };

        posGrid.appendChild(createAxisPosCol('x', 'X', '#ff4d4f'));
        posGrid.appendChild(createAxisPosCol('y', 'Y', '#22c55e'));
        posGrid.appendChild(createAxisPosCol('z', 'Z', '#3b82f6'));
        posSection.appendChild(posGrid);
        container.appendChild(posSection);

        // ── 2. ROTACIÓN (GRADOS) Section ─────────────────────────────────────
        const rotSection = document.createElement("div");
        rotSection.style.cssText = `
            border: 1px solid #33363f;
            padding: 10px 12px;
            border-radius: 8px;
            background: rgba(255, 255, 255, 0.04);
            margin-bottom: 12px;
        `;
        const rotTitle = document.createElement("div");
        rotTitle.textContent = "ROTACIÓN (GRADOS)";
        rotTitle.style.cssText = "font-size: 11.5px; color: #a1a1aa; margin-bottom: 8px; font-weight: 700; text-transform: uppercase; letter-spacing: 0.5px;";
        rotSection.appendChild(rotTitle);

        const rotGrid = document.createElement("div");
        rotGrid.style.cssText = "display: grid; grid-template-columns: 1fr 1fr 1fr; gap: 6px;";

        const createAxisRotCol = (axis: 'x' | 'y' | 'z', label: string, color: string) => {
            const col = document.createElement("div");
            col.style.cssText = "display: flex; flex-direction: column; gap: 3px;";

            const hdr = document.createElement("div");
            hdr.style.cssText = "display: flex; align-items: center; gap: 4px; margin-bottom: 2px;";
            const tag = document.createElement("span");
            tag.style.cssText = `width: 3px; height: 12px; background: ${color}; border-radius: 1px; display: inline-block;`;
            const lbl = document.createElement("span");
            lbl.textContent = label;
            lbl.style.cssText = `font-size: 11px; font-weight: 700; color: ${color};`;
            hdr.appendChild(tag);
            hdr.appendChild(lbl);

            const input = document.createElement("input");
            input.type = "number";
            input.step = "15";
            input.style.cssText = `
                width: 100%;
                box-sizing: border-box;
                background: #1c1d22;
                border: 1px solid #3a3b40;
                border-radius: 4px;
                padding: 4px 6px;
                font-size: 11.5px;
                color: #ffffff;
                font-weight: 600;
                outline: none;
            `;
            input.onchange = () => {
                const val = parseFloat(input.value);
                if (!isNaN(val)) this.updateRotationFromUI(axis, val);
            };

            if (axis === 'x') this.inputRotX = input;
            if (axis === 'y') this.inputRotY = input;
            if (axis === 'z') this.inputRotZ = input;

            const underline = document.createElement("div");
            underline.style.cssText = `height: 2px; width: 100%; background: ${color}; border-radius: 1px; margin: 3px 0 5px 0;`;

            const btnPlus = document.createElement("button");
            btnPlus.textContent = "+90°";
            btnPlus.style.cssText = `
                background: #2b2d33;
                color: #e4e4e7;
                border: 1px solid #3d4048;
                border-radius: 4px;
                padding: 4px 0;
                font-size: 10.5px;
                font-weight: 600;
                cursor: pointer;
                text-align: center;
                transition: background 0.15s;
                margin-bottom: 3px;
            `;
            btnPlus.onmouseenter = () => btnPlus.style.background = "#373a42";
            btnPlus.onmouseleave = () => btnPlus.style.background = "#2b2d33";
            btnPlus.onclick = () => this.nudgeRotation(axis, 90);

            const btnMinus = document.createElement("button");
            btnMinus.textContent = "-90°";
            btnMinus.style.cssText = `
                background: #2b2d33;
                color: #e4e4e7;
                border: 1px solid #3d4048;
                border-radius: 4px;
                padding: 4px 0;
                font-size: 10.5px;
                font-weight: 600;
                cursor: pointer;
                text-align: center;
                transition: background 0.15s;
            `;
            btnMinus.onmouseenter = () => btnMinus.style.background = "#373a42";
            btnMinus.onmouseleave = () => btnMinus.style.background = "#2b2d33";
            btnMinus.onclick = () => this.nudgeRotation(axis, -90);

            col.appendChild(hdr);
            col.appendChild(input);
            col.appendChild(underline);
            col.appendChild(btnPlus);
            col.appendChild(btnMinus);
            return col;
        };

        rotGrid.appendChild(createAxisRotCol('x', 'X°', '#ff4d4f'));
        rotGrid.appendChild(createAxisRotCol('y', 'Y°', '#22c55e'));
        rotGrid.appendChild(createAxisRotCol('z', 'Z°', '#3b82f6'));
        rotSection.appendChild(rotGrid);
        container.appendChild(rotSection);
        this.syncTransformInputs();
    }

    private renderHeightsTab(container: HTMLElement, brushing = false) {
        // ── 3. Base Elevation & Global Banking Sliders ─────────────────────────
        const titleElev = document.createElement("div");
        titleElev.textContent = "ELEVACIÓN Y PERALTE";
        titleElev.style.cssText = "font-size: 10.5px; font-weight: 700; color: #888; letter-spacing: 0.5px; margin-top: 4px;";
        container.appendChild(titleElev);

        const currentElev = this.currentRoad ? this.currentRoad.position.y : (this.settings.worldPosition?.y ?? (this.settings.elevation ?? 0.25));
        const elevRow = this.createSlider(
            "Altura Base del Suelo (Y)",
            currentElev,
            0.05,
            10.0,
            0.05,
            (val) => {
                this.updatePositionFromUI('y', val);
            },
            "m"
        );
        this.elevSliderInput = elevRow.querySelector("input");
        this.elevValSpan = elevRow.querySelector("span:last-child");
        container.appendChild(elevRow);

        const bankRow = this.createSlider(
            "Peralte Global (Inclinación en Curvas)",
            this.settings.banking,
            0,
            25,
            1,
            (val) => {
                this.settings.banking = val;
                this.syncToRoadObject();
                this.drawProfile();
                this.draw2D();
            },
            "°"
        );
        container.appendChild(bankRow);
        if (this.bankTimeline && this.settings.points.length >= 2) {
            const select = (id?: string) => {
                this.selectedBank = id;
                const item = this.settings.banks?.find(b => b.id === id);
                if (item) {
                    this.playheadNorm = (item.start + item.end) / 2;
                    this.selectedHeightPointIndex = this.selectedBridgeIndex = -1;
                }
                this.showPathMessage("");
                this.updateSidebarContent();
                this.drawProfile();
                this.draw2D();
            };
            this.bankPanel = new RoadBankPanel(this.settings, this.selectedBank, this.bankTimeline,
                (banks, id) => {
                    const created = id && !this.settings.banks?.some(b => b.id === id);
                    this.pushHistory();
                    this.settings.banks = banks;
                    if (!this.syncToRoadObject()) return;
                    this.pushHistory();
                    this.game.broadcastObjectUpdate?.(this.currentRoad);
                    select(id);
                    if (created) container.querySelector("canvas")?.scrollIntoView({ block: "center" });
                }, select, () => this.scheduleProfileScrubRedraw(), msg => this.showPathMessage(msg));
            this.bankPanel.brush = brushing;
            this.bankPanel.render(container);
        }

        // ── 4. Profile Hint ──────────────────────────────────────────────────
        const hint = document.createElement("div");
        hint.style.cssText = `
            font-size: 11px;
            color: #ccc;
            line-height: 1.45;
            background: rgba(255, 255, 255, 0.04);
            padding: 8px 10px;
            border-radius: 4px;
            border-left: 3px solid rgba(255, 255, 255, 0.4);
            margin-top: 8px;
        `;
        hint.innerHTML = "💡 <b>Perfil de Alturas:</b> Arrastra los nodos en el panel inferior para crear desniveles, pendientes y puentes a lo largo del recorrido.";
        container.appendChild(hint);

        // Sync inputs with current values
        this.syncTransformInputs();
    }

    public syncTransformInputs() {
        const posX = this.currentRoad ? this.currentRoad.position.x : (this.settings.worldPosition?.x ?? 0);
        const posY = this.currentRoad ? this.currentRoad.position.y : (this.settings.worldPosition?.y ?? (this.settings.elevation ?? 0.25));
        const posZ = this.currentRoad ? this.currentRoad.position.z : (this.settings.worldPosition?.z ?? 0);

        if (this.inputPosX) this.inputPosX.value = posX.toFixed(2);
        if (this.inputPosY) this.inputPosY.value = posY.toFixed(2);
        if (this.inputPosZ) this.inputPosZ.value = posZ.toFixed(2);

        const rotXRad = this.currentRoad ? this.currentRoad.rotation.x : (this.settings.worldRotation?.x ?? 0);
        const rotYRad = this.currentRoad ? this.currentRoad.rotation.y : (this.settings.worldRotation?.y ?? 0);
        const rotZRad = this.currentRoad ? this.currentRoad.rotation.z : (this.settings.worldRotation?.z ?? 0);

        const toDeg = 180 / Math.PI;
        if (this.inputRotX) this.inputRotX.value = (rotXRad * toDeg).toFixed(1);
        if (this.inputRotY) this.inputRotY.value = (rotYRad * toDeg).toFixed(1);
        if (this.inputRotZ) this.inputRotZ.value = (rotZRad * toDeg).toFixed(1);

        if (this.elevSliderInput) {
            this.elevSliderInput.value = posY.toString();
        }
        if (this.elevValSpan) {
            this.elevValSpan.textContent = `${posY.toFixed(2)} m`;
        }
    }

    private updatePositionFromUI(axis: 'x' | 'y' | 'z', value: number) {
        if (!Number.isFinite(value)) return;
        const position = this.currentRoad?.position || this.settings.worldPosition || { x: 0, y: this.settings.elevation ?? 0.25, z: 0 };
        this.settings.worldPosition = { x: position.x, y: position.y, z: position.z, [axis]: value };
        // Elevation is also the geometry's local Y offset; moving the object must
        // not change it, or the next rebuild would cancel the movement.
        if (this.currentRoad) {
            const { x, y, z } = this.settings.worldPosition;
            this.currentRoad.setWorldPosition(x, y, z);
            this.game?.broadcastObjectUpdate?.(this.currentRoad);
        }
        this.lastValidSettings = structuredClone(this.settings);
        this.pushHistory();
        this.syncTransformInputs();
        if (this.activeTab === "transform") this.draw2D();
    }

    private nudgePosition(axis: 'x' | 'y' | 'z', delta: number) {
        const currentVal = this.currentRoad ? this.currentRoad.position[axis] : (this.settings.worldPosition?.[axis] ?? 0);
        this.updatePositionFromUI(axis, parseFloat((currentVal + delta).toFixed(2)));
    }

    private updateRotationFromUI(axis: 'x' | 'y' | 'z', degrees: number) {
        if (!Number.isFinite(degrees)) return;
        const radians = degrees * (Math.PI / 180);
        const rotation = this.currentRoad?.rotation || this.settings.worldRotation || { x: 0, y: 0, z: 0 };
        this.settings.worldRotation = { x: rotation.x, y: rotation.y, z: rotation.z, [axis]: radians };
        if (this.currentRoad) {
            const { x, y, z } = this.settings.worldRotation;
            this.currentRoad.setWorldRotation(x, y, z);
            this.game?.broadcastObjectUpdate?.(this.currentRoad);
        }
        this.lastValidSettings = structuredClone(this.settings);
        this.pushHistory();
        this.syncTransformInputs();
        if (this.activeTab === "transform") this.draw2D();
    }

    private nudgeRotation(axis: 'x' | 'y' | 'z', deltaDeg: number) {
        const currentRad = this.currentRoad ? this.currentRoad.rotation[axis] : (this.settings.worldRotation?.[axis] ?? 0);
        const currentDeg = currentRad * (180 / Math.PI);
        this.updateRotationFromUI(axis, parseFloat((currentDeg + deltaDeg).toFixed(1)));
    }

    private buildCanvasToolbar(): HTMLElement {
        const toolbar = document.createElement("div");
        toolbar.style.cssText = `
            position: absolute;
            bottom: calc(var(--road-profile-height, 156px) + 10px);
            left: 50%;
            transform: translateX(-50%);
            background: rgba(18, 18, 18, 0.92);
            border: 1px solid rgba(255, 255, 255, 0.15);
            border-radius: 6px;
            padding: 5px 12px;
            display: flex;
            align-items: center;
            gap: 6px;
            box-shadow: 0 4px 20px rgba(0, 0, 0, 0.6);
            z-index: 10;
        `;

        // Zoom Controls
        const btnZoomOut = this.createToolbarBtn("−", () => this.adjustZoom(0.8));
        this.zoomReadout = document.createElement("span");
        this.zoomReadout.style.cssText = "font-size: 11px; font-weight: 600; color: #aaa; min-width: 40px; text-align: center;";
        this.zoomReadout.textContent = "100%";
        const btnZoomIn = this.createToolbarBtn("+", () => this.adjustZoom(1.25));

        const btnCenterZero = this.createToolbarBtn("🎯 Centro (0,0)", () => {
            this.panX = 0;
            this.panZ = 0;
            this.draw2D();
        });

        const btnFit = this.createToolbarBtn("⛶ Ajustar", () => this.fitViewToTrack());

        const sep1 = this.createToolbarSeparator();

        // Track Operations
        const btnUndo = this.createToolbarBtn("↩ Deshacer", () => this.undo());
        const btnRedo = this.createToolbarBtn("↪ Rehacer", () => this.redo());
        const btnInvert = this.createToolbarBtn("🔄 Invertir", () => this.invertDirection());
        const btnClear = this.createToolbarBtn("🗑️ Borrar", () => this.clearTrack());

        toolbar.appendChild(btnZoomOut);
        toolbar.appendChild(this.zoomReadout);
        toolbar.appendChild(btnZoomIn);
        toolbar.appendChild(btnCenterZero);
        toolbar.appendChild(btnFit);
        toolbar.appendChild(sep1);
        toolbar.appendChild(btnUndo);
        toolbar.appendChild(btnRedo);
        btnInvert.dataset.trackOnly = "";
        btnClear.dataset.trackOnly = "";
        toolbar.appendChild(btnInvert);
        toolbar.appendChild(btnClear);

        return toolbar;
    }

    private structurePanel!: HTMLElement;
    private structureBody!: HTMLElement;
    private structureDivider!: HTMLElement;
    private structureTimeline!: HTMLElement;
    private structureForm!: HTMLElement;
    private structureList!: HTMLSelectElement;
    private structureTimelineKey = "";
    private structureEditingId: string | null = null;

    private buildStructureTimeline() {
        const panel = document.createElement("section");
        this.structurePanel = panel;
        panel.hidden = this.activeTab !== "curves";
        panel.style.cssText = "flex:0 0 auto;min-width:0;";
        this.structureBody = document.createElement("div");
        this.structureBody.style.cssText = "height:82px;overflow-y:auto;";
        panel.setAttribute("aria-label", "Estructuras por tramo");
        const header = document.createElement("div");
        header.style.cssText = "display:flex;justify-content:space-between;align-items:center;font-size:11px;margin-bottom:4px;";
        const title = document.createElement("strong");
        title.textContent = "Estructuras por tramo";
        const add = document.createElement("button");
        add.type = "button";
        add.textContent = "+ Agregar tramo";
        add.onclick = () => this.editStructureSection();
        this.structureList = document.createElement("select");
        this.structureList.setAttribute("aria-label", "Tramos guardados");
        this.structureList.style.cssText = "margin-left:auto;margin-right:6px;max-width:45%;font-size:11px;color:white;background:#242830;";
        this.structureList.onchange = () => {
            if (this.structureList.value) this.editStructureSection(this.structureList.value);
        };
        header.append(title, this.structureList, add);
        this.structureTimeline = document.createElement("div");
        // The endpoints align with the horizontal scale of the height profile.
        this.structureTimeline.style.cssText = "display:grid;gap:2px;position:relative;margin:0 22px 0 38px;";
        this.structureForm = document.createElement("div");
        this.structureForm.hidden = true;
        this.structureBody.append(header, this.structureTimeline);
        panel.append(this.structureBody, this.structureForm);
        return panel;
    }

    private renderStructureTimeline(length: number) {
        if (!this.structureTimeline) return;
        const key = JSON.stringify([length, this.settings.closed, this.settings.autoBridges, this.settings.structures, this.settings.jumps, this.structureEditingId]);
        if (key === this.structureTimelineKey) return;
        this.structureTimelineKey = key;
        this.structureTimeline.replaceChildren();
        const saved = this.settings.structures?.sections || [];
        this.structureList.replaceChildren(new Option("Tramos guardados", ""));
        for (const section of saved) {
            const range = `${(section.start * length).toFixed(1)}–${(section.end * length).toFixed(1)} m`;
            const types = [
                section.support && supportLabels[section.support],
                section.tunnel && tunnelLabels[section.tunnel],
                section.barriers === undefined ? "" : section.barriers ? "Pretiles" : "Sin pretiles"
            ].filter(Boolean).join(" + ");
            this.structureList.add(new Option(`${range} · ${types}`, section.id));
        }
        this.structureList.hidden = !saved.length || length < 1;
        this.structureList.value = this.structureEditingId || "";
        if (length < 1) return;
        const spans = resolveRoadStructureSpans(this.settings, length);
        const supportColors = { none: "#242830", fill: "#6c472b", wall: "#52596b", square: "#275670", round: "#365f4e", bent: "#655083" };
        const lanes = [
            { type: "support", label: "Apoyos", name: span => supportLabels[span.support], color: span => supportColors[span.support] },
            { type: "tunnel", label: "Cubiertas", name: span => tunnelLabels[span.tunnel], color: span => span.tunnel === "arch" ? "#3d5292" : span.tunnel === "box" ? "#62417c" : "#242830" },
            { type: "barriers", label: "Pretiles", name: span => span.barriers ? "Pretiles" : "Sin pretiles", color: span => span.barriers ? "#5b5528" : "#242830" }
        ];
        for (const lane of lanes) {
            const row = document.createElement("div");
            row.setAttribute("role", "group");
            row.setAttribute("aria-label", lane.label);
            row.style.cssText = "display:flex;height:17px;min-width:0;position:relative;";
            const label = document.createElement("span");
            label.textContent = lane.label;
            label.style.cssText = "position:absolute;right:100%;padding-right:4px;font-size:8px;line-height:17px;color:#acb5c5;";
            row.appendChild(label);
            const merged = [];
            for (const span of spans) {
                const previous = merged.at(-1);
                if (span.gap) {
                    merged.push({start:span.start, end:span.end, name:"Vacío", gap:true, color:"#16171b"});
                    continue;
                }
                const id = span.overrides[lane.type];
                const name = lane.name(span);
                if (previous && previous.id === id && previous.name === name) previous.end = span.end;
                else merged.push({ start: span.start, end: span.end, id, name, color: lane.color(span) });
            }
            for (const segment of merged) {
                const button = document.createElement("button");
                button.type = "button";
                button.style.cssText = `flex:0 0 ${(segment.end - segment.start) * 100}%;box-sizing:border-box;min-width:0;padding:0 2px;overflow:hidden;white-space:nowrap;text-overflow:ellipsis;border:1px solid #141416;border-radius:3px;background:${segment.color};color:#fff;font:10px system-ui;`;
                button.textContent = segment.name;
                button.disabled = !!segment.gap;
                button.title = `${segment.name} · ${(segment.start * length).toFixed(1)}–${(segment.end * length).toFixed(1)} m`;
                button.setAttribute("aria-label", button.title);
                if (segment.id && segment.id === this.structureEditingId) button.style.outline = "1px solid #b5e3ff";
                button.onclick = () => {
                    this.playheadNorm = (segment.start + segment.end) / 2;
                    this.editStructureSection(segment.id, segment.start, segment.end);
                    this.drawProfile();
                    this.draw2D();
                };
                row.appendChild(button);
            }
            this.structureTimeline.appendChild(row);
        }
        const selected = saved.find(section => section.id === this.structureEditingId);
        if (selected) this.addStructureRangeHandles(selected, length);
    }

    private resizeGrip(label: string, target: HTMLElement, minimum: number, maximum: number) {
        const grip = document.createElement("div");
        grip.setAttribute("role", "separator");
        grip.setAttribute("aria-label", label);
        grip.setAttribute("aria-orientation", "horizontal");
        grip.tabIndex = 0;
        grip.title = label;
        grip.style.cssText = "height:8px;flex:none;cursor:ns-resize;touch-action:none;background:linear-gradient(transparent 38%,#5a6271 38%,#5a6271 63%,transparent 63%);";
        const resize = (height: number) => {
            const available = this.profileContainer.parentElement?.clientHeight || 600;
            const limit = Math.max(minimum, Math.min(maximum, available * 0.55 - 28));
            target.style.height = `${THREE.MathUtils.clamp(height, minimum, limit)}px`;
        };
        grip.onpointerdown = event => {
            if (event.button !== 0) return;
            event.preventDefault();
            grip.setPointerCapture(event.pointerId);
            const start = event.clientY;
            const height = target.offsetHeight;
            grip.onpointermove = move => resize(height + start - move.clientY);
            grip.onlostpointercapture = () => { grip.onpointermove = null; };
        };
        grip.onkeydown = event => {
            if (event.key !== "ArrowUp" && event.key !== "ArrowDown") return;
            event.preventDefault();
            resize(target.offsetHeight + (event.key === "ArrowUp" ? 10 : -10));
        };
        return grip;
    }

    private addStructureRangeHandles(section, length: number) {
        const overlay = document.createElement("div");
        overlay.style.cssText = "position:absolute;top:0;bottom:0;pointer-events:none;border:1px solid #9edbff;background:#64b5ff20;box-sizing:border-box;z-index:2;";
        const paint = (from, to) => {
            overlay.style.left = `${from * 100}%`;
            overlay.style.width = `${(to - from) * 100}%`;
        };
        paint(section.start, section.end);
        const minimum = Math.min(1, 0.25 / length);
        for (const edge of ["start", "end"]) {
            const grip = document.createElement("button");
            grip.type = "button";
            const label = edge === "start" ? "Arrastrar inicio del tramo" : "Arrastrar fin del tramo";
            grip.setAttribute("aria-label", label);
            grip.title = label;
            grip.style.cssText = `position:absolute;${edge === "start" ? "left" : "right"}:-5px;top:0;bottom:0;width:11px;padding:0;border:1px solid #bdeaff;border-radius:3px;background:#376681;color:white;pointer-events:auto;cursor:ew-resize;touch-action:none;`;
            grip.textContent = "⋮";
            const adjust = value => edge === "start"
                ? THREE.MathUtils.clamp(value, 0, section.end - minimum)
                : THREE.MathUtils.clamp(value, section.start + minimum, 1);
            const commit = value => {
                if (Math.abs(value - section[edge]) < 1e-8) return;
                this.pushHistory();
                this.settings.structures.sections = this.settings.structures.sections.map(item =>
                    item.id === section.id ? { ...item, [edge]: value } : item);
                if (this.syncToRoadObject()) this.pushHistory();
                this.editStructureSection(section.id);
                this.drawProfile();
                this.draw2D();
            };
            grip.onpointerdown = event => {
                if (event.button !== 0) return;
                event.preventDefault();
                event.stopPropagation();
                const width = this.structureTimeline.getBoundingClientRect().width;
                if (!width) return;
                grip.setPointerCapture(event.pointerId);
                const valueAt = clientX => adjust(section[edge] + (clientX - event.clientX) / width);
                grip.onpointermove = move => {
                    const value = valueAt(move.clientX);
                    paint(edge === "start" ? value : section.start, edge === "end" ? value : section.end);
                    const input = this.structureForm.querySelector(edge === "start" ? '[aria-label="Inicio (m)"]' : '[aria-label="Fin (m)"]');
                    if (input) input.value = (value * length).toFixed(2);
                };
                grip.onpointerup = up => commit(valueAt(up.clientX));
                grip.onlostpointercapture = () => {
                    grip.onpointermove = grip.onpointerup = null;
                    if (overlay.isConnected) {
                        paint(section.start, section.end);
                        const input = this.structureForm.querySelector(edge === "start" ? '[aria-label="Inicio (m)"]' : '[aria-label="Fin (m)"]');
                        if (input) input.value = (section[edge] * length).toFixed(2);
                    }
                };
            };
            grip.onkeydown = event => {
                if (event.key !== "ArrowLeft" && event.key !== "ArrowRight") return;
                event.preventDefault();
                commit(adjust(section[edge] + (event.key === "ArrowRight" ? 1 : -1) / length));
                this.structureTimeline.querySelector(`[aria-label="${label}"]`)?.focus();
            };
            overlay.appendChild(grip);
        }
        this.structureTimeline.appendChild(overlay);
    }

    private editStructureSection(id?: string, rangeStart?: number, rangeEnd?: number) {
        const length = this.getCachedCurveData()?.length || 0;
        if (length < 1) {
            this.showPathMessage("Dibuja una carretera para agregar estructuras por tramo.");
            return;
        }
        const sections = this.settings.structures?.sections || [];
        const section = sections.find(item => item.id === id);
        this.structureEditingId = section?.id || null;
        this.structureForm.hidden = false;
        const form = document.createElement("form");
        form.style.cssText = "display:flex;align-items:end;gap:6px;flex-wrap:wrap;background:#262931;padding:5px;border-radius:4px;font:11px system-ui;";
        const field = (name, input) => {
            const label = document.createElement("label");
            label.style.cssText = "display:grid;gap:2px;min-width:0;";
            label.append(name, input);
            input.setAttribute("aria-label", name);
            input.style.cssText = "background:#15171b;color:white;border:1px solid #4b515d;border-radius:3px;padding:2px;";
            form.appendChild(label);
            return input;
        };
        const position = (name, value) => {
            const input = document.createElement("input");
            input.type = "number"; input.step = "any"; input.min = "0"; input.required = true;
            input.value = (value * length).toFixed(2);
            field(name, input).style.width = "65px";
            return input;
        };
        const start = position("Inicio (m)", section?.start ?? rangeStart ?? Math.min(this.playheadNorm, 0.95));
        const end = position("Fin (m)", section?.end ?? rangeEnd ?? Math.min(1, Math.min(this.playheadNorm, 0.95) + 0.1));
        const choice = (label, options, value) => {
            const input = document.createElement("select");
            input.add(new Option("Heredar", ""));
            for (const [key, text] of Object.entries(options)) input.add(new Option(text, key));
            input.value = value ?? "";
            return field(label, input);
        };
        const support = choice("Apoyo", supportLabels, section?.support);
        const tunnel = choice("Cubierta", tunnelLabels, section?.tunnel);
        const barriers = choice("Pretiles", { yes: "Con pretiles", no: "Sin pretiles" },
            section?.barriers === undefined ? "" : section.barriers ? "yes" : "no");
        const button = (text, action?) => {
            const element = document.createElement("button");
            element.type = action ? "button" : "submit";
            element.textContent = text;
            if (action) element.onclick = action;
            form.appendChild(element);
        };
        const close = () => {
            this.structureForm.hidden = true;
            this.structureEditingId = null;
            this.renderStructureTimeline(length);
        };
        const apply = next => {
            this.pushHistory();
            this.settings.structures = { ...defaultRoadStructures, ...this.settings.structures, sections: next };
            if (this.syncToRoadObject()) this.pushHistory();
            close();
            this.drawProfile();
        };
        const error = document.createElement("span");
        error.setAttribute("role", "status");
        error.style.color = "#fcb3a7";
        form.onsubmit = event => {
            event.preventDefault();
            const from = Number(start.value), to = Number(end.value);
            if (!Number.isFinite(from) || !Number.isFinite(to) || from < 0 || to > length + 0.01 || to - from < Math.min(0.25, length)) {
                error.textContent = `Indica un intervalo válido entre 0 y ${length.toFixed(2)} m.`;
                return;
            }
            if (!support.value && !tunnel.value && !barriers.value) {
                error.textContent = "Elige al menos una estructura o un ajuste.";
                return;
            }
            const edited = {
                id: section?.id || THREE.MathUtils.generateUUID(),
                start: from / length, end: Math.min(1, to / length),
                support: support.value || undefined,
                tunnel: tunnel.value || undefined,
                barriers: barriers.value ? barriers.value === "yes" : undefined
            };
            const current = this.settings.structures?.sections || [];
            apply(section ? current.map(item => item.id === section.id ? edited : item) : [...current, edited]);
        };
        button("Guardar tramo");
        if (section) button("Quitar tramo", () => apply((this.settings.structures?.sections || []).filter(item => item.id !== section.id)));
        button("Cerrar", close);
        form.appendChild(error);
        this.structureForm.replaceChildren(form);
        this.renderStructureTimeline(length);

    }

    private buildProfileDrawer(): HTMLElement {
        const drawer = document.createElement("div");
        drawer.style.cssText = `
            max-height: 55%;
            overflow-y: auto;
            background: rgba(15, 15, 15, 0.96);
            border-top: 1px solid rgba(255, 255, 255, 0.12);
            display: flex;
            flex-direction: column;
            padding: 6px 14px 8px 14px;
            gap: 5px;
            flex-shrink: 0;
            box-sizing: border-box;
            position: relative;
        `;

        // Profile Header Bar
        const topRow = document.createElement("div");
        topRow.style.cssText = "display: flex; align-items: center; justify-content: space-between; gap: 10px; flex-wrap: nowrap;";

        const tabBox = document.createElement("div");
        tabBox.style.cssText = "display: flex; align-items: center; gap: 8px; min-width: 0;";

        const tabAlturas = document.createElement("span");
        tabAlturas.textContent = "Perfil de Alturas";
        tabAlturas.style.cssText = `
            font-size: 11.5px;
            font-weight: 700;
            color: #eee;
            white-space: nowrap;
        `;

        this.profileStatsSpan = document.createElement("span");
        this.profileStatsSpan.style.cssText = "font-size: 10.5px; color: #8b95a5; white-space: nowrap; overflow:hidden; text-overflow:ellipsis;";
        this.profileStatsSpan.textContent = "Doble clic en la curva o usa el punto móvil azul";

        tabBox.appendChild(tabAlturas);
        tabBox.appendChild(this.profileStatsSpan);
        topRow.appendChild(tabBox);

        // Video-Editor Playhead & Quick Height Controls
        const controlsBox = document.createElement("div");
        controlsBox.style.cssText = "display: flex; align-items: center; gap: 5px; flex-shrink: 0;";

        this.profileCursorInfo = document.createElement("span");
        this.profileCursorInfo.style.cssText = `
            font-size: 10.5px;
            font-weight: 600;
            color: #93c5fd;
            background: rgba(59, 130, 246, 0.14);
            border: 1px solid rgba(59, 130, 246, 0.35);
            padding: 2px 7px;
            border-radius: 4px;
            white-space: nowrap;
        `;
        this.profileCursorInfo.textContent = "📍 0m · +0.0%";

        const makeStepBtn = (label: string, delta: number) => {
            const b = document.createElement("button");
            b.textContent = label;
            b.title = `Ajustar altura ${delta > 0 ? "+" : ""}${delta}m en el punto móvil`;
            b.style.cssText = `
                background: #23252b;
                border: 1px solid #3c3f49;
                color: #e2e8f0;
                padding: 2px 6px;
                border-radius: 4px;
                font-size: 10.5px;
                font-weight: 600;
                cursor: pointer;
                transition: background 0.12s;
            `;
            b.onmouseenter = () => b.style.background = "#32353e";
            b.onmouseleave = () => b.style.background = "#23252b";
            b.onclick = () => this.nudgeHeightAtPlayhead(delta);
            return b;
        };

        this.profileHeightInput = document.createElement("input");
        this.profileHeightInput.type = "number";
        this.profileHeightInput.step = "0.5";
        this.profileHeightInput.min = "-80";
        this.profileHeightInput.max = "120";
        this.profileHeightInput.value = "0.0";
        this.profileHeightInput.title = "Altura exacta en metros (+ sube, - baja bajo tierra)";
        this.profileHeightInput.style.cssText = `
            width: 54px;
            background: #1b1d22;
            border: 1px solid #3b82f6;
            color: #ffffff;
            border-radius: 4px;
            padding: 2px 5px;
            font-size: 11px;
            font-weight: 700;
            text-align: center;
            outline: none;
        `;
        this.profileHeightInput.onchange = () => {
            const v = parseFloat(this.profileHeightInput!.value);
            if (Number.isFinite(v)) {
                this.setOrCreateHeightAtPlayhead(Math.max(-80, Math.min(120, Math.round(v * 10) / 10)));
            }
        };

        const btnAddPt = this.profileAddBtn = document.createElement("button");
        btnAddPt.textContent = "+ Punto";
        btnAddPt.title = "Agregar punto de altura en la posición actual del punto azul";
        btnAddPt.style.cssText = `
            background: rgba(59, 130, 246, 0.22);
            border: 1px solid rgba(59, 130, 246, 0.55);
            color: #bfdbfe;
            padding: 2px 7px;
            border-radius: 4px;
            font-size: 10.5px;
            font-weight: 600;
            cursor: pointer;
            white-space: nowrap;
        `;
        btnAddPt.onclick = () => this.jumpPanel ? this.selectJumpTip("launch") : this.ensureHeightPointAtPlayhead();

        this.profileDeleteBtn = document.createElement("button");
        this.profileDeleteBtn.textContent = "✕ Quitar";
        this.profileDeleteBtn.title = "Eliminar el punto seleccionado";
        this.profileDeleteBtn.style.cssText = `
            background: rgba(239, 68, 68, 0.14);
            border: 1px solid rgba(239, 68, 68, 0.38);
            color: #fca5a5;
            padding: 2px 7px;
            border-radius: 4px;
            font-size: 10.5px;
            font-weight: 600;
            cursor: pointer;
            white-space: nowrap;
        `;
        this.profileDeleteBtn.onclick = () => this.jumpPanel ? this.selectJumpTip("landing") : this.deleteSelectedHeightPoint();

        controlsBox.appendChild(this.profileCursorInfo);
        controlsBox.appendChild(makeStepBtn("-5m", -5));
        controlsBox.appendChild(makeStepBtn("-1m", -1));
        controlsBox.appendChild(this.profileHeightInput);
        controlsBox.appendChild(makeStepBtn("+1m", 1));
        controlsBox.appendChild(makeStepBtn("+5m", 5));
        controlsBox.appendChild(btnAddPt);
        controlsBox.appendChild(this.profileDeleteBtn);
        topRow.appendChild(controlsBox);

        drawer.appendChild(topRow);

        // Profile Canvas
        this.profileCanvas = document.createElement("canvas");
        this.profileCanvas.style.cssText = `
            width: 100%;
            flex: 0 0 auto;
            height: 62px;
            cursor: crosshair;
            display: block;
            background: #141416;
            border-radius: 4px;
        `;
        drawer.appendChild(this.profileCanvas);
        this.bankTimeline = document.createElement("div");
        this.bankTimeline.hidden = true;
        this.bankTimeline.style.cssText = "margin:0 22px 0 38px;flex:none;min-width:0";
        drawer.append(this.bankTimeline);
        this.profileCtx = this.profileCanvas.getContext("2d")!;
        const timeline = this.buildStructureTimeline();
        const profileDivider = this.resizeGrip("Cambiar altura del perfil", this.profileCanvas, 50, 320);
        this.structureDivider = this.resizeGrip("Cambiar altura de estructuras por tramo", this.structureBody, 65, 260);
        this.structureDivider.hidden = this.activeTab !== "curves";
        drawer.prepend(profileDivider);
        drawer.append(this.structureDivider, timeline);

        return drawer;
    }

    private createToolbarBtn(label: string, onClick: () => void): HTMLElement {
        const btn = document.createElement("button");
        btn.textContent = label;
        btn.style.cssText = `
            background: #282828;
            border: 1px solid #444;
            color: #ddd;
            padding: 4px 8px;
            border-radius: 4px;
            font-size: 11px;
            cursor: pointer;
            transition: all 0.15s;
            white-space: nowrap;
        `;
        btn.onmouseenter = () => btn.style.background = "#383838";
        btn.onmouseleave = () => btn.style.background = "#282828";
        btn.onclick = onClick;
        return btn;
    }

    private createToolbarSeparator(): HTMLElement {
        const sep = document.createElement("div");
        sep.style.cssText = "width: 1px; height: 16px; background: rgba(255, 255, 255, 0.15); margin: 0 4px;";
        return sep;
    }

    private createSlider(
        label: string,
        value: number,
        min: number,
        max: number,
        step: number,
        onChange: (val: number) => void,
        unit: string = ""
    ): HTMLElement {
        const container = document.createElement("div");
        container.style.cssText = "display: flex; flex-direction: column; gap: 4px;";

        const top = document.createElement("div");
        top.style.cssText = "display: flex; justify-content: space-between; font-size: 11px; color: #ccc;";

        const title = document.createElement("span");
        title.textContent = label;

        const valSpan = document.createElement("span");
        valSpan.style.cssText = "color: #fff; font-weight: 600;";
        const formatValue = (num: number) => {
            if (label.includes("Gap") && num === 0) return "0 (Continua)";
            return `${num} ${unit}`.trim();
        };

        valSpan.textContent = formatValue(value);

        top.appendChild(title);
        top.appendChild(valSpan);

        const slider = document.createElement("input");
        slider.type = "range";
        slider.min = String(min);
        slider.max = String(max);
        slider.step = String(step);
        slider.value = String(value);
        slider.style.cssText = `
            width: 100%;
            height: 4px;
            accent-color: #ffffff;
            cursor: pointer;
        `;
        slider.oninput = () => {
            const num = parseFloat(slider.value);
            valSpan.textContent = formatValue(num);
            onChange(num);
        };

        container.appendChild(top);
        container.appendChild(slider);
        return container;
    }

    private createCheckbox(label: string, checked: boolean, onChange: (val: boolean) => void): HTMLElement {
        const lbl = document.createElement("label");
        lbl.style.cssText = "display: flex; align-items: center; gap: 8px; color: #ccc; font-size: 11.5px; cursor: pointer;";

        const chk = document.createElement("input");
        chk.type = "checkbox";
        chk.checked = checked;
        chk.style.cssText = "cursor: pointer; accent-color: #ffffff; width: 14px; height: 14px;";
        chk.onchange = () => onChange(chk.checked);

        lbl.appendChild(chk);
        lbl.appendChild(document.createTextNode(label));
        return lbl;
    }

    // ── Open / Close Lifecycle ───────────────────────────────────────────────

    public open(roadObject: RoadTrackObject | null = null, newlyCreated = false) {
        if (!this.isVisible) {
            this.showRoadContext = false;
            this.updateRoadViewButton();
        }
        this.finishTransformGesture(false);
        this.pristineNewRoad = newlyCreated;
        this.isVisible = true;
        if (this.structureForm) this.structureForm.hidden = true;
        this.structureEditingId = null;
        this.container.style.display = "flex";

        const targetRoad = roadObject || (this.game?.editableMapObjects?.find(
            (o: any) => o.userData && o.userData.mapObjectType === "road_track"
        ) as RoadTrackObject | null);

        if (targetRoad) {
            this.currentRoad = targetRoad;
            targetRoad.syncTransformFromMesh();
            this.settings = { ...getDefaultRoadSettings(), ...(targetRoad.userData.roadSettings || targetRoad.roadSettings || {}) };
        } else {
            this.currentRoad = null;
            this.settings = getDefaultRoadSettings();
            if (!this.settings.worldPosition) {
                this.settings.worldPosition = { x: 0, y: this.settings.elevation ?? 0.25, z: 0 };
            }
            if (!this.settings.worldRotation) {
                this.settings.worldRotation = { x: 0, y: 0, z: 0 };
            }
        }

        this.cityEditor.reset(this.settings.city);
        if (this.settings.city) this.activeTab = "city";
        else if (this.activeTab === "city") this.activeTab = "draw";
        this.updateSidebarContent();
        this.settings = structuredClone(this.settings);
        this.lastValidSettings = structuredClone(this.settings);
        this.playheadNorm = 0.0;
        this.selectedHeightPointIndex = -1;
        this.draggedHeightPointIndex = -1;
        this.selectedBridgeIndex = -1;
        this.draggedBridgeIndex = -1;
        this.isScrubbingProfile = false;
        this.activeDragRange = null;
        this.invalidateEditorCaches();
        this.showPathMessage("");
        this.trackNameInput.value = this.settings.name || "Pista 1";
        this.history = [];
        this.historyIndex = -1;
        this.pushHistory();

        void this.refreshCustomTextures();
        this.resizeCanvas();
        this.fitViewToTrack();
        this.draw2D();
        this.drawProfile();
        this.updateSidebarContent();
    }

    public close() {
        this.finishTransformGesture(false);
        this.isVisible = false;
        this.container.style.display = "none";
    }

    // ── Coordinate Conversions ───────────────────────────────────────────────

    private worldToCanvas(wx: number, wz: number): { x: number; y: number } {
        const cx = this.canvas.width / 2;
        const cy = this.canvas.height / 2;
        return {
            x: cx + (wx - this.panX) * this.zoom,
            y: cy + (wz - this.panZ) * this.zoom
        };
    }

    private canvasToWorld(cx: number, cy: number): { x: number; z: number } {
        const midX = this.canvas.width / 2;
        const midY = this.canvas.height / 2;
        return {
            x: (cx - midX) / this.zoom + this.panX,
            z: (cy - midY) / this.zoom + this.panZ
        };
    }

    // ── 2D Rendering ─────────────────────────────────────────────────────────

    private mapRoads(): RoadTrackObject[] {
        return (this.game?.editableMapObjects ?? []).filter((road: RoadTrackObject) => road.roadSettings);
    }

    private contextRoads() {
        return this.mapRoads().filter(road => road !== this.currentRoad ||
            (this.cityView && !this.settings.city && !this.pristineNewRoad));
    }

    private editorFrame() {
        return this.activeTab === "transform" ? new THREE.Matrix4() : roadEditorFrame(this.currentRoad, this.cityView);
    }

    private transferRoadView(previous: THREE.Matrix4) {
        const next = this.editorFrame();
        const center = new THREE.Vector3(this.panX, 0, this.panZ).applyMatrix4(previous.clone().invert()).applyMatrix4(next);
        this.panX = center.x;
        this.panZ = center.z;
    }

    private updateRoadSelect() {
        this.roadSelect.replaceChildren();
        for (const road of this.mapRoads()) {
            this.roadSelect.add(new Option((road.roadSettings.city ? "Ciudad · " : "Trazado · ") + road.name, road.userData.uuid));
        }
        this.roadSelect.value = this.currentRoad?.userData.uuid ?? "";
    }

    private updateRoadViewButton() {
        const label = this.showRoadContext ? "Ocultar las demás calles y pistas" : "Mostrar todas las calles y pistas";
        this.roadViewButton.setAttribute("aria-label", label);
        this.roadViewButton.setAttribute("aria-pressed", String(this.showRoadContext));
        this.roadViewButton.title = label;
        const eye = this.showRoadContext
            ? '<path d="M2 12s3.5-6 10-6 10 6 10 6-3.5 6-10 6-10-6-10-6Z"/><circle cx="12" cy="12" r="2.5"/>'
            : '<path d="M3 9c2.8 3 5.8 4.5 9 4.5s6.2-1.5 9-4.5M5 12l-1.5 2.5M9 13.5l-.5 3M15 13.5l.5 3M19 12l1.5 2.5"/>';
        this.roadViewButton.innerHTML = `<svg xmlns="http://www.w3.org/2000/svg" width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${eye}</svg>`;
    }

    private cityConnectionPoints() {
        if (!this.showRoadContext) return [];
        const frame = roadEditorFrame(this.currentRoad, true);
        const endpoints = this.contextRoads().flatMap(road => this.roadContext.trackEnds(road, frame));
        return this.settings.city ? endpoints.filter(end => Math.abs(end.y) <= 0.08) : endpoints;
    }

    private drawRoadContext() {
        if (!this.showRoadContext) return;
        const frame = this.editorFrame();
        const origin = this.worldToCanvas(0, 0);
        this.ctx.save();
        this.ctx.translate(origin.x, origin.y);
        this.ctx.scale(this.zoom, this.zoom);
        for (const road of this.contextRoads()) {
            this.ctx.fillStyle = road.roadSettings.city ? "#75838d" : "#47799b";
            this.ctx.fill(this.roadContext.project(road, frame).outline);
        }
        this.ctx.restore();
    }

    private resizeCanvas() {
        if (!this.canvas) return;
        const rect = this.canvas.getBoundingClientRect();
        if (rect.width > 0 && rect.height > 0) {
            this.canvas.width = rect.width;
            this.canvas.height = rect.height;
        }

        if (this.profileCanvas) {
            const pRect = this.profileCanvas.getBoundingClientRect();
            if (pRect.width > 0 && pRect.height > 0) {
                this.profileCanvas.width = pRect.width;
                this.profileCanvas.height = pRect.height;
            }
        }
    }

    public draw2D() {
        if (!this.ctx || !this.canvas) return;
        const w = this.canvas.width;
        const h = this.canvas.height;
        this.ctx.clearRect(0, 0, w, h);

        // 1. Draw Grid originating from (0,0,0)
        this.drawGrid();

        // 1b. Draw Current Map Size & Shape Footprint Reference
        this.drawMapFootprint();

        this.drawRoadContext();
        if (this.activeTab === "transform") {
            this.drawTransformHandles();
            this.updateZoomReadout();
            return;
        }

        // 2. Draw Track Ribbon
        if (this.cityView) {
            this.cityEditor.draw(this.ctx, this.zoom, this.worldToCanvas(0, 0));
            this.updateZoomReadout();
            return;
        }
        this.drawTrackRibbon();
        if (this.activeTab === "jumps") {
            this.jumpPanel?.drawPlan(this.ctx,(x,z)=>this.worldToCanvas(x,z));
            this.updateZoomReadout();
            return;
        }
        this.bankPanel?.drawPlan(this.ctx, (x,z) => this.worldToCanvas(x,z));
        if (this.bankPanel?.brush) {
            this.drawPlayheadOnTrack();
            this.updateZoomReadout();
            return;
        }
        if (this.activeTab === "loops") {
            this.loopPanel?.draw(this.ctx);
            this.updateZoomReadout();
            return;
        }

        // 3. Draw Active Freehand Trail if dragging
        if (this.isDrawing && this.drawPoints.length > 0) {
            this.drawActiveDrawingTrail();
        }

        // 4. Draw Turn Numbers & Control Points
        if (this.activeTab === "checkpoints") {
            this.checkpointPanel?.draw(this.ctx);
            this.updateZoomReadout();
            return;
        }
        if (this.activeMode === "points") this.drawCornerMarkersAndPoints();

        // 4b. Draw Movable Blue Elevation Cursor on the Track
        if (!this.isDrawing) {
            this.drawPlayheadOnTrack();
        }

        // Update the zoom indicator.
        this.updateZoomReadout();
    }

    private transformHandles() {
        if (!this.currentRoad) return null;
        const projected = this.roadContext.project(this.currentRoad, new THREE.Matrix4());
        if (projected.bounds.isEmpty()) return null;
        const pivot = this.transformGesture?.mode === "rotate" ? this.transformGesture.pivot : projected.bounds.getCenter(new THREE.Vector3());
        const center = this.worldToCanvas(pivot.x, pivot.z);
        const spin = { x: center.x + 40, y: center.y - 40 };
        return { pivot, center, spin, outline: projected.outline };
    }

    private drawTransformHandles() {
        const handles = this.transformHandles();
        if (!handles) return;
        const { center, spin, outline } = handles;
        const origin = this.worldToCanvas(0, 0), ctx = this.ctx;
        ctx.save();
        ctx.translate(origin.x, origin.y);
        ctx.scale(this.zoom, this.zoom);
        ctx.fillStyle = "#5d91ac";
        ctx.fill(outline);
        ctx.restore();

        ctx.save();
        ctx.lineWidth = 2;
        ctx.strokeStyle = "#ffd36f";
        ctx.beginPath();
        ctx.moveTo(center.x, center.y);
        ctx.lineTo(spin.x, spin.y);
        ctx.stroke();
        ctx.fillStyle = "#18262d";
        for (const [point, color, icon] of [[center, "#85d5ff", "✥"], [spin, "#ffd36f", "⟳"]]) {
            ctx.strokeStyle = color;
            ctx.fillStyle = "#18262d";
            ctx.beginPath();
            ctx.arc(point.x, point.y, 12, 0, Math.PI * 2);
            ctx.fill();
            ctx.stroke();
            ctx.fillStyle = color;
            ctx.font = "16px sans-serif";
            ctx.textAlign = "center";
            ctx.textBaseline = "middle";
            ctx.fillText(icon, point.x, point.y);
        }
        ctx.restore();
    }

    private startTransformGesture(pointer: number, x: number, y: number) {
        const handles = this.transformHandles();
        if (!handles || !this.currentRoad) return;
        const start = this.canvasToWorld(x, y);
        const spin = Math.hypot(x - handles.spin.x, y - handles.spin.y) <= 14;
        const onRoad = this.ctx.isPointInPath(handles.outline, start.x, start.z);
        const center = Math.hypot(x - handles.center.x, y - handles.center.y) <= 14;
        if (!spin && !center && !onRoad) return;
        const road = this.currentRoad;
        this.transformGesture = { road, pointer, start, pivot: handles.pivot, mode: spin ? "rotate" : "move",
            worldPosition: road.getWorldPosition(new THREE.Vector3()),
            position: road.position.clone(), quaternion: road.quaternion.clone() };
        this.canvas.setPointerCapture(pointer);
        this.canvas.style.cursor = "grabbing";
    }

    private moveTransformGesture(x: number, y: number) {
        const drag = this.transformGesture!;
        const current = this.canvasToWorld(x, y);
        const position = drag.worldPosition.clone();
        if (drag.mode === "move") {
            position.x += current.x - drag.start.x;
            position.z += current.z - drag.start.z;
        } else {
            const angle = Math.atan2(drag.start.z - drag.pivot.z, drag.start.x - drag.pivot.x)
                - Math.atan2(current.z - drag.pivot.z, current.x - drag.pivot.x);
            const up = new THREE.Vector3(0, 1, 0);
            position.sub(drag.pivot).applyAxisAngle(up, angle).add(drag.pivot);
            if (drag.road.parent) up.applyQuaternion(drag.road.parent.getWorldQuaternion(new THREE.Quaternion()).invert());
            drag.road.quaternion.copy(drag.quaternion).premultiply(new THREE.Quaternion().setFromAxisAngle(up, angle));
        }
        drag.road.position.copy(drag.road.parent ? drag.road.parent.worldToLocal(position) : position);
        drag.road.updateMatrixWorld(true);
        this.syncTransformInputs();
        this.schedule2DRedraw();
    }

    private finishTransformGesture(commit: boolean) {
        const drag = this.transformGesture;
        if (!drag) return;
        this.transformGesture = null;
        this.canvas.style.cursor = "crosshair";
        if (this.canvas.hasPointerCapture(drag.pointer)) this.canvas.releasePointerCapture(drag.pointer);
        const road = drag.road;
        if (!commit) {
            road.position.copy(drag.position);
            road.quaternion.copy(drag.quaternion);
            road.updateMatrixWorld(true);
        } else if (!road.position.equals(drag.position) || !road.quaternion.equals(drag.quaternion)) {
            road.syncTransformFromMesh();
            if (road.roadSettings.structures) road.rebuildRoadPhysics();
            this.settings.worldPosition = { ...road.roadSettings.worldPosition };
            this.settings.worldRotation = { ...road.roadSettings.worldRotation };
            this.lastValidSettings = structuredClone(this.settings);
            this.pristineNewRoad = false;
            this.pushHistory();
            this.game?.broadcastObjectUpdate?.(road);
        }
        this.syncTransformInputs();
        this.schedule2DRedraw();
    }

    private drawPlayheadOnTrack() {
        const points = this.settings.points;
        if (!points || points.length < 2) return;
        const ctx = this.ctx;
        const isClosed = this.settings.closed && points.length >= 3;
        const cached = this.getCachedCurveData();
        if (!cached) return;
        const { curve, length: totalLength } = cached;
        if (!Number.isFinite(totalLength) || totalLength <= 0.01) return;

        const u = isClosed
            ? (((this.playheadNorm % 1.0) + 1.0) % 1.0)
            : Math.max(0, Math.min(1.0, this.playheadNorm));
        const pt3 = curve.getPointAt(u);
        const cp = this.worldToCanvas(pt3.x, pt3.z);
        const height = evaluateRoadHeight(u, this.settings, totalLength).height;

        ctx.save();
        // Outer blue glow
        ctx.fillStyle = "rgba(59, 130, 246, 0.30)";
        ctx.beginPath();
        ctx.arc(cp.x, cp.y, 13, 0, Math.PI * 2);
        ctx.fill();

        // Main blue movable dot with crisp white rim
        ctx.fillStyle = "#3b82f6";
        ctx.strokeStyle = "#ffffff";
        ctx.lineWidth = 2.5;
        ctx.beginPath();
        ctx.arc(cp.x, cp.y, 7, 0, Math.PI * 2);
        ctx.fill();
        ctx.stroke();

        // Height label pill next to the blue dot (e.g. "15 m" or "-6.5 m")
        const hText = `${Number(height.toFixed(1))} m`;
        ctx.font = "bold 11px sans-serif";
        const textW = ctx.measureText(hText).width;
        const boxX = cp.x + 12;
        const boxY = cp.y - 10;
        ctx.fillStyle = "rgba(15, 23, 42, 0.88)";
        ctx.strokeStyle = "rgba(96, 165, 250, 0.7)";
        ctx.lineWidth = 1;
        ctx.beginPath();
        ctx.roundRect(boxX, boxY, textW + 10, 19, 4);
        ctx.fill();
        ctx.stroke();

        ctx.fillStyle = "#f8fafc";
        ctx.textAlign = "left";
        ctx.textBaseline = "middle";
        ctx.fillText(hText, boxX + 5, boxY + 9.5);
        ctx.restore();
    }

    public getMapBoundsInfo() {
        const env = this.game?.environmentConfig || {};
        const shapeType: "rect" | "circle" | "custom" = env.shapeType || "rect";
        const sx = Number(env.mapSizeX) || 100;
        const sz = Number(env.mapSizeZ) || 100;
        const cellSize = Number(env.customCellSize) || 10;

        if (shapeType === "circle") {
            const r = sx / 2;
            return {
                shapeType,
                minX: -r,
                maxX: r,
                minZ: -r,
                maxZ: r,
                width: sx,
                depth: sx,
                radius: r,
                cellSize,
                customGrid: [] as string[],
                customGridShapes: {} as Record<string, string>,
                label: `Mapa Circular · Ø ${sx} m (r = ${r} m)`
            };
        }

        if (shapeType === "custom") {
            const grid: string[] = Array.isArray(env.customGrid) ? env.customGrid : [];
            const shapes: Record<string, string> = env.customGridShapes || {};
            if (grid.length > 0) {
                let minX = Infinity, maxX = -Infinity, minZ = Infinity, maxZ = -Infinity;
                const half = cellSize / 2;
                for (const key of grid) {
                    const [gx, gz] = key.split(",").map(Number);
                    if (!Number.isFinite(gx) || !Number.isFinite(gz)) continue;
                    const cx = gx * cellSize;
                    const cz = gz * cellSize;
                    if (cx - half < minX) minX = cx - half;
                    if (cx + half > maxX) maxX = cx + half;
                    if (cz - half < minZ) minZ = cz - half;
                    if (cz + half > maxZ) maxZ = cz + half;
                }
                if (Number.isFinite(minX)) {
                    const width = Math.round((maxX - minX) * 10) / 10;
                    const depth = Math.round((maxZ - minZ) * 10) / 10;
                    return {
                        shapeType,
                        minX,
                        maxX,
                        minZ,
                        maxZ,
                        width,
                        depth,
                        radius: 0,
                        cellSize,
                        customGrid: grid,
                        customGridShapes: shapes,
                        label: `Mapa Personalizado · ${width} m × ${depth} m (${grid.length} celdas)`
                    };
                }
            }
        }

        return {
            shapeType: "rect" as const,
            minX: -sx / 2,
            maxX: sx / 2,
            minZ: -sz / 2,
            maxZ: sz / 2,
            width: sx,
            depth: sz,
            radius: 0,
            cellSize,
            customGrid: [] as string[],
            customGridShapes: {} as Record<string, string>,
            label: `Mapa Rectangular · ${sx} m × ${sz} m`
        };
    }

    private drawMapFootprint() {
        const ctx = this.ctx;
        const info = this.getMapBoundsInfo();

        ctx.save();
        // The footprint is world-fixed while the drawing tools use the road's local frame.
        const matrix = this.editorFrame().elements;
        const origin = this.worldToCanvas(0, 0);
        ctx.translate(origin.x, origin.y);
        ctx.transform(matrix[0], matrix[2], matrix[8], matrix[10], matrix[12] * this.zoom, matrix[14] * this.zoom);
        ctx.translate(-origin.x, -origin.y);
        if (info.shapeType === "circle") {
            const center = this.worldToCanvas(0, 0);
            const rPx = info.radius * this.zoom;
            ctx.fillStyle = "rgba(56, 189, 248, 0.06)";
            ctx.strokeStyle = "rgba(56, 189, 248, 0.65)";
            ctx.lineWidth = 1.8;
            ctx.setLineDash([7, 5]);
            ctx.beginPath();
            ctx.arc(center.x, center.y, rPx, 0, Math.PI * 2);
            ctx.fill();
            ctx.stroke();

            ctx.setLineDash([]);
            ctx.font = "bold 10.5px sans-serif";
            ctx.fillStyle = "rgba(125, 211, 252, 0.9)";
            ctx.textAlign = "center";
            ctx.fillText(`Ø ${info.width} m`, center.x, center.y - rPx - 6);
        } else if (info.shapeType === "custom" && info.customGrid.length > 0) {
            const cs = info.cellSize;
            const half = cs / 2;

            ctx.fillStyle = "rgba(251, 146, 60, 0.10)";
            ctx.strokeStyle = "rgba(251, 146, 60, 0.34)";
            ctx.lineWidth = 1;

            for (const key of info.customGrid) {
                const [gx, gz] = key.split(",").map(Number);
                if (!Number.isFinite(gx) || !Number.isFinite(gz)) continue;
                const wx = gx * cs;
                const wz = gz * cs;
                const shape = info.customGridShapes[key] || "full";

                const pNW = this.worldToCanvas(wx - half, wz - half);
                const pNE = this.worldToCanvas(wx + half, wz - half);
                const pSE = this.worldToCanvas(wx + half, wz + half);
                const pSW = this.worldToCanvas(wx - half, wz + half);

                ctx.beginPath();
                if (shape === "full") {
                    ctx.moveTo(pNW.x, pNW.y);
                    ctx.lineTo(pNE.x, pNE.y);
                    ctx.lineTo(pSE.x, pSE.y);
                    ctx.lineTo(pSW.x, pSW.y);
                } else if (shape === "nw") {
                    ctx.moveTo(pNW.x, pNW.y);
                    ctx.lineTo(pSW.x, pSW.y);
                    ctx.lineTo(pNE.x, pNE.y);
                } else if (shape === "ne") {
                    ctx.moveTo(pNW.x, pNW.y);
                    ctx.lineTo(pNE.x, pNE.y);
                    ctx.lineTo(pSE.x, pSE.y);
                } else if (shape === "se") {
                    ctx.moveTo(pNE.x, pNE.y);
                    ctx.lineTo(pSE.x, pSE.y);
                    ctx.lineTo(pSW.x, pSW.y);
                } else if (shape === "sw") {
                    ctx.moveTo(pNW.x, pNW.y);
                    ctx.lineTo(pSW.x, pSW.y);
                    ctx.lineTo(pSE.x, pSE.y);
                }
                ctx.closePath();
                ctx.fill();
                ctx.stroke();
            }

            // Overall outer bounds dashed rectangle
            const tl = this.worldToCanvas(info.minX, info.minZ);
            const br = this.worldToCanvas(info.maxX, info.maxZ);
            ctx.strokeStyle = "rgba(251, 146, 60, 0.55)";
            ctx.lineWidth = 1.4;
            ctx.setLineDash([6, 4]);
            ctx.strokeRect(tl.x, tl.y, br.x - tl.x, br.y - tl.y);
            ctx.setLineDash([]);
            ctx.font = "bold 10.5px sans-serif";
            ctx.fillStyle = "rgba(253, 186, 116, 0.9)";
            ctx.textAlign = "center";
            ctx.fillText(`${info.width} m`, (tl.x + br.x) / 2, tl.y - 6);
            ctx.textAlign = "left";
            ctx.fillText(`${info.depth} m`, br.x + 6, (tl.y + br.y) / 2);
        } else {
            const tl = this.worldToCanvas(info.minX, info.minZ);
            const br = this.worldToCanvas(info.maxX, info.maxZ);
            const rw = br.x - tl.x;
            const rh = br.y - tl.y;

            ctx.fillStyle = "rgba(74, 222, 128, 0.055)";
            ctx.strokeStyle = "rgba(74, 222, 128, 0.60)";
            ctx.lineWidth = 1.8;
            ctx.setLineDash([7, 5]);
            ctx.fillRect(tl.x, tl.y, rw, rh);
            ctx.strokeRect(tl.x, tl.y, rw, rh);

            ctx.setLineDash([]);
            ctx.font = "bold 10.5px sans-serif";
            ctx.fillStyle = "rgba(134, 239, 172, 0.92)";
            ctx.textAlign = "center";
            ctx.fillText(`${info.width} m`, (tl.x + br.x) / 2, tl.y - 6);
            ctx.textAlign = "left";
            ctx.fillText(`${info.depth} m`, br.x + 6, (tl.y + br.y) / 2 + 3);
        }

        ctx.restore();
        ctx.save();
        // Map Info HUD Badge (Top-Left of Cartesian Canvas)
        const baseY = this.currentRoad ? this.currentRoad.position.y : (this.settings.worldPosition?.y ?? this.settings.elevation ?? 0.25);
        const badgeText = `🗺️ ${info.label} · Base Y = ${baseY.toFixed(2)} m`;
        ctx.font = "600 11px sans-serif";
        const textW = ctx.measureText(badgeText).width;
        ctx.fillStyle = "rgba(15, 17, 22, 0.85)";
        ctx.strokeStyle = "rgba(255, 255, 255, 0.16)";
        ctx.lineWidth = 1;
        ctx.beginPath();
        ctx.roundRect(12, 12, textW + 16, 24, 5);
        ctx.fill();
        ctx.stroke();

        ctx.fillStyle = "#e2e8f0";
        ctx.textAlign = "left";
        ctx.textBaseline = "middle";
        ctx.fillText(badgeText, 20, 24);
        ctx.restore();
    }

    private drawGrid() {
        const ctx = this.ctx;
        const w = this.canvas.width;
        const h = this.canvas.height;

        const minorStepMeters = this.cityView ? this.cityEditor.city.cellSize : 10;
        const majorStepMeters = minorStepMeters * 5;

        const topLeft = this.canvasToWorld(0, 0);
        const bottomRight = this.canvasToWorld(w, h);

        const startX = Math.floor(topLeft.x / minorStepMeters) * minorStepMeters;
        const endX = Math.ceil(bottomRight.x / minorStepMeters) * minorStepMeters;
        const startZ = Math.floor(topLeft.z / minorStepMeters) * minorStepMeters;
        const endZ = Math.ceil(bottomRight.z / minorStepMeters) * minorStepMeters;

        // Minor Grid Lines
        ctx.strokeStyle = "rgba(255, 255, 255, 0.035)";
        ctx.lineWidth = 1;
        ctx.beginPath();
        for (let x = startX; x <= endX; x += minorStepMeters) {
            const pt = this.worldToCanvas(x, 0);
            ctx.moveTo(pt.x, 0);
            ctx.lineTo(pt.x, h);
        }
        for (let z = startZ; z <= endZ; z += minorStepMeters) {
            const pt = this.worldToCanvas(0, z);
            ctx.moveTo(0, pt.y);
            ctx.lineTo(w, pt.y);
        }
        ctx.stroke();

        // Major Grid Lines
        ctx.strokeStyle = "rgba(255, 255, 255, 0.08)";
        ctx.lineWidth = 1;
        ctx.beginPath();
        for (let x = Math.floor(topLeft.x / majorStepMeters) * majorStepMeters; x <= endX; x += majorStepMeters) {
            const pt = this.worldToCanvas(x, 0);
            ctx.moveTo(pt.x, 0);
            ctx.lineTo(pt.x, h);
        }
        for (let z = Math.floor(topLeft.z / majorStepMeters) * majorStepMeters; z <= endZ; z += majorStepMeters) {
            const pt = this.worldToCanvas(0, z);
            ctx.moveTo(0, pt.y);
            ctx.lineTo(w, pt.y);
        }
        ctx.stroke();

        // Main Axes X and Z intersecting at (0,0)
        const origin = this.worldToCanvas(0, 0);

        ctx.strokeStyle = "rgba(255, 255, 255, 0.22)";
        ctx.lineWidth = 1.5;
        ctx.beginPath();
        ctx.moveTo(origin.x, 0);
        ctx.lineTo(origin.x, h);
        ctx.moveTo(0, origin.y);
        ctx.lineTo(w, origin.y);
        ctx.stroke();

        // Origin Marker (0,0,0)
        ctx.fillStyle = "#ffffff";
        ctx.beginPath();
        ctx.arc(origin.x, origin.y, 3.5, 0, Math.PI * 2);
        ctx.fill();

        ctx.font = "10px sans-serif";
        ctx.fillStyle = "rgba(255, 255, 255, 0.75)";
        ctx.fillText("(0, 0, 0)", origin.x + 6, origin.y - 6);

        // Coordinate labels along axes
        ctx.fillStyle = "rgba(255, 255, 255, 0.25)";
        ctx.font = "9px sans-serif";
        for (let x = Math.floor(topLeft.x / majorStepMeters) * majorStepMeters; x <= endX; x += majorStepMeters) {
            if (x === 0) continue;
            const pt = this.worldToCanvas(x, 0);
            ctx.fillText(`${x}m`, pt.x + 2, origin.y + 12);
        }
        for (let z = Math.floor(topLeft.z / majorStepMeters) * majorStepMeters; z <= endZ; z += majorStepMeters) {
            if (z === 0) continue;
            const pt = this.worldToCanvas(0, z);
            ctx.fillText(`${z}m`, origin.x + 6, pt.y - 2);
        }
    }

    private invalidateEditorCaches() {
        this.cachedCurveKey = "";
        this.cachedCurveData = null;
        this.cachedOtherTracksKey = "";
        this.cachedOtherTracks = [];
        this.cachedUnderpassKey = "";
        this.cachedUnderpassMask = null;
    }

    private getCachedCurveData() {
        const points = this.settings.points;
        if (!points || points.length < 2) return null;
        const isClosed = Boolean(this.settings.closed && points.length >= 3);
        const key = JSON.stringify([points, isClosed, this.settings.tension, this.settings.pathVersion,
            this.settings.autoBridges, this.settings.loops, this.settings.jumps, this.settings.banks, this.settings.banking, this.settings.width, this.settings.heightPoints]);
        if (this.cachedCurveKey === key && this.cachedCurveData) {
            return this.cachedCurveData;
        }

        const curve = createRoadCurve(this.settings);
        // Keep editor preview LUT compact so huge tracks don't stall UI frames
        if (!this.settings.jumps?.length) curve.arcLengthDivisions = Math.min(2048, Math.max(256, points.length * 16));
        const length = curve.getLength();
        if (!Number.isFinite(length) || length <= 0.01) return null;

        const path = this.settings.loops?.length || this.settings.banks?.length ? loopPath(this.settings) : null;
        const sampleCount = this.settings.jumps?.length ? Math.min(10000, Math.ceil((path?.length ?? length)/0.4)) : path ? Math.min(5000, Math.ceil(path.length / 0.8)) : Math.min(540, Math.max(48, Math.ceil(length / 4)));
        const frames = path && Array.from({ length: sampleCount + 1 }, (_, i) => path.frame(i / sampleCount));
        const samplePts = frames ? frames.map(f => f.center3D) : curve.getSpacedPoints(sampleCount);
        const normals: { nx: number; nz: number }[] = new Array(samplePts.length);
        for (let i = 0; i < samplePts.length; i++) {
            const u = i / (samplePts.length - 1);
            if (frames) {
                normals[i] = { nx: frames[i].B.x, nz: frames[i].B.z };
                continue;
            }
            const tan = curve.getTangentAt(isClosed ? (u % 1.0) : Math.min(1.0, u)).normalize();
            normals[i] = { nx: -tan.z, nz: tan.x };
        }

        const bridgeDecks: THREE.Vector3[][] = [];
        for (const bridge of this.settings.autoBridges || []) {
            const deck: THREE.Vector3[] = [];
            for (let i = 0; i <= 24; i++) {
                let u = bridge.upper + (i / 12 - 1) * bridge.plateau / length;
                u = isClosed ? (u + 1) % 1 : Math.max(0, Math.min(1, u));
                deck.push(curve.getPointAt(u));
            }
            bridgeDecks.push(deck);
        }

        this.cachedCurveKey = key;
        this.cachedCurveData = { curve, length, samplePts, normals, bridgeDecks, path };
        return this.cachedCurveData;
    }

    private drawTrackRibbon() {
        const points = this.settings.points;
        if (!points || points.length < 2) return;

        const cached = this.getCachedCurveData();
        if (!cached) return;

        const ctx = this.ctx;
        const isClosed = this.settings.closed && points.length >= 3;
        const roadWidthPx = (this.settings.width || 12) * this.zoom;
        const { curve, samplePts: curvePoints, normals, bridgeDecks } = cached;

        const gaps = (this.jumpPanel?.visible ?? this.settings.jumps ?? []).map(j=>({
            start:cached.path?.travelU(j.start) ?? j.start, end:cached.path?.travelU(j.end) ?? j.end
        }));
        const closedStroke = isClosed && !gaps.length;
        const centers = curvePoints.map(p=>this.worldToCanvas(p.x,p.z));
        const trace = points => {
            ctx.beginPath();
            ctx.moveTo(points[0].x,points[0].y);
            for (let i=1;i<points.length;i++) {
                const u=(i-0.5)/(points.length-1), p=points[i];
                if (gaps.some(g=>u>g.start && u<g.end)) ctx.moveTo(p.x,p.y);
                else ctx.lineTo(p.x,p.y);
            }
            if (closedStroke) ctx.closePath();
        };
        trace(centers);
        ctx.strokeStyle = this.settings.asphaltColor || "#1b1c20";
        ctx.lineWidth = roadWidthPx;
        ctx.lineCap = closedStroke ? "round" : "butt";
        ctx.lineJoin = "round";
        ctx.stroke();

        // 2. Draw Left and Right White Border Stripes
        const lineWidthPx = Math.max(1.8, roadWidthPx * (this.settings.whiteLineWidth || 0.035));
        const insetPx = roadWidthPx * (this.settings.whiteLineInset || 0.07);
        const stripeOffsetPx = Math.max(2, (roadWidthPx / 2) - insetPx - lineWidthPx / 2);

        const leftPoints: { x: number; y: number }[] = new Array(curvePoints.length);
        const rightPoints: { x: number; y: number }[] = new Array(curvePoints.length);

        for (let i = 0; i < curvePoints.length; i++) {
            const { nx, nz } = normals[i];
            const centerCanvas = this.worldToCanvas(curvePoints[i].x, curvePoints[i].z);
            const ox = nx * stripeOffsetPx;
            const oy = nz * stripeOffsetPx;
            leftPoints[i] = { x: centerCanvas.x - ox, y: centerCanvas.y - oy };
            rightPoints[i] = { x: centerCanvas.x + ox, y: centerCanvas.y + oy };
        }

        ctx.strokeStyle = this.settings.whiteLineColor || "#f2f4f8";
        ctx.lineWidth = lineWidthPx;
        ctx.lineCap = closedStroke ? "round" : "butt";
        ctx.lineJoin = "round";

        trace(leftPoints);
        ctx.stroke();
        trace(rightPoints);
        ctx.stroke();

        // 3. Optional Center Dashed or Continuous Line
        if (this.settings.hasCenterLine) {
            ctx.save();
            const gapVal = this.settings.centerLineGapLength !== undefined ? Number(this.settings.centerLineGapLength) : 45;
            const widthMult = Math.max(0.05, Number(this.settings.centerLineWidth ?? 0.55));
            ctx.strokeStyle = this.settings.centerLineColor || "#f4f6fa";
            ctx.lineWidth = Math.max(1.0, lineWidthPx * widthMult);

            if (gapVal <= 0) {
                // Gap is 0: Draw as a solid continuous line
                ctx.setLineDash([]);
            } else {
                const dashVal = Math.max(8, Number(this.settings.centerLineDashLength ?? 60));
                const dashPx = Math.max(4, (dashVal / 30) * (this.zoom * 0.8));
                const gapPx = Math.max(3, (gapVal / 30) * (this.zoom * 0.8));
                ctx.setLineDash([dashPx, gapPx]);
            }

            trace(centers);
            ctx.stroke();
            ctx.restore();
        }

        // Paint each upper deck last so crossings read as over/under, not a junction.
        for (const deckPts of bridgeDecks) {
            const deck = deckPts.map(p => this.worldToCanvas(p.x, p.z));
            const strokeDeck = (color, width) => {
                ctx.beginPath(); ctx.moveTo(deck[0].x, deck[0].y);
                deck.slice(1).forEach(p => ctx.lineTo(p.x, p.y));
                ctx.strokeStyle = color; ctx.lineWidth = width; ctx.lineCap = "butt"; ctx.stroke();
            };
            strokeDeck("#070d10", roadWidthPx + 5);
            strokeDeck(this.settings.whiteLineColor || "#ffffff", roadWidthPx);
            strokeDeck(this.settings.asphaltColor || "#1b1c20", Math.max(1, roadWidthPx - lineWidthPx * 2));
            const p = deck[Math.floor(deck.length / 2)];
            ctx.font = "bold 11px sans-serif"; ctx.fillStyle = "#ffc857";
            ctx.fillText("Paso superior · 5 m libres", p.x + roadWidthPx / 2 + 5, p.y - 8);
        }

        // 4. Optional Checkered Finish Line (Start / Finish)
        if (this.settings.hasFinishLine && curvePoints.length >= 2) {
            const uNorm = Math.max(0, Math.min(1.0, this.settings.finishLineDistanceNorm ?? 0.0));
            const loopFrame = cached.path?.frame(cached.path.travelU(uNorm));
            const pt3D = loopFrame?.center3D ?? curve.getPointAt(uNorm);
            const centerPt = this.worldToCanvas(pt3D.x, pt3D.z);
            const tan = loopFrame?.T ?? curve.getTangentAt(uNorm).normalize();
            const spanPx = stripeOffsetPx * 2;
            const finishLenPx = Math.max(8, (Number(this.settings.finishLineWidth) || 1.4) * this.zoom);
            const rows = 2;
            const cellH = finishLenPx / rows;
            let cols = Math.max(4, Math.round(spanPx / cellH));
            if (cols % 2 !== 0) cols++; // Even columns for clean symmetry
            const cellW = spanPx / cols;

            ctx.save();
            ctx.translate(centerPt.x, centerPt.y);
            const angle = Math.atan2(tan.z, tan.x);
            ctx.rotate(angle);

            const startX = -finishLenPx / 2;
            const startY = -spanPx / 2;

            for (let r = 0; r < rows; r++) {
                for (let c = 0; c < cols; c++) {
                    const isWhite = (c + r) % 2 === 0;
                    ctx.fillStyle = isWhite ? "#ffffff" : (this.settings.asphaltColor || "#1b1c20");
                    ctx.fillRect(startX + r * cellH, startY + c * cellW, cellH + 0.5, cellW + 0.5);
                }
            }
            ctx.restore();
        }
    }

    private drawActiveDrawingTrail() {
        const ctx = this.ctx;
        if (this.drawPoints.length < 1) return;

        const start = this.worldToCanvas(this.drawPoints[0].x, this.drawPoints[0].z);

        // 1. Draw solid stroke of drawn points + live pointer
        ctx.strokeStyle = "rgba(255, 255, 255, 0.95)";
        ctx.lineWidth = 3.5;
        ctx.lineCap = "round";
        ctx.lineJoin = "round";

        ctx.beginPath();
        ctx.moveTo(start.x, start.y);

        for (let i = 1; i < this.drawPoints.length; i++) {
            const pt = this.worldToCanvas(this.drawPoints[i].x, this.drawPoints[i].z);
            ctx.lineTo(pt.x, pt.y);
        }
        if (this.currentDrawMousePos) {
            const livePt = this.worldToCanvas(this.currentDrawMousePos.x, this.currentDrawMousePos.z);
            ctx.lineTo(livePt.x, livePt.y);
        }
        ctx.stroke();

        // 2. Start / Origin anchor marker (Punto de origen)
        ctx.save();
        ctx.fillStyle = "rgba(255, 255, 255, 0.25)";
        ctx.beginPath();
        ctx.arc(start.x, start.y, 14, 0, Math.PI * 2);
        ctx.fill();

        ctx.fillStyle = "#ffffff";
        ctx.beginPath();
        ctx.arc(start.x, start.y, 6, 0, Math.PI * 2);
        ctx.fill();

        ctx.font = "bold 10px sans-serif";
        ctx.fillStyle = "#ffffff";
        ctx.fillText("🏁 Origen", start.x + 10, start.y - 8);
        ctx.restore();

        // 3. Dashed line to origin if closed is active!
        if (this.settings.closed && this.drawPoints.length >= 1) {
            const livePoints = this.currentDrawMousePos
                ? [...this.drawPoints, { x: this.currentDrawMousePos.x, y: 0, z: this.currentDrawMousePos.z }]
                : this.drawPoints;
            const lastPt = this.worldToCanvas(
                livePoints[livePoints.length - 1].x,
                livePoints[livePoints.length - 1].z
            );
            const logicalPreview = previewLogicalClosure(livePoints, this.settings);

            ctx.save();
            ctx.setLineDash([8, 6]);
            ctx.strokeStyle = logicalPreview.length > 0 ? "rgba(74, 222, 128, 0.9)" : "rgba(255, 255, 255, 0.85)";
            ctx.lineWidth = 2;
            ctx.beginPath();
            ctx.moveTo(lastPt.x, lastPt.y);
            if (logicalPreview.length > 0) {
                for (const pt of logicalPreview) {
                    const cp = this.worldToCanvas(pt.x, pt.z);
                    ctx.lineTo(cp.x, cp.y);
                }
            }
            ctx.lineTo(start.x, start.y);
            ctx.stroke();

            // Label "Cierre de circuito" or "Auto-cierre lógico"
            const midSample = logicalPreview.length > 0
                ? this.worldToCanvas(logicalPreview[Math.floor(logicalPreview.length / 2)].x, logicalPreview[Math.floor(logicalPreview.length / 2)].z)
                : { x: (lastPt.x + start.x) / 2, y: (lastPt.y + start.y) / 2 };
            ctx.font = "10px sans-serif";
            ctx.fillStyle = logicalPreview.length > 0 ? "rgba(134, 239, 172, 0.95)" : "rgba(255, 255, 255, 0.85)";
            ctx.fillText(logicalPreview.length > 0 ? "⤹ Auto-cierre lógico" : "⤹ Cierre", midSample.x + 8, midSample.y - 6);
            ctx.restore();
        }
    }

    private drawCornerMarkersAndPoints() {
        const points = this.settings.points;
        if (!points || points.length === 0) return;
        const ctx = this.ctx;

        points.forEach((p, idx) => {
            const pt = this.worldToCanvas(p.x, p.z);
            const isSelected = (idx === this.selectedPointIndex);
            const isHovered = (idx === this.hoveredPointIndex);

            const radius = isSelected ? 12 : (isHovered ? 11 : 9);

            ctx.beginPath();
            ctx.arc(pt.x, pt.y, radius, 0, Math.PI * 2);
            ctx.fillStyle = isSelected
                ? "#ffffff"
                : (isHovered ? "rgba(255, 255, 255, 0.35)" : "#222225");
            ctx.fill();

            ctx.strokeStyle = isSelected
                ? "rgba(255, 255, 255, 0.6)"
                : (isHovered ? "#ffffff" : "rgba(255, 255, 255, 0.25)");
            ctx.lineWidth = isSelected ? 2.5 : 1.2;
            ctx.stroke();

            // Number inside
            ctx.font = `bold ${isSelected ? "10px" : "9px"} sans-serif`;
            ctx.fillStyle = isSelected ? "#000000" : "#ffffff";
            ctx.textAlign = "center";
            ctx.textBaseline = "middle";
            ctx.fillText(String(idx + 1), pt.x, pt.y);
        });

        ctx.textAlign = "start";
        ctx.textBaseline = "alphabetic";
    }

    private updateZoomReadout() {
        if (this.zoomReadout) {
            this.zoomReadout.textContent = `${Math.round(this.zoom * 28)}%`;
        }
    }

    // ── Profile Elevation Drawer ─────────────────────────────────────────────

    private getProfileMetrics(forceRefreshRange = true) {
        const w = this.profileCanvas?.width || 800;
        const h = this.profileCanvas?.height || 92;
        const padLeft = 38;
        const padRight = 22;
        const padTop = 14;
        const padBottom = 18;
        const plotW = Math.max(10, w - padLeft - padRight);
        const plotH = Math.max(10, h - padTop - padBottom);

        let minH = this.profileRangeMin;
        let maxH = this.profileRangeMax;
        if (this.activeDragRange) {
            minH = this.activeDragRange.min;
            maxH = this.activeDragRange.max;
        } else if (forceRefreshRange) {
            const keypoints = this.settings.heightPoints || [];
            const profileLength = this.getCachedCurveData()?.length || 1;
            let dataMin = 0;
            let dataMax = 0;
            for (const kp of keypoints) {
                if (kp.height < dataMin) dataMin = kp.height;
                if (kp.height > dataMax) dataMax = kp.height;
            }
            for (let i = 0; i <= 64; i++) {
                const hv = evaluateRoadHeight(i / 64, this.settings, profileLength).height;
                if (hv < dataMin) dataMin = hv;
                if (hv > dataMax) dataMax = hv;
            }
            for (const j of this.settings.jumps ?? []) for (const u of [j.start,j.end]) {
                const h = evaluateRoadHeight(u,this.settings,profileLength).height;
                dataMin = Math.min(dataMin,h); dataMax = Math.max(dataMax,h);
            }
            minH = Math.max(-80, Math.min(-15, Math.floor((dataMin - 4) / 5) * 5));
            maxH = Math.min(120, Math.max(25, Math.ceil((dataMax + 4) / 5) * 5));
            if (this.jumpPanel) {
                minH = Math.floor(dataMin - 2);
                maxH = Math.ceil(dataMax + 2);
            }
            this.profileRangeMin = minH;
            this.profileRangeMax = maxH;
        }

        const span = Math.max(1, maxH - minH);
        const xForNorm = (norm: number) => padLeft + Math.max(0, Math.min(1, norm)) * plotW;
        const normForX = (px: number) => Math.max(0, Math.min(1, (px - padLeft) / plotW));
        const yForHeight = (val: number) => padTop + ((maxH - val) / span) * plotH;
        const heightForY = (py: number) => maxH - ((py - padTop) / plotH) * span;

        return { w, h, padLeft, padRight, padTop, padBottom, plotW, plotH, minH, maxH, xForNorm, normForX, yForHeight, heightForY };
    }

    private findHeightPointNear(norm: number, tol = 0.015): number {
        const keypoints = this.settings.heightPoints || [];
        let bestIdx = -1;
        let bestDiff = tol;
        for (let i = 0; i < keypoints.length; i++) {
            const diff = Math.abs(keypoints[i].distanceNorm - norm);
            if (diff <= bestDiff) {
                bestDiff = diff;
                bestIdx = i;
            }
        }
        if (bestIdx < 0 && this.settings.closed && norm > 1 - tol && keypoints.length > 0) {
            return 0;
        }
        return bestIdx;
    }

    private selectJumpTip(side: "launch" | "landing") {
        if (!this.jumpPanel?.current) return;
        this.jumpPanel.side = side;
        this.playheadNorm = this.jumpPanel.cursor;
        this.drawProfile();
    }

    public nudgeHeightAtPlayhead(delta: number) {
        const profileLength = this.getCachedCurveData()?.length || 1;
        const curHeight = evaluateRoadHeight(this.playheadNorm, this.settings, profileLength).height;
        const nearIdx = this.findHeightPointNear(this.playheadNorm);
        const baseVal = !this.jumpPanel && nearIdx >= 0 ? this.settings.heightPoints[nearIdx].height + bankAt(this.playheadNorm, this.settings).height : curHeight;
        const nextVal = Math.max(-80, Math.min(120, Math.round((baseVal + delta) * 10) / 10));
        this.setOrCreateHeightAtPlayhead(nextVal);
    }

    public ensureHeightPointAtPlayhead() {
        const nearIdx = this.findHeightPointNear(this.playheadNorm);
        if (nearIdx >= 0) {
            this.selectedHeightPointIndex = nearIdx;
            this.playheadNorm = this.settings.heightPoints[nearIdx].distanceNorm;
            this.updateProfileToolbarReadout();
            this.drawProfile();
            this.draw2D();
            return;
        }
        const profileLength = this.getCachedCurveData()?.length || 1;
        const curHeight = Math.round(evaluateRoadHeight(this.playheadNorm, this.settings, profileLength).height * 10) / 10;
        this.setOrCreateHeightAtPlayhead(curHeight);
    }

    public setOrCreateHeightAtPlayhead(heightMeters: number) {
        if (this.jumpPanel) {
            this.jumpPanel.setHeight(heightMeters);
            return;
        }
        const bridges = this.settings.autoBridges || [];
        if (this.selectedBridgeIndex >= 0 && bridges[this.selectedBridgeIndex]
            && Math.abs(this.playheadNorm - bridges[this.selectedBridgeIndex].upper) < 0.025) {
            this.setBridgeArcHeight(this.selectedBridgeIndex, heightMeters);
            this.drawProfile();
            this.draw2D();
            return;
        }
        heightMeters -= bankAt(this.playheadNorm, this.settings).height;
        if (!this.settings.heightPoints || this.settings.heightPoints.length < 2) {
            this.settings.heightPoints = [
                { distanceNorm: 0.0, height: 0 },
                { distanceNorm: 1.0, height: 0 }
            ];
        }
        const nearIdx = this.findHeightPointNear(this.playheadNorm);
        if (nearIdx >= 0) {
            this.settings.heightPoints[nearIdx].height = heightMeters;
            if (this.settings.closed) {
                if (nearIdx === 0) {
                    this.settings.heightPoints[this.settings.heightPoints.length - 1].height = heightMeters;
                } else if (nearIdx === this.settings.heightPoints.length - 1) {
                    this.settings.heightPoints[0].height = heightMeters;
                }
            }
            this.selectedHeightPointIndex = nearIdx;
            this.playheadNorm = this.settings.heightPoints[nearIdx].distanceNorm;
        } else {
            const clampedNorm = Math.max(0.02, Math.min(0.98, Math.round(this.playheadNorm * 1000) / 1000));
            const newPt = { distanceNorm: clampedNorm, height: heightMeters };
            this.settings.heightPoints.push(newPt);
            this.settings.heightPoints.sort((a, b) => a.distanceNorm - b.distanceNorm);
            this.selectedHeightPointIndex = this.settings.heightPoints.indexOf(newPt);
            this.playheadNorm = clampedNorm;
        }

        if (this.syncToRoadObject()) {
            this.pushHistory();
        }
        this.drawProfile();
        this.draw2D();
    }

    public deleteSelectedHeightPoint() {
        const keypoints = this.settings.heightPoints || [];
        let idx = this.selectedHeightPointIndex;
        if (idx < 0 || idx >= keypoints.length) {
            idx = this.findHeightPointNear(this.playheadNorm);
        }
        if (idx <= 0 || idx >= keypoints.length - 1 || keypoints.length <= 2) return;
        keypoints.splice(idx, 1);
        this.selectedHeightPointIndex = -1;
        if (this.syncToRoadObject()) {
            this.pushHistory();
        }
        this.drawProfile();
        this.draw2D();
    }

    private updateProfileToolbarReadout() {
        const totalLen = this.settings.points.length > 1
            ? calculateTrackLength(this.settings.points, this.settings.closed)
            : 0;
        const curveLen = this.getCachedCurveData()?.length || 1;
        const evalRes = evaluateRoadHeight(this.playheadNorm, this.settings, curveLen);
        const gradePct = curveLen > 0.1 ? (evalRes.slope / curveLen) * 100 : 0;
        const distMeters = Math.round(this.playheadNorm * totalLen);
        const distLabel = distMeters >= 1000 ? `${(distMeters / 1000).toFixed(2)} km` : `${distMeters} m`;

        if (this.profileCursorInfo) {
            this.profileCursorInfo.textContent = `📍 ${distLabel} · ${gradePct >= 0 ? "+" : ""}${gradePct.toFixed(1)}%`;
        }
        if (this.profileHeightInput && document.activeElement !== this.profileHeightInput) {
            this.profileHeightInput.value = evalRes.height.toFixed(1);
        }
        if (this.profileAddBtn && this.profileDeleteBtn) {
            const cutting = !!this.jumpPanel;
            this.profileAddBtn.parentElement.style.display = cutting && !this.jumpPanel.current ? "none" : "flex";
            this.profileAddBtn.textContent = cutting ? "Salida" : "+ Punto";
            this.profileDeleteBtn.textContent = cutting ? "Recepción" : "✕ Quitar";
            if (cutting) {
                this.profileAddBtn.title = "Editar altura de salida";
                this.profileDeleteBtn.title = "Editar altura de recepción";
                this.profileAddBtn.style.color = "#ffb64b";
                this.profileDeleteBtn.style.color = "#56e4d3";
                this.profileAddBtn.style.opacity = this.jumpPanel.side==="launch" ? "1" : "0.65";
                this.profileDeleteBtn.style.opacity = this.jumpPanel.side==="landing" ? "1" : "0.65";
                this.profileDeleteBtn.disabled = false;
                this.profileDeleteBtn.style.cursor = "pointer";
                return;
            }
            this.profileAddBtn.style.opacity = "1";
            this.profileAddBtn.style.color = "#bfdbfe";
            this.profileDeleteBtn.style.color = "#fca5a5";
            this.profileAddBtn.title = "Crear un punto de altura";
            this.profileDeleteBtn.title = "Eliminar el punto seleccionado";
            const keypoints = this.settings.heightPoints || [];
            const nearIdx = this.selectedHeightPointIndex >= 0 ? this.selectedHeightPointIndex : this.findHeightPointNear(this.playheadNorm);
            const canDelete = nearIdx > 0 && nearIdx < keypoints.length - 1 && keypoints.length > 2;
            this.profileDeleteBtn.disabled = !canDelete;
            this.profileDeleteBtn.style.opacity = canDelete ? "1" : "0.45";
            this.profileDeleteBtn.style.cursor = canDelete ? "pointer" : "not-allowed";
        }
    }

    private setBridgeArcHeight(bridgeIdx: number, targetTotalHeight: number, previewOnly = false) {
        const bridges = this.settings.autoBridges || [];
        const b = bridges[bridgeIdx];
        if (!b) return;
        const profileLength = this.getCachedCurveData()?.length || 1;
        const baseH = evaluateHeightProfile(b.upper, this.settings.heightPoints, this.settings.closed).height + bankAt(b.upper, this.settings).height;
        const lowH = evaluateRoadHeight(b.lower, this.settings, profileLength).height;
        const clearance = 5 + this.settings.curbHeight + this.settings.width * Math.abs(Math.sin(this.settings.banking * Math.PI / 180)) + 0.5;
        const minTotal = Math.max(baseH + clearance, lowH + clearance);
        const clampedTotal = Math.max(minTotal, Math.min(120, targetTotalHeight));
        const customH = Math.max(clearance, Math.round((clampedTotal - baseH) * 10) / 10);

        if (!this.settings.bridgeCustomHeights) this.settings.bridgeCustomHeights = [];
        this.settings.bridgeCustomHeights[bridgeIdx] = customH;
        // Immediate live visual update on bridge object without waiting for full Rapier rebuild
        b.height = customH;
        this.playheadNorm = b.upper;
        this.selectedBridgeIndex = bridgeIdx;
        if (!previewOnly && this.syncToRoadObject() && this.draggedBridgeIndex < 0) {
            this.pushHistory();
        }
    }

    private isSampleUnderpass(norm: number, profileLength: number, worldPosY: number, otherTracks: any[], cachedCurve?: THREE.CatmullRomCurve3 | null): boolean {
        const isClosed = Boolean(this.settings.closed);
        const bridges = this.settings.autoBridges || [];
        for (const b of bridges) {
            const halfSpan = Math.min(0.12, Math.max(b.plateau * 0.5, this.settings.width * 0.75) / Math.max(1, profileLength));
            let d = Math.abs(norm - b.lower);
            if (isClosed) d = Math.min(d, 1 - d);
            if (d <= halfSpan) return true;
        }
        if (otherTracks.length > 0 && this.settings.points.length > 1) {
            const curve = cachedCurve || this.getCachedCurveData()?.curve;
            if (!curve) return false;
            const pt = curve.getPointAt(isClosed ? ((norm % 1) + 1) % 1 : Math.max(0, Math.min(1, norm)));
            const myWorldY = worldPosY + evaluateRoadHeight(norm, this.settings, profileLength).height - (this.currentRoad?.userData?.trackCenter?.y ?? 0);
            const myPos = this.currentRoad?.position || { x: 0, z: 0 };
            const trackCenter = this.currentRoad?.userData?.trackCenter || { x: 0, z: 0 };
            const wx = pt.x - trackCenter.x + myPos.x;
            const wz = pt.z - trackCenter.z + myPos.z;
            for (const ot of otherTracks) {
                if (myWorldY < ot.minWorldY - 1.0 && Math.abs(wx - ot.cx) <= ot.rx && Math.abs(wz - ot.cz) <= ot.rz) {
                    for (const op of ot.samples) {
                        if (Math.hypot(wx - op.x, wz - op.z) <= ot.halfTotalW && op.y > myWorldY + 1.5) {
                            return true;
                        }
                    }
                }
            }
        }
        return false;
    }

    private collectOtherTrackSamples() {
        const list = (this.game?.editableMapObjects || []).filter(
            (o: any) => o && o !== this.currentRoad && o.userData?.mapObjectType === "road_track" && o.roadSettings?.points?.length >= 2
        );
        const cacheKey = list.map((o: any) => `${o.userData?.uuid || ""}:${o.roadSettings?.points?.length || 0}:${o.position?.x?.toFixed(1) || 0},${o.position?.y?.toFixed(1) || 0},${o.position?.z?.toFixed(1) || 0}:${o.roadSettings?.heightPoints?.length || 0}`).join("|");
        if (this.cachedOtherTracksKey === cacheKey) {
            return this.cachedOtherTracks;
        }
        const computed = list.map((o: any) => {
            const s = o.roadSettings as RoadTrackSettings;
            const c = createRoadCurve(s);
            c.arcLengthDivisions = Math.min(512, Math.max(128, s.points.length * 8));
            const len = c.getLength();
            const tc = o.userData?.trackCenter || { x: 0, y: 0, z: 0 };
            const pos = o.position || { x: 0, y: s.elevation ?? 0.25, z: 0 };
            const samples: { x: number; y: number; z: number }[] = [];
            let minX = Infinity, maxX = -Infinity, minZ = Infinity, maxZ = -Infinity, minY = Infinity;
            const n = Math.min(64, Math.max(16, Math.ceil(len / 12)));
            for (let i = 0; i <= n; i++) {
                const u = i / n;
                const p = c.getPointAt(u);
                const h = evaluateRoadHeight(u, s, len).height;
                const wx = p.x - tc.x + pos.x;
                const wy = pos.y + h - tc.y;
                const wz = p.z - tc.z + pos.z;
                if (wx < minX) minX = wx; if (wx > maxX) maxX = wx;
                if (wz < minZ) minZ = wz; if (wz > maxZ) maxZ = wz;
                if (wy < minY) minY = wy;
                samples.push({ x: wx, y: wy, z: wz });
            }
            const halfTotalW = ((s.width || 12) + (this.settings.width || 12)) * 0.55;
            return {
                samples,
                minWorldY: minY,
                cx: (minX + maxX) * 0.5,
                cz: (minZ + maxZ) * 0.5,
                rx: (maxX - minX) * 0.5 + halfTotalW,
                rz: (maxZ - minZ) * 0.5 + halfTotalW,
                halfTotalW
            };
        });
        this.cachedOtherTracksKey = cacheKey;
        this.cachedOtherTracks = computed;
        return computed;
    }

    private getCachedUnderpassMask(samples: number, profileLength: number, worldPosY: number, otherTracks: any[], cachedCurve?: THREE.CatmullRomCurve3 | null): Uint8Array {
        const key = `${samples}:${this.cachedCurveKey}:${this.cachedOtherTracksKey}:${worldPosY.toFixed(2)}:${JSON.stringify(this.settings.heightPoints)}:${JSON.stringify(this.settings.autoBridges || [])}`;
        if (this.cachedUnderpassKey === key && this.cachedUnderpassMask && this.cachedUnderpassMask.length === samples + 1) {
            return this.cachedUnderpassMask;
        }
        const mask = new Uint8Array(samples + 1);
        for (let i = 0; i <= samples; i++) {
            mask[i] = this.isSampleUnderpass(i / samples, profileLength, worldPosY, otherTracks, cachedCurve) ? 1 : 0;
        }
        this.cachedUnderpassKey = key;
        this.cachedUnderpassMask = mask;
        return mask;
    }

    public drawProfile() {
        if (this.cityView || !this.profileCtx || !this.profileCanvas) return;
        const ctx = this.profileCtx;
        this.bankPanel?.drawBar(this.playheadNorm);
        this.jumpPanel?.drawBar(this.playheadNorm);
        const draft = this.jumpPanel?.profile ?? this.settings;
        const jumps = draft.jumps ?? [];
        const { w, h, padLeft, padRight, padTop, padBottom, plotW, plotH, minH, maxH, xForNorm, yForHeight } = this.getProfileMetrics();

        ctx.clearRect(0, 0, w, h);

        const keypoints = this.settings.heightPoints || [];
        const baseY = yForHeight(0);
        const bottomAxisY = h - padBottom;

        // Subtle negative underground region shading below 0m
        if (baseY < bottomAxisY) {
            ctx.fillStyle = "rgba(59, 130, 246, 0.06)";
            ctx.fillRect(padLeft, baseY, w - padLeft - padRight, bottomAxisY - baseY);
        }

        // Horizontal reference lines (minH, 0m, maxH and intermediate grid)
        ctx.font = "9px sans-serif";
        ctx.textAlign = "right";
        ctx.textBaseline = "middle";
        const refHeights = [minH, 0, maxH];
        if (maxH >= 20 && !refHeights.includes(10)) refHeights.push(Math.round(maxH / 2));
        for (const rh of refHeights) {
            const ry = yForHeight(rh);
            if (ry < padTop - 4 || ry > bottomAxisY + 4) continue;
            ctx.strokeStyle = rh === 0 ? "rgba(255, 255, 255, 0.28)" : "rgba(255, 255, 255, 0.08)";
            ctx.lineWidth = rh === 0 ? 1.2 : 1;
            ctx.beginPath();
            ctx.moveTo(padLeft, ry);
            ctx.lineTo(w - padRight, ry);
            ctx.stroke();
            ctx.fillStyle = rh === 0 ? "#cbd5e1" : "#64748b";
            ctx.fillText(`${rh > 0 ? "+" : ""}${rh}m`, padLeft - 5, ry);
        }
        ctx.textAlign = "start";
        ctx.textBaseline = "alphabetic";

        if (keypoints.length < 2) {
            this.updateProfileToolbarReadout();
            return;
        }

        const cached = this.getCachedCurveData();
        const profileLength = cached?.length || 1;
        this.renderStructureTimeline(cached?.length || 0);
        const otherTracks = this.collectOtherTrackSamples();
        const myWorldPosY = this.currentRoad?.position?.y ?? (this.settings.elevation ?? 0.25);
        const samples = 180;
        const underpassMask = this.getCachedUnderpassMask(samples, profileLength, myWorldPosY, otherTracks, cached?.curve || null);
        const curvePts: { u: number; x: number; y: number; height: number; grade: number; underpass: boolean }[] = [];
        let maxCurveH = -Infinity, minCurveH = Infinity, maxGradePct = 0;

        const stations = Array.from({length:samples+1},(_,i)=>i/samples);
        for (const j of jumps) for (let k=0;k<=12;k++) {
            stations.push(j.start-j.launch.run*k/(12*profileLength),j.end+j.landing.run*k/(12*profileLength));
        }
        for (const norm of stations.sort((a,b)=>a-b)) {
            if (norm<0 || norm>1 || jumps.some(j=>norm>j.start && norm<j.end)) continue;
            const i = Math.round(norm*samples);
            const res = evaluateRoadHeight(norm, draft, profileLength);
            const grade = profileLength > 0.1 ? Math.abs(res.slope / profileLength) : 0;
            const underpass = underpassMask[i] === 1;
            if (res.height > maxCurveH) maxCurveH = res.height;
            if (res.height < minCurveH) minCurveH = res.height;
            if (grade * 100 > maxGradePct) maxGradePct = grade * 100;
            curvePts.push({ u:norm,
                x: xForNorm(norm),
                y: yForHeight(res.height),
                height: res.height,
                grade,
                underpass
            });
        }

        if (this.profileStatsSpan) {
            this.profileStatsSpan.textContent = this.jumpPanel ? "Arrastra las puntas para ajustar la altura" : `Máx: ${maxCurveH >= 0 ? "+" : ""}${maxCurveH.toFixed(1)}m · Mín: ${minCurveH >= 0 ? "+" : ""}${minCurveH.toFixed(1)}m · Pendiente: ${maxGradePct.toFixed(1)}% · Clic en pelota azul para crear punto`;
        }

        const crossesGap = (a,b) => jumps.some(j=>a.u<=j.start && b.u>=j.end);
        for (const j of jumps) {
            ctx.fillStyle="#ffb64b1f";
            ctx.fillRect(xForNorm(j.start),padTop,(j.end-j.start)*plotW,plotH);
        }
        // Subtle blue underpass highlight columns where the road passes below another track
        ctx.save();
        for (let i = 0; i < curvePts.length - 1; i++) {
            if (crossesGap(curvePts[i],curvePts[i+1])) continue;
            if (curvePts[i].underpass || curvePts[i + 1].underpass) {
                const segW = Math.max(2, curvePts[i + 1].x - curvePts[i].x + 0.5);
                ctx.fillStyle = "rgba(56, 189, 248, 0.16)";
                ctx.fillRect(curvePts[i].x, padTop, segW, bottomAxisY - padTop);
            }
        }
        ctx.restore();

        // Translucent fill between curve and 0m baseline
        ctx.save();
        ctx.beginPath();
        ctx.moveTo(curvePts[0].x, baseY);
        curvePts.forEach((p,i)=>{
            if (i && crossesGap(curvePts[i-1],p)) {
                ctx.lineTo(curvePts[i-1].x,baseY);
                ctx.lineTo(p.x,baseY);
            }
            ctx.lineTo(p.x,p.y);
        });
        ctx.lineTo(curvePts[curvePts.length - 1].x, baseY);
        ctx.closePath();
        ctx.fillStyle = "rgba(74, 222, 128, 0.10)";
        ctx.fill();
        ctx.restore();

        // Color-coded curve: bright blue for underpasses, green/amber/red for grade elsewhere
        ctx.lineCap = "round";
        for (let i = 0; i < curvePts.length - 1; i++) {
            const a = curvePts[i], b = curvePts[i + 1];
            if (crossesGap(a,b)) continue;
            const isUnder = a.underpass || b.underpass;
            const g = Math.max(a.grade, b.grade);
            ctx.lineWidth = isUnder ? 3.4 : 2.4;
            ctx.strokeStyle = isUnder
                ? "#38bdf8"
                : (g >= 0.15 ? "#f87171" : (g >= 0.06 ? "#fb923c" : "#4ade80"));
            ctx.beginPath();
            ctx.moveTo(a.x, a.y);
            ctx.lineTo(b.x, b.y);
            ctx.stroke();
        }

        // Movable Video-Editor Playhead Scrubber Line & Blue Curve Marker
        const px = xForNorm(this.playheadNorm);
        const pEval = evaluateRoadHeight(this.playheadNorm, draft, profileLength);
        const py = yForHeight(pEval.height);
        const pGrade = profileLength > 0.1 ? (pEval.slope / profileLength) * 100 : 0;

        ctx.save();
        ctx.strokeStyle = "rgba(96, 165, 250, 0.78)";
        ctx.lineWidth = 1.5;
        ctx.beginPath();
        ctx.moveTo(px, 2);
        ctx.lineTo(px, bottomAxisY);
        ctx.stroke();

        // Top Scrubber Cap Handle
        ctx.fillStyle = "#3b82f6";
        ctx.beginPath();
        ctx.moveTo(px - 6, 2);
        ctx.lineTo(px + 6, 2);
        ctx.lineTo(px + 6, 8);
        ctx.lineTo(px, 13);
        ctx.lineTo(px - 6, 8);
        ctx.closePath();
        ctx.fill();
        ctx.restore();

        // Editable Keypoint Circles
        const totalLen = calculateTrackLength(this.settings.points, this.settings.closed);
        keypoints.forEach((kp, idx) => {
            if (this.jumpPanel || jumps.some(j=>kp.distanceNorm>j.start && kp.distanceNorm<j.end)) return;
            const x = xForNorm(kp.distanceNorm);
            const y = yForHeight(kp.height + bankAt(kp.distanceNorm, this.settings).height);
            const isSelected = idx === this.draggedHeightPointIndex || idx === this.selectedHeightPointIndex;

            ctx.beginPath();
            ctx.arc(x, y, isSelected ? 6 : 4.5, 0, Math.PI * 2);
            ctx.fillStyle = isSelected ? "#f59e0b" : "#e2e8f0";
            ctx.fill();
            ctx.strokeStyle = isSelected ? "#ffffff" : "rgba(0, 0, 0, 0.85)";
            ctx.lineWidth = 1.6;
            ctx.stroke();

            const distMeters = Math.round(kp.distanceNorm * totalLen);
            const label = distMeters >= 1000 ? `${(distMeters / 1000).toFixed(1)}km` : `${distMeters}m`;
            ctx.fillStyle = isSelected ? "#fbbf24" : "#778190";
            ctx.font = "9px sans-serif";
            ctx.textAlign = "center";
            ctx.fillText(label, x, bottomAxisY + 12);
        });

        // Editable Overpass Arc Peak Handles (one per autoBridge arc)
        (this.settings.autoBridges || []).forEach((b, k) => {
            const bx = xForNorm(b.upper);
            const bh = evaluateRoadHeight(b.upper, this.settings, profileLength).height;
            const by = yForHeight(bh);
            const isSel = k === this.draggedBridgeIndex || k === this.selectedBridgeIndex;

            ctx.save();
            ctx.beginPath();
            ctx.arc(bx, by, isSel ? 6.5 : 5.2, 0, Math.PI * 2);
            ctx.fillStyle = isSel ? "#f59e0b" : "#06b6d4";
            ctx.fill();
            ctx.strokeStyle = "#ffffff";
            ctx.lineWidth = 1.6;
            ctx.stroke();

            ctx.font = "bold 8.5px sans-serif";
            ctx.fillStyle = "#67e8f9";
            ctx.textAlign = "center";
            ctx.fillText("Arco", bx, Math.max(10, by - 9));
            ctx.restore();
        });

        // Blue Dot for Playhead on the Curve
        ctx.save();
        ctx.fillStyle = "#3b82f6";
        ctx.strokeStyle = "#ffffff";
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.arc(px, py, 6, 0, Math.PI * 2);
        ctx.fill();
        ctx.stroke();

        // Live floating readout next to the vertical scrubber line
        const pDistM = Math.round(this.playheadNorm * totalLen);
        const pDistStr = pDistM >= 1000 ? `${(pDistM / 1000).toFixed(2)} km` : `${pDistM} m`;
        const bankLabel = this.settings.banks?.length ? " · " + bankAt(this.playheadNorm, this.settings).degrees.toFixed(1) + "°" : "";
        const hudStr = jumps.some(j=>this.playheadNorm>j.start && this.playheadNorm<j.end) ? pDistStr+" · Vacío" : `${pDistStr} · ${pEval.height >= 0 ? "+" : ""}${pEval.height.toFixed(1)} m · ${pGrade >= 0 ? "+" : ""}${pGrade.toFixed(1)}%${bankLabel}`;
        ctx.font = "bold 10px sans-serif";
        const hudW = ctx.measureText(hudStr).width;
        const flipLeft = px + hudW + 14 > w - padRight;
        const hudX = flipLeft ? px - hudW - 8 : px + 7;
        ctx.fillStyle = "rgba(15, 23, 42, 0.86)";
        ctx.fillRect(hudX - 3, 4, hudW + 6, 15);
        ctx.fillStyle = "#93c5fd";
        ctx.textAlign = "left";
        ctx.fillText(hudStr, hudX, 15);
        for (const [i, span] of (cached?.path?.spans || []).entries()) {
            const x = xForNorm(span.loop.u);
            ctx.fillStyle = "#ffa84544";
            ctx.fillRect(xForNorm(span.loop.u - span.loop.entry / profileLength), padTop,
                (span.loop.entry + span.loop.exit) * plotW / profileLength, plotH);
            ctx.fillStyle = "#ffc278";
            ctx.textAlign = "center";
            ctx.fillText("↻ " + (i + 1) + " · R " + span.loop.radius + " m", x, padTop + 12);
        }
        ctx.restore();
        for (const j of jumps) for (const u of [j.start,j.end]) {
            const x=xForNorm(u), y=yForHeight(evaluateRoadHeight(u,draft,profileLength).height);
            ctx.fillStyle=u===j.start?"#ffb64b":"#56e4d3";
            const focused = this.jumpPanel?.current?.id===j.id && this.jumpPanel?.cursor===u;
            ctx.strokeStyle=focused?"#fff":"#111a24"; ctx.lineWidth=2;
            ctx.beginPath(); ctx.arc(x,y,this.jumpPanel?7:4,0,Math.PI*2); ctx.fill(); ctx.stroke();
        }
        ctx.textAlign = "start";
        this.updateProfileToolbarReadout();
    }

    // ── Mouse & Touch Event Listeners ────────────────────────────────────────

    public deleteCitySelection() {
        return this.isVisible && this.activeTab === "city" && this.cityEditor.deleteSelection();
    }

    private setupEventListeners() {
        this.canvas.addEventListener("dragover", event => {
            if (this.activeTab !== "city" || !this.cityEditor.acceptsMarkingDrop ||
                !event.dataTransfer?.types.includes(cityMarkingDragType)) return;
            event.preventDefault();
            event.dataTransfer.dropEffect = "copy";
        });
        this.canvas.addEventListener("drop", event => {
            const kind = event.dataTransfer?.getData(cityMarkingDragType);
            if (!kind || this.activeTab !== "city" || !this.cityEditor.acceptsMarkingDrop) return;
            event.preventDefault();
            event.stopPropagation();
            const rect = this.canvas.getBoundingClientRect();
            this.cityEditor.placeMark(kind, this.canvasToWorld(event.clientX - rect.left, event.clientY - rect.top), this.zoom);
        });
        this.canvas.addEventListener("pointerdown", (e) => this.handleCanvasPointerDown(e));
        window.addEventListener("pointermove", (e) => this.handleCanvasPointerMove(e));
        window.addEventListener("pointerup", (e) => this.handleCanvasPointerUp(e));
        this.canvas.addEventListener("lostpointercapture", event => {
            this.jumpPanel?.cancel(event.pointerId);
            this.bankPanel?.cancel(event.pointerId);
            if (this.transformGesture?.pointer === event.pointerId) this.finishTransformGesture(false);
            if (this.checkpointPanel) {
                this.checkpointPanel.end(event.pointerId, false);
                this.schedule2DRedraw();
            }
            if (this.cityPointer === null) return;
            this.cityPointer = null;
            this.cityEditor.cancel();
            this.schedule2DRedraw();
        });
        this.canvas.addEventListener("pointerleave", () => {
            if (this.cityView) { this.cityEditor.leave(); this.schedule2DRedraw(); }
        });
        this.canvas.addEventListener("wheel", (e) => this.handleCanvasWheel(e), { passive: false });
        this.canvas.addEventListener("contextmenu", (e) => {
            e.preventDefault();
            e.stopPropagation();
            this.showTransformControls();
        });

        this.profileCanvas.addEventListener("pointerdown", (e) => {
            const rect = this.profileCanvas.getBoundingClientRect();
            const mouseX = e.clientX - rect.left;
            const mouseY = e.clientY - rect.top;
            const metrics = this.getProfileMetrics(false);

            if (e.button===0 && this.jumpPanel?.beginHeight(e.pointerId,mouseX,mouseY,metrics)) {
                this.activeDragRange = {min:metrics.minH,max:metrics.maxH};
                this.profileCanvas.setPointerCapture(e.pointerId);
                e.preventDefault();
                return;
            }
            if (this.jumpPanel) return;
            // Right-click on an interior keypoint deletes it cleanly
            if (e.button === 2) {
                for (let idx = 1; idx < this.settings.heightPoints.length - 1; idx++) {
                    const kp = this.settings.heightPoints[idx];
                    const x = metrics.xForNorm(kp.distanceNorm);
                    const y = metrics.yForHeight(kp.height + bankAt(kp.distanceNorm, this.settings).height);
                    if (Math.hypot(mouseX - x, mouseY - y) < 12) {
                        this.selectedHeightPointIndex = idx;
                        this.deleteSelectedHeightPoint();
                        return;
                    }
                }
                return;
            }

            // 1. Check existing elevation keypoints first
            let hitIdx = -1;
            let bestHitDist = 13;
            this.settings.heightPoints.forEach((kp, idx) => {
                const x = metrics.xForNorm(kp.distanceNorm);
                const y = metrics.yForHeight(kp.height + bankAt(kp.distanceNorm, this.settings).height);
                const d = Math.hypot(mouseX - x, mouseY - y);
                if (d < bestHitDist) {
                    bestHitDist = d;
                    hitIdx = idx;
                }
            });

            if (hitIdx >= 0) {
                this.draggedHeightPointIndex = hitIdx;
                this.selectedHeightPointIndex = hitIdx;
                this.selectedBridgeIndex = -1;
                this.playheadNorm = this.settings.heightPoints[hitIdx].distanceNorm;
                this.activeDragRange = { min: this.profileRangeMin, max: this.profileRangeMax };
                this.drawProfile();
                this.draw2D();
                return;
            }

            // 1b. Check editable bridge/overpass arc peak handles
            const profileLength = this.getCachedCurveData()?.length || 1;
            const bridges = this.settings.autoBridges || [];
            let hitBridgeIdx = -1;
            let bestBridgeDist = 13;
            bridges.forEach((b, k) => {
                const bx = metrics.xForNorm(b.upper);
                const bh = evaluateRoadHeight(b.upper, this.settings, profileLength).height;
                const by = metrics.yForHeight(bh);
                const d = Math.hypot(mouseX - bx, mouseY - by);
                if (d < bestBridgeDist) {
                    bestBridgeDist = d;
                    hitBridgeIdx = k;
                }
            });

            if (hitBridgeIdx >= 0) {
                this.draggedBridgeIndex = hitBridgeIdx;
                this.selectedBridgeIndex = hitBridgeIdx;
                this.selectedHeightPointIndex = -1;
                this.playheadNorm = bridges[hitBridgeIdx].upper;
                this.activeDragRange = { min: this.profileRangeMin, max: this.profileRangeMax };
                this.drawProfile();
                this.draw2D();
                return;
            }

            // 1c. Click directly on the movable blue ball: if no keypoint exists there, create one and start dragging it
            const px = metrics.xForNorm(this.playheadNorm);
            const pEval = evaluateRoadHeight(this.playheadNorm, this.settings, profileLength);
            const py = metrics.yForHeight(pEval.height);
            if (Math.hypot(mouseX - px, mouseY - py) < 13 && this.findHeightPointNear(this.playheadNorm, 0.015) < 0) {
                this.activeDragRange = { min: this.profileRangeMin, max: this.profileRangeMax };
                this.ensureHeightPointAtPlayhead();
                if (this.selectedHeightPointIndex >= 0) {
                    this.draggedHeightPointIndex = this.selectedHeightPointIndex;
                    this.selectedBridgeIndex = -1;
                }
                return;
            }

            // 2. Otherwise scrub the movable video-editor playhead along the road
            this.isScrubbingProfile = true;
            this.selectedBridgeIndex = -1;
            this.playheadNorm = metrics.normForX(mouseX);
            const nearIdx = this.findHeightPointNear(this.playheadNorm, 0.012);
            this.selectedHeightPointIndex = nearIdx;
            this.drawProfile();
            this.draw2D();
        });

        this.profileCanvas.addEventListener("lostpointercapture", e=>{
            if (this.jumpPanel?.finishHeight(e.pointerId,true)) this.activeDragRange=null;
        });
        this.profileCanvas.addEventListener("dblclick", (e) => {
            if (this.jumpPanel) return;
            const rect = this.profileCanvas.getBoundingClientRect();
            const mouseX = e.clientX - rect.left;
            const mouseY = e.clientY - rect.top;
            const metrics = this.getProfileMetrics(false);
            this.playheadNorm = metrics.normForX(mouseX);
            const rawH = metrics.heightForY(mouseY);
            const hVal = Math.max(-80, Math.min(120, Math.round(rawH * 10) / 10));
            this.setOrCreateHeightAtPlayhead(hVal);
        });

        this.profileCanvas.addEventListener("contextmenu", (e) => {
            e.preventDefault();
            e.stopPropagation();
        });

        window.addEventListener("pointermove", (e) => {
            if (this.jumpPanel?.moveHeight(e.pointerId,e.clientY-this.profileCanvas.getBoundingClientRect().top,this.getProfileMetrics(false))) return;
            if (this.isScrubbingProfile) {
                const rect = this.profileCanvas.getBoundingClientRect();
                const mouseX = e.clientX - rect.left;
                const metrics = this.getProfileMetrics(false);
                this.playheadNorm = metrics.normForX(mouseX);
                this.selectedHeightPointIndex = this.findHeightPointNear(this.playheadNorm, 0.012);
                this.scheduleProfileScrubRedraw();
                return;
            }

            if (this.draggedHeightPointIndex >= 0) {
                const rect = this.profileCanvas.getBoundingClientRect();
                const mouseX = e.clientX - rect.left;
                const mouseY = e.clientY - rect.top;
                const metrics = this.getProfileMetrics(false);
                const rawHeight = Math.max(-80, Math.min(120, metrics.heightForY(mouseY)));
                const roundedHeight = Math.round(rawHeight * 10) / 10;

                const keypoints = this.settings.heightPoints;
                const idx = this.draggedHeightPointIndex;
                if (!keypoints[idx]) return;
                keypoints[idx].height = roundedHeight - bankAt(keypoints[idx].distanceNorm, this.settings).height;

                // Allow moving interior keypoints horizontally along the track between adjacent nodes
                if (idx > 0 && idx < keypoints.length - 1) {
                    const prevNorm = keypoints[idx - 1].distanceNorm;
                    const nextNorm = keypoints[idx + 1].distanceNorm;
                    const minNorm = prevNorm + 0.015;
                    const maxNorm = nextNorm - 0.015;
                    if (maxNorm > minNorm) {
                        const targetNorm = Math.max(minNorm, Math.min(maxNorm, metrics.normForX(mouseX)));
                        keypoints[idx].distanceNorm = Math.round(targetNorm * 1000) / 1000;
                    }
                    this.playheadNorm = keypoints[idx].distanceNorm;
                } else {
                    this.playheadNorm = keypoints[idx].distanceNorm;
                }

                // On closed circuits, keep start and end heights in sync
                if (this.settings.closed) {
                    if (idx === 0) {
                        keypoints[keypoints.length - 1].height = roundedHeight;
                    } else if (idx === keypoints.length - 1) {
                        keypoints[0].height = roundedHeight;
                    }
                }

                this.hasPendingHeightCommit = true;
                this.scheduleHeightDragPreview();
                return;
            }

            if (this.draggedBridgeIndex >= 0) {
                const rect = this.profileCanvas.getBoundingClientRect();
                const mouseY = e.clientY - rect.top;
                const metrics = this.getProfileMetrics(false);
                const rawHeight = Math.max(-80, Math.min(120, metrics.heightForY(mouseY)));
                this.setBridgeArcHeight(this.draggedBridgeIndex, rawHeight, true);
                this.hasPendingHeightCommit = true;
                this.scheduleHeightDragPreview();
            }
        });

        window.addEventListener("pointerup", e => {
            if (this.jumpPanel?.finishHeight(e.pointerId)) {
                this.activeDragRange=null;
                this.drawProfile();
                return;
            }
            if (this.isScrubbingProfile) {
                this.isScrubbingProfile = false;
            }
            const hadHeightDrag = this.draggedHeightPointIndex >= 0;
            const hadBridgeDrag = this.draggedBridgeIndex >= 0;
            if (hadHeightDrag || hadBridgeDrag) {
                this.draggedHeightPointIndex = -1;
                this.draggedBridgeIndex = -1;
                this.activeDragRange = null;
                if (this.dragPreviewRafId && typeof cancelAnimationFrame === "function") {
                    cancelAnimationFrame(this.dragPreviewRafId);
                    this.dragPreviewRafId = 0;
                }
                if (this.hasPendingHeightCommit) {
                    this.hasPendingHeightCommit = false;
                    if (this.syncToRoadObject()) {
                        this.pushHistory();
                    }
                } else {
                    this.pushHistory();
                }
                this.drawProfile();
                this.draw2D();
            }
        });
    }

    private scheduleProfileScrubRedraw() {
        if (this.scrubRafId) return;
        const schedule = typeof requestAnimationFrame === "function" ? requestAnimationFrame : (cb: FrameRequestCallback) => setTimeout(cb, 0) as unknown as number;
        this.scrubRafId = schedule(() => {
            this.scrubRafId = 0;
            this.drawProfile();
            this.draw2D();
        });
    }

    private scheduleHeightDragPreview() {
        if (this.dragPreviewRafId) return;
        const schedule = typeof requestAnimationFrame === "function" ? requestAnimationFrame : (cb: FrameRequestCallback) => setTimeout(cb, 0) as unknown as number;
        this.dragPreviewRafId = schedule(() => {
            this.dragPreviewRafId = 0;
            // Smooth visual update only (defers Rapier collider & spatial-hash planRoad until pointerup)
            this.currentRoad?.updateRoad(this.settings, { skipPhysics: true, skipTexture: true });
            this.drawProfile();
            this.draw2D();
        });
    }

    private handleCanvasPointerDown(e: PointerEvent) {
        if (!this.isVisible) return;
        const rect = this.canvas.getBoundingClientRect();
        const mx = e.clientX - rect.left;
        const my = e.clientY - rect.top;

        if (e.button === 1 || e.button === 2) {
            this.isPanning = true;
            this.lastMousePos = { x: e.clientX, y: e.clientY };
            return;
        }

        if (this.activeTab === "transform") {
            if (e.button === 0 && !this.transformGesture) this.startTransformGesture(e.pointerId, mx, my);
            return;
        }

        if (this.cityView) {
            if (this.activeTab === "city" && e.button === 0 && this.cityPointer === null &&
                this.cityEditor.pointerDown(this.canvasToWorld(mx, my), this.zoom, e.shiftKey)) {
                this.cityPointer = e.pointerId;
                this.canvas.setPointerCapture(e.pointerId);
                this.schedule2DRedraw();
            }
            return;
        }

        if (this.activeTab === "jumps") {
            if (this.jumpPanel?.brush && e.button === 0) {
                this.canvas.setPointerCapture(e.pointerId);
                this.jumpPanel.onPlan(e.pointerId,this.canvasToWorld(mx,my),this.zoom,true);
            }
            return;
        }
        if (this.bankPanel?.brush && e.button === 0) {
            this.canvas.setPointerCapture(e.pointerId);
            this.bankPanel.onPlan(e.pointerId, this.canvasToWorld(mx,my), this.zoom, true);
            return;
        }
        if (this.activeTab === "loops") {
            const pos = this.canvasToWorld(mx, my);
            if (e.button === 0) this.loopPanel?.pointer(pos.x, pos.z, this.zoom, true);
            return;
        }
        if (this.activeTab === "checkpoints") {
            this.checkpointPanel?.down(e, { x: mx, y: my }, this.canvasToWorld(mx, my), this.zoom);
            return;
        }
        if (this.activeMode === "draw") {
            this.isDrawing = true;
            const worldPt = this.canvasToWorld(mx, my);
            this.drawPoints = [{ x: worldPt.x, y: 0, z: worldPt.z }];
            this.draw2D();
        } else if (this.activeMode === "points") {
            const hitIdx = this.hitTestPoint(mx, my);
            if (hitIdx >= 0) {
                this.selectedPointIndex = hitIdx;
                this.draggedPointIndex = hitIdx;
            } else {
                const worldPt = this.canvasToWorld(mx, my);
                this.pushHistory();
                this.settings.points.push({ x: worldPt.x, y: 0, z: worldPt.z });
                this.selectedPointIndex = this.settings.points.length - 1;
                this.syncToRoadObject();
            }
            this.draw2D();
        }
    }

    private handleCanvasPointerMove(e: PointerEvent) {
        if (!this.isVisible) return;
        const rect = this.canvas.getBoundingClientRect();
        const mx = e.clientX - rect.left;
        const my = e.clientY - rect.top;

        if (this.isPanning) {
            const dx = e.clientX - this.lastMousePos.x;
            const dy = e.clientY - this.lastMousePos.y;
            this.panX -= dx / this.zoom;
            this.panZ -= dy / this.zoom;
            this.lastMousePos = { x: e.clientX, y: e.clientY };
            this.schedule2DRedraw();
            return;
        }

        if (this.activeTab === "transform") {
            if (this.transformGesture?.pointer === e.pointerId) this.moveTransformGesture(mx, my);
            return;
        }

        if (this.cityView) {
            if (this.activeTab === "city" && (this.cityPointer === e.pointerId || (this.cityPointer === null && e.target === this.canvas))) {
                this.cityEditor.move(this.canvasToWorld(mx, my), this.zoom);
                this.schedule2DRedraw();
            }
            return;
        }

        if (this.activeTab === "jumps") {
            if (e.target === this.canvas) this.jumpPanel?.onPlan(e.pointerId,this.canvasToWorld(mx,my),this.zoom,false);
            return;
        }
        if (this.bankPanel?.brush && e.target === this.canvas) {
            this.bankPanel.onPlan(e.pointerId, this.canvasToWorld(mx,my), this.zoom, false);
            return;
        }
        if (this.activeTab === "loops") {
            if (e.target === this.canvas) {
                const pos = this.canvasToWorld(mx, my);
                this.loopPanel?.pointer(pos.x, pos.z, this.zoom, false);
                this.schedule2DRedraw();
            }
            return;
        }
        if (this.activeTab === "checkpoints") {
            if (this.checkpointPanel?.move(e.pointerId, this.canvasToWorld(mx, my))) this.schedule2DRedraw();
            return;
        }
        if (this.isDrawing) {
            const worldPt = this.canvasToWorld(mx, my);
            this.currentDrawMousePos = worldPt;
            const last = this.drawPoints[this.drawPoints.length - 1];
            const dist = Math.hypot(worldPt.x - last.x, worldPt.z - last.z);

            if (dist > Math.max(0.3, Math.min(2, this.settings.width / 8))) {
                this.drawPoints.push({ x: worldPt.x, y: 0, z: worldPt.z });
            }
            this.schedule2DRedraw();
            return;
        }

        if (this.draggedPointIndex >= 0) {
            const worldPt = this.canvasToWorld(mx, my);
            this.settings.points[this.draggedPointIndex].x = worldPt.x;
            this.settings.points[this.draggedPointIndex].z = worldPt.z;
            this.hasPendingPointCommit = true;
            this.schedulePointDragPreview();
            return;
        }

        const hitIdx = this.hitTestPoint(mx, my);
        if (hitIdx !== this.hoveredPointIndex) {
            this.hoveredPointIndex = hitIdx;
            this.draw2D();
        }
    }

    private schedule2DRedraw() {
        if (this.canvasRafId) return;
        const schedule = typeof requestAnimationFrame === "function" ? requestAnimationFrame : (cb: FrameRequestCallback) => setTimeout(cb, 0) as unknown as number;
        this.canvasRafId = schedule(() => {
            this.canvasRafId = 0;
            this.draw2D();
        });
    }

    private schedulePointDragPreview() {
        if (this.pointDragRafId) return;
        const schedule = typeof requestAnimationFrame === "function" ? requestAnimationFrame : (cb: FrameRequestCallback) => setTimeout(cb, 0) as unknown as number;
        this.pointDragRafId = schedule(() => {
            this.pointDragRafId = 0;
            this.currentRoad?.updateRoad(this.keepDrawnRoadPosition(this.settings), { skipPhysics: true, skipTexture: true });
            this.pointPreviewApplied = !!this.currentRoad;
            this.draw2D();
        });
    }

    private handleCanvasPointerUp(e: PointerEvent) {
        this.jumpPanel?.end(e.pointerId);
        this.bankPanel?.end(e.pointerId);
        this.checkpointPanel?.end(e.pointerId, this.isVisible);
        if (this.transformGesture?.pointer === e.pointerId) {
            this.finishTransformGesture(true);
            return;
        }
        if (this.cityPointer === e.pointerId) {
            this.cityPointer = null;
            if (this.isVisible && this.activeTab === "city") {
                const rect = this.canvas.getBoundingClientRect();
                this.cityEditor.pointerUp(this.canvasToWorld(e.clientX - rect.left, e.clientY - rect.top), this.zoom);
            }
            return;
        }
        if (this.isPanning) {
            this.isPanning = false;
        }

        if (this.isDrawing) {
            this.isDrawing = false;
            this.currentDrawMousePos = null;
            const plan = planFreehandRoad(this.drawPoints, { ...this.settings, loops: [], banks: [], jumps: [] });
            this.drawPoints = [];
            if (plan.ok) {
                this.settings = plan.settings;
                if (this.syncToRoadObject()) this.pushHistory();
            } else {
                this.showPathMessage(plan.message);
            }
            this.draw2D();
            this.drawProfile();
        }

        if (this.draggedPointIndex >= 0) {
            this.draggedPointIndex = -1;
            if (this.pointDragRafId && typeof cancelAnimationFrame === "function") {
                cancelAnimationFrame(this.pointDragRafId);
                this.pointDragRafId = 0;
            }
            if (this.hasPendingPointCommit) {
                this.hasPendingPointCommit = false;
                if (this.syncToRoadObject()) {
                    this.pushHistory();
                }
            } else {
                this.pushHistory();
            }
            this.draw2D();
            this.drawProfile();
        }
    }

    private handleCanvasWheel(e: WheelEvent) {
        e.preventDefault();
        const factor = e.deltaY < 0 ? 1.15 : 0.87;
        this.adjustZoom(factor, e.clientX, e.clientY);
    }

    private adjustZoom(factor: number, centerX?: number, centerY?: number) {
        const oldZoom = this.zoom;
        const newZoom = Math.max(0.5, Math.min(25.0, this.zoom * factor));
        if (Math.abs(newZoom - oldZoom) < 0.001) return;

        if (centerX !== undefined && centerY !== undefined) {
            const rect = this.canvas.getBoundingClientRect();
            const mouseX = centerX - rect.left;
            const mouseY = centerY - rect.top;
            const worldBefore = this.canvasToWorld(mouseX, mouseY);

            this.zoom = newZoom;
            const worldAfter = this.canvasToWorld(mouseX, mouseY);

            this.panX += (worldBefore.x - worldAfter.x);
            this.panZ += (worldBefore.z - worldAfter.z);
        } else {
            this.zoom = newZoom;
        }

        this.draw2D();
    }

    private hitTestPoint(cx: number, cy: number): number {
        const points = this.settings.points;
        for (let i = 0; i < points.length; i++) {
            const pt = this.worldToCanvas(points[i].x, points[i].z);
            const dist = Math.hypot(cx - pt.x, cy - pt.y);
            if (dist <= 14) return i;
        }
        return -1;
    }

    // ── Track Manipulations & Undo / Redo ─────────────────────────────────────

    private pushHistory() {
        const state = JSON.stringify(this.settings);
        if (this.historyIndex >= 0 && this.history[this.historyIndex] === state) return;
        this.history = this.history.slice(0, this.historyIndex + 1);
        this.history.push(state);
        this.historyIndex = this.history.length - 1;
    }

    public undo() {
        if (this.activeTab === "city" && !this.settings.city) return;
        if (this.historyIndex > 0) {
            this.historyIndex--;
            this.settings = JSON.parse(this.history[this.historyIndex]);
            if (this.settings.city) {
                this.cityEditor.reset(this.settings.city);
                this.updateSidebarContent();
            }
            this.selectedHeightPointIndex = -1;
            this.syncToRoadObject(true);
            if (this.activeTab === "checkpoints" || this.activeTab === "loops" || this.activeTab === "jumps" || this.activeTab === "heights") this.updateSidebarContent();
            this.draw2D();
            this.drawProfile();
        }
    }

    public redo() {
        if (this.activeTab === "city" && !this.settings.city) return;
        if (this.historyIndex < this.history.length - 1) {
            this.historyIndex++;
            this.settings = JSON.parse(this.history[this.historyIndex]);
            if (this.settings.city) {
                this.cityEditor.reset(this.settings.city);
                this.updateSidebarContent();
            }
            this.selectedHeightPointIndex = -1;
            this.syncToRoadObject(true);
            if (this.activeTab === "checkpoints" || this.activeTab === "loops" || this.activeTab === "jumps" || this.activeTab === "heights") this.updateSidebarContent();
            this.draw2D();
            this.drawProfile();
        }
    }

    public invertDirection() {
        this.pushHistory();
        if (this.settings.closed && this.settings.points.length > 2) {
            this.settings.points = [this.settings.points[0], ...this.settings.points.slice(1).reverse()];
        } else {
            this.settings.points.reverse();
        }
        if (this.settings.structures?.sections) {
            this.settings.structures.sections = this.settings.structures.sections.map(section => ({
                ...section, start: 1 - section.end, end: 1 - section.start
            }));
        }
        this.settings.jumps = (this.settings.jumps ?? []).map(j=>({
            id:j.id, start:1-j.end, end:1-j.start, launch:{...j.landing,angle:-j.landing.angle},
            landing:{...j.launch,angle:-j.launch.angle}
        })).reverse();
        for (const bank of this.settings.banks || []) {
            [bank.start, bank.end] = [1 - bank.end, 1 - bank.start];
            if (Math.abs(bank.angle) < 360) bank.angle *= -1;
        }
        for (const loop of this.settings.loops || []) {
            loop.u = 1 - loop.u;
            [loop.entry, loop.exit] = [loop.exit, loop.entry];
            loop.rise = -loop.rise;
        }
        for (const point of this.settings.checkpoints?.manual ?? []) point.u = 1 - point.u;
        this.settings.crossingOrderReversed = !this.settings.crossingOrderReversed;
        if (this.syncToRoadObject()) this.pushHistory();
        if (this.activeTab === "heights" || this.activeTab === "jumps") this.updateSidebarContent();
        this.draw2D();
        this.drawProfile();
    }

    public clearTrack() {
        if (confirm("¿Estás seguro de que deseas borrar el trazado de la pista?")) {
            this.pushHistory();
            this.settings.points = [];
            this.settings.loops = [];
            this.settings.banks = [];
            this.settings.jumps = [];
            this.settings.autoBridges = [];
            if (this.settings.structures) this.settings.structures.sections = [];
            this.settings.bridgeCustomHeights = [];
            this.settings.heightPoints = [
                { distanceNorm: 0.0, height: 0 },
                { distanceNorm: 1.0, height: 0 }
            ];
            this.playheadNorm = 0.0;
            this.selectedHeightPointIndex = -1;
            this.selectedBridgeIndex = -1;
            this.syncToRoadObject();
            this.draw2D();
            this.drawProfile();
        }
    }

    public fitViewToTrack() {
        const city = this.cityEditor.city;
        const points = this.activeTab === "transform" ? [] : this.cityView ? [
            ...city.streets.flatMap(s => [s.a, s.b]),
            ...city.roundabouts.flatMap(r => [
                { x: r.center.x - r.radius, z: r.center.z - r.radius },
                { x: r.center.x + r.radius, z: r.center.z + r.radius }
            ])
        ] : [...this.settings.points];
        if (this.activeTab === "transform" && this.currentRoad) {
            const bounds = this.roadContext.project(this.currentRoad, this.editorFrame()).bounds;
            if (!bounds.isEmpty()) points.push(bounds.min, bounds.max);
        }
        if (this.showRoadContext) {
            const frame = this.editorFrame();
            for (const road of this.contextRoads()) {
                const bounds = this.roadContext.project(road, frame).bounds;
                if (!bounds.isEmpty()) points.push(bounds.min, bounds.max);
            }
        }
        const mapInfo = this.getMapBoundsInfo();

        const frame = this.editorFrame();
        const mapCorners = [mapInfo.minX, mapInfo.maxX].flatMap(x =>
            [mapInfo.minZ, mapInfo.maxZ].map(z => new THREE.Vector3(x, 0, z).applyMatrix4(frame)));
        let minX = Math.min(...mapCorners.map(point => point.x));
        let maxX = Math.max(...mapCorners.map(point => point.x));
        let minZ = Math.min(...mapCorners.map(point => point.z));
        let maxZ = Math.max(...mapCorners.map(point => point.z));

        if (points && points.length > 0) {
            points.forEach(p => {
                if (p.x < minX) minX = p.x;
                if (p.x > maxX) maxX = p.x;
                if (p.z < minZ) minZ = p.z;
                if (p.z > maxZ) maxZ = p.z;
            });
        }

        minX = Math.min(minX, -20);
        maxX = Math.max(maxX, 20);
        minZ = Math.min(minZ, -20);
        maxZ = Math.max(maxZ, 20);

        this.panX = (minX + maxX) / 2;
        this.panZ = (minZ + maxZ) / 2;

        const w = this.canvas.width || 800;
        const h = this.canvas.height || 600;
        const spanX = Math.max(40, maxX - minX + 40);
        const spanZ = Math.max(40, maxZ - minZ + 40);

        this.zoom = Math.min(w / spanX, h / spanZ) * 0.85;
        this.draw2D();
    }

    // ── Synchronization with 3D Scene ────────────────────────────────────────

    public openCheckpoints(road: RoadTrackObject) {
        this.activeTab = "checkpoints";
        this.open(road);
    }

    public showTransformControls() {
        this.finishTransformGesture(false);
        this.cityEditor.cancel();
        const previous = this.editorFrame();
        this.activeTab = "transform";
        this.transferRoadView(previous);
        this.updateSidebarContent();
        this.draw2D();
    }

    private showPathMessage(message: string) {
        if (!this.pathMessage) return;
        this.pathMessage.textContent = message;
        this.pathMessage.style.display = message ? "block" : "none";
    }

    private applyCityEdit(city: CityStreetNetwork, elevation?: number) {
        const firstEdit = !this.settings.city;
        if (firstEdit) {
            if (!city.streets.length && !city.roundabouts.length) return;
            const fresh = { ...getDefaultRoadSettings(), city: { ...city, streets: [], roundabouts: [] },
                name: "Calles de ciudad", points: [], closed: false, elevation: elevation ?? 0.04,
                worldPosition: { x: 0, y: elevation ?? 0.04, z: 0 }, worldRotation: { x: 0, y: 0, z: 0 } };
            if (this.pristineNewRoad && this.currentRoad && this.history.length === 1
                && JSON.stringify(this.settings) === this.history[0]) {
                this.settings = fresh;
                this.history = [];
                this.historyIndex = -1;
                this.pushHistory();
            } else {
                const view = { zoom: this.zoom, panX: this.panX, panZ: this.panZ };
                this.constructionMenu.createNewRoadTrack(fresh);
                Object.assign(this, view);
            }
            this.trackNameInput.value = this.settings.name;
        }
        const next = { ...this.settings, city };
        this.currentRoad?.updateRoad(structuredClone(next));
        this.settings = next;
        this.pristineNewRoad = false;
        this.lastValidSettings = structuredClone(next);
        this.pushHistory();
        if (firstEdit) {
            this.cityEditor.city = city;
            this.updateSidebarContent();
            const node = this.game?.editorHierarchy?.getNode(this.currentRoad?.userData.uuid);
            if (node) node.name = node.customName = this.settings.name;
            this.game?.editorExplorer?.renderTree();
        }
    }

    private keepDrawnRoadPosition(settings: RoadTrackSettings) {
        const previous = this.lastValidSettings;
        if (!previous || !settings.worldPosition) return settings;
        const oldCenter = calculatePointsCenter(previous.points);
        const newCenter = calculatePointsCenter(settings.points);
        const delta = new THREE.Vector3(newCenter.x - oldCenter.x, 0, newCenter.z - oldCenter.z);
        const rotation = settings.worldRotation;
        if (rotation) delta.applyEuler(new THREE.Euler(rotation.x, rotation.y, rotation.z));
        const { x, y, z } = settings.worldPosition;
        return { ...settings, worldPosition: { x: x + delta.x, y: y + delta.y, z: z + delta.z } };
    }

    public syncToRoadObject(restorePose = false): boolean {
        this.pristineNewRoad = false;
        if (this.settings.city) {
            this.currentRoad?.updateRoad(structuredClone(this.settings));
            this.lastValidSettings = structuredClone(this.settings);
            this.syncTransformInputs();
            return true;
        }
        // The preview edits a detached draft: rejected changes never mutate the
        // committed mesh, its collider or the serialized settings.
        const geometryKey = (v) => JSON.stringify([v.points, v.width, v.closed, v.banking, v.curbHeight, v.heightPoints, v.bridgeCustomHeights, v.jumps, v.banks, v.pathVersion, v.crossingOrderReversed]);
        const previous = this.lastValidSettings || this.currentRoad?.roadSettings;
        if (this.settings.points.length && (!previous || geometryKey(previous) !== geometryKey(this.settings))) {
            const plan = planRoad(this.settings);
            if (!plan.ok) {
                this.showPathMessage(plan.message + " Se conserva la última carretera válida.");
                if (this.lastValidSettings) this.settings = structuredClone(this.lastValidSettings);
                if (this.pointPreviewApplied) this.currentRoad?.updateRoad(structuredClone(this.settings));
                this.pointPreviewApplied = false;
                this.updateSidebarContent();
                this.drawProfile();
                return false;
            }
            this.settings = plan.settings;
        }
        const loopError = checkLoops(this.settings) ||
            (this.settings.jumps?.length && checkJumps(this.settings,createRoadCurve(this.settings).getLength())) ||
            (this.settings.banks?.length && checkBanks(this.settings, createRoadCurve(this.settings).getLength()));
        if (loopError) {
            this.showPathMessage(loopError);
            this.settings = structuredClone(previous);
            this.currentRoad?.updateRoad(structuredClone(previous));
            this.pointPreviewApplied = false;
            this.updateSidebarContent();
            this.drawProfile();
            return false;
        }
        if (!restorePose) this.settings = this.keepDrawnRoadPosition(this.settings);
        this.currentRoad?.updateRoad(structuredClone(this.settings));
        if (this.currentRoad && (restorePose || (previous?.points.length < 2) !== (this.settings.points.length < 2))) {
            roadRaceChanged(this.currentRoad, previous?.checkpoints);
            if (restorePose) this.game.broadcastObjectUpdate?.(this.currentRoad);
        }
        this.pointPreviewApplied = false;
        this.invalidateEditorCaches();
        this.renderStructureTimeline(this.getCachedCurveData()?.length || 0);
        this.lastValidSettings = structuredClone(this.settings);
        this.syncTransformInputs();
        this.jumpPanel?.sync(this.settings);
        this.bankPanel?.sync(this.settings);
        const count = this.settings.autoBridges?.length || 0;
        this.showPathMessage(count ? `${count} cruce(s) a distinto nivel: el tramo más reciente pasa por arriba; ${this.settings.structures?.tunnel !== "none" && this.settings.structures?.tunnel ? "cubierta configurada en el tramo inferior." : "paso libre mínimo de 5 m."}` : "");
        return true;
    }
}
