import { byKind } from "../map/byKind";
import {makePaintWidget,paintDefaults} from "../paint/PaintHUD";
import { paintDirection } from "./modules/RaceDirectionHUD";
import type { RaceDirection } from "../checkpoints/RaceGuidance";
import { createRaceWidget, ensureRaceHUDDefaults, isRaceHUDId, paintRaceWidget, type RaceCard, type RaceHUDId } from "./modules/RaceHUD";
import { VehicleHUDWidget, ensureVehicleHUDDefaults, isVehicleHUDId, vehicleShowKey, type VehicleHUDData, type VehicleHUDId } from './modules/VehicleHUD';
import { animate } from 'animejs'
import type { HUDConfig, UIPosition, UIPositionObject } from '../types'
import { EDITOR_MOBILE_TOOL_ACTIONS } from '../editor/explorer/EditorActionCatalog'
import {
    applyResponsivePosition,
    applyViewportConstraint,
    clamp,
    fitLength,
    getViewportMetrics,
    hasViewportConstraint,
    keepElementInsideContainer,
    resolveAnchoredPosition,
    scaleHUDValue,
    scalePixelPosition
} from './modules/HUDResponsiveUtils'

function ensureStaminaHUDDefaults(hudSettings: any) {
    if (!hudSettings) return;

    if (hudSettings.showStamina === undefined) {
        hudSettings.showStamina = true;
    }
    if (hudSettings.staminaStyle === undefined) {
        hudSettings.staminaStyle = 'bar';
    }
    if (!hudSettings.staminaPos) {
        hudSettings.staminaPos = {
            left: "33.69%",
            top: "94.77%"
        };
    }
    if (hudSettings.staminaShowText === undefined) {
        hudSettings.staminaShowText = false;
    }
    if (hudSettings.staminaOrientation === undefined) {
        hudSettings.staminaOrientation = "horizontal";
    }
    if (hudSettings.staminaWidth === undefined) {
        hudSettings.staminaWidth = 277;
    }
    if (hudSettings.staminaHeight === undefined) {
        hudSettings.staminaHeight = 5;
    }

    if (hudSettings.layerOrder && !hudSettings.layerOrder.includes('stamina')) {
        const idx = hudSettings.layerOrder.indexOf('inventory');
        if (idx !== -1) {
            hudSettings.layerOrder.splice(idx, 0, 'stamina');
        } else {
            hudSettings.layerOrder.push('stamina');
        }
    }

    if (!hudSettings.hudAnchors) {
        hudSettings.hudAnchors = {};
    }
    if (!hudSettings.hudAnchors.stamina) {
        hudSettings.hudAnchors.stamina = {
            parentId: "inventory",
            pos: {
                left: "5.912%",
                top: "63.000%"
            }
        };
    }
}

export function isMobileTouchDevice(): boolean {
    if (typeof window === "undefined" || typeof navigator === "undefined") return false;

    // 1. Explicit query param overrides (?touch=1 or ?touch=0)
    try {
        const urlParams = new URLSearchParams(window.location.search);
        if (urlParams.get("touch") === "1" || urlParams.get("mobile") === "1") return true;
        if (urlParams.get("touch") === "0" || urlParams.get("mobile") === "0") return false;
    } catch {
        // Ignore in test or non-browser environments
    }

    // 2. Explicit user localStorage preference
    try {
        const pref = window.localStorage?.getItem("viper_touch_controls");
        if (pref === "enabled") return true;
        if (pref === "disabled") return false;
    } catch {
        // Ignore
    }

    const ua = navigator.userAgent || "";

    // Check for explicit mobile user agents (phones, tablets, mobile browsers)
    const isMobileUA = /Android|webOS|iPhone|iPad|iPod|BlackBerry|IEMobile|Opera Mini|Mobile/i.test(ua)
        || (navigator.platform === "MacIntel" && navigator.maxTouchPoints > 1);

    const viewportWidth = window.visualViewport?.width || window.innerWidth || 1920;
    const viewportHeight = window.visualViewport?.height || window.innerHeight || 1080;
    const isSmallScreen = viewportWidth <= 920 && viewportHeight <= 540;

    // Desktop platforms (Windows, macOS, Linux desktop):
    // If running on a desktop operating system (like Windows PC, macOS, Linux) and not on a tiny screen:
    // It is a PC/Laptop! Even if it has a touchscreen or pen tablet (navigator.maxTouchPoints > 0),
    // we MUST NOT display on-screen mobile touch D-pads or touch buttons.
    const isWindowsPC = /Windows NT|Win64|WOW64|Win32/i.test(ua);
    const isDesktopMac = /Macintosh/i.test(ua) && navigator.maxTouchPoints <= 1;
    const isDesktopLinux = /Linux/i.test(ua) && !/Android/i.test(ua);

    if ((isWindowsPC || isDesktopMac || isDesktopLinux) && !isSmallScreen) {
        return false;
    }

    // Check pointer capabilities
    const hasFinePointer = Boolean(window.matchMedia?.("(pointer: fine)").matches);
    const hasCoarsePointer = Boolean(window.matchMedia?.("(pointer: coarse)").matches);

    // If mouse / fine pointer is primary on a non-mobile UA, do not show touch controls
    if (!isMobileUA && hasFinePointer && !isSmallScreen) {
        return false;
    }

    const hasTouch = (navigator.maxTouchPoints > 0) || ("ontouchstart" in window);
    if (!hasTouch) return false;

    // True mobile operating system with touch
    if (isMobileUA && hasTouch) return true;

    // Touch device without any mouse / fine pointer attached
    if (hasCoarsePointer && !hasFinePointer && hasTouch) return true;

    // Compact screen without mouse
    if (isSmallScreen && hasTouch && !hasFinePointer) return true;

    return false;
}
export class GameHUD {
    private paintWidget?:HTMLElement;
    private hasFarmingCounters = true;
    private raceWidgets = new Map<RaceHUDId, HTMLElement>();
    private standings: RaceCard[] = [];
    private direction?: RaceDirection;
    private notice?: RaceCard;
    private noticeTimer?: number;
    private vehicleWidgets = new Map<VehicleHUDId, VehicleHUDWidget>();
    private lastVehicle: VehicleHUDData | null = null;
    container: HTMLElement;
    timerElement: HTMLElement | null;
    healthElement: HTMLElement | null;
    jumpElement: HTMLElement | null;
    staminaElement: HTMLElement | null;
    inventoryElement: HTMLElement | null;
    settings: HUDConfig;
    resizeTimer: number | null;
    layoutFrameId: number | null;
    lastHealth: { current: number; max: number } | null;
    lastJump: { current: number; max: number } | null;
    lastStamina: { current: number; max: number } | null;
    onViewportChange: () => void;
    isDestroyed: boolean;
    game: any;
    private mobileControls: HTMLElement | null = null;
    private mobilePointerIds = new Set<number>();
    private mobileEvents: AbortController | null = null;

    constructor() {
        this.container = document.createElement('div')
        this.container.id = 'game-hud-layer'
        this.container.style.cssText = `
            position: fixed; top: 0; left: 0; width: 100%; height: 100%;
            overflow: hidden;
            pointer-events: none; z-index: 800;
        `
        document.body.appendChild(this.container)

        this.timerElement = null
        this.healthElement = null
        this.jumpElement = null
        this.staminaElement = null
        this.inventoryElement = null

        this.settings = {}
        this.resizeTimer = null
        this.layoutFrameId = null
        this.lastHealth = null
        this.lastJump = null
        this.lastStamina = null
        this.isDestroyed = false

        this.onViewportChange = () => {
            if (this.isDestroyed) return
            if (this.resizeTimer !== null) window.clearTimeout(this.resizeTimer)
            this.resizeTimer = window.setTimeout(() => {
                this.resizeTimer = null
                if (!this.isDestroyed && this.settings) this.createHUD(this.settings)
            }, 80)
        }

        window.addEventListener('resize', this.onViewportChange)
        window.visualViewport?.addEventListener('resize', this.onViewportChange)
        window.visualViewport?.addEventListener('scroll', this.onViewportChange)
    }

    createHUD(settings: HUDConfig) {
        if (this.isDestroyed) return
        this.settings = settings || {};
        this.updateMobileControls();
        ensureStaminaHUDDefaults(this.settings);
        ensureVehicleHUDDefaults(this.settings);
        ensureRaceHUDDefaults(this.settings);
        paintDefaults(this.settings);
        this.paintWidget?.remove();
        this.paintWidget=undefined;
        for (const widget of this.raceWidgets.values()) widget.remove();
        this.raceWidgets.clear();
        for (const widget of this.vehicleWidgets.values()) widget.destroy();
        this.vehicleWidgets.clear();
        const sharedInventory = document.getElementById('inventory-container')

        // Hide HUD check based on player role profile
        const profile = this.game?.playerConfigManager?.getCurrentProfile?.();
        if (profile?.hideHUD) {
            if (this.healthElement) { this.healthElement.remove(); this.healthElement = null; }
            if (this.jumpElement) { this.jumpElement.remove(); this.jumpElement = null; }
            if (this.staminaElement) { this.staminaElement.remove(); this.staminaElement = null; }
            if (this.inventoryElement && this.inventoryElement.id !== 'inventory-container') {
                this.inventoryElement.remove();
                this.inventoryElement = null;
            }
            if (sharedInventory) {
                sharedInventory.style.display = 'none';
            }
            return;
        }

        // Clear existing (except timer)
        if (this.healthElement) this.healthElement.remove();
        if (this.jumpElement) this.jumpElement.remove();
        if (this.staminaElement) this.staminaElement.remove();
        // Do not remove inventoryElement as it is a shared DOM element
        if (this.inventoryElement && this.inventoryElement.id !== 'inventory-container') {
            this.inventoryElement.remove();
        } else if (this.inventoryElement) {
            // If we are hiding it this turn
            if (!this.settings.showInventory) {
                this.inventoryElement.style.display = 'none';
            }
        }

        if (!this.settings.showInventory && sharedInventory) {
            sharedInventory.style.display = 'none'
        }

        const layerOrder = this.settings.layerOrder || ['health', 'jump', 'stamina', 'inventory'];
        // User wants: Last in list = Bottom Layer
        // DOM: First appended = Bottom Layer
        // So we append in reverse order of the list (Last -> First)
        // List: [Top, Middle, Bottom] -> Append: Bottom, Middle, Top.
        // wait, user said "el ultimo objeto en la lista sera el que estara abajo de todo"
        // List: [A, B, C] -> C is Bottom.
        // So append C first (index 2), then B (1), then A (0).
        // Iterate backwards.

        for (let i = layerOrder.length - 1; i >= 0; i--) {
            const id = layerOrder[i];
            if (id==="paintScore" && this.settings.showPaintScore){
                this.paintWidget=makePaintWidget(this.settings,this.container);
                this.applyPosition(this.paintWidget,this.settings.paintScorePos);
                this.container.append(this.paintWidget);
            }
            else if (isRaceHUDId(id) && this.settings[vehicleShowKey(id)]) {
                const widget = createRaceWidget(id, this.settings, this.container);
                this.applyPosition(widget, this.settings[id + "Pos"]);
                this.container.append(widget);
                this.raceWidgets.set(id, widget);
                if (id === "raceDirection") this.updateRaceDirection(this.direction);
                else paintRaceWidget(widget, id === "raceNotice" ? (this.notice ? [this.notice] : []) : this.standings);
            }
            else if (isVehicleHUDId(id) && (this.settings as any)[vehicleShowKey(id)]) {
                if (id === 'vehicleStunts') {
                    // Stunt HUD is dynamically controlled by VehicleStuntTracker during jumps and landings
                    continue;
                }
                const widget = new VehicleHUDWidget(id, this.settings, this.container);
                this.applyPosition(widget.element, (this.settings as any)[id + 'Pos']);
                this.container.appendChild(widget.element);
                this.vehicleWidgets.set(id, widget);
            }
            else if (id === 'health' && this.settings.showHealth) this.createHealth(this.settings);
            else if (id === 'jump' && this.settings.showJump) this.createJump(this.settings);
            else if (id === 'stamina' && this.settings.showStamina) this.createStamina(this.settings);
            else if (id === 'inventory' && this.settings.showInventory) this.createInventory(this.settings);
        }

        this.applyHUDConstraints()
        this.applyHUDAnchors()
        this.keepHUDInsideViewport()
        this.applyHUDConstraints()
        this.applyHUDAnchors()
        this.keepHUDInsideViewport()
        if (this.lastHealth) this.updateHealth(this.lastHealth.current, this.lastHealth.max)
        if (this.lastJump) this.updateJump(this.lastJump.current, this.lastJump.max)
        if (this.lastStamina) this.updateStamina(this.lastStamina.current, this.lastStamina.max)
        this.applyLayerOrder()
        this.updateVehicle(this.lastVehicle)
        this.scheduleLayoutStabilization()
    }

    updateRaceStandings(cards: RaceCard[]) {
        if (!cards.length && !this.standings.length) return;
        this.standings = cards;
        // An overtake can happen while the last checkpoint notice is still visible.
        const notice = this.notice;
        if (notice?.id && notice.position) {
            const race = cards.find(card => card.id === notice.id);
            if (race && (notice.position !== race.position || notice.fieldSize !== race.fieldSize)) {
                notice.position = race.position;
                notice.fieldSize = race.fieldSize;
                const widget = this.raceWidgets.get("raceNotice");
                if (widget) paintRaceWidget(widget, [notice]);
            }
        }
        for (const [id, widget] of this.raceWidgets) {
            if (id !== "raceNotice" && id !== "raceDirection") paintRaceWidget(widget, cards);
        }
    }

    updateRaceDirection(direction?: RaceDirection) {
        const hidden = (direction?.missing !== undefined && this.settings.raceDirectionMissing === false)
            || (direction?.next !== undefined && !this.settings.raceDirectionAlways);
        this.direction = hidden ? undefined : direction;
        const widget = this.raceWidgets.get("raceDirection");
        if (widget) paintDirection(widget, this.direction);
    }

    showRaceNotice(card?: RaceCard, duration = 3200) {
        window.clearTimeout(this.noticeTimer);
        this.notice = card;
        const widget = this.raceWidgets.get("raceNotice");
        if (widget) paintRaceWidget(widget, card ? [card] : []);
        if (card) this.noticeTimer = window.setTimeout(() => this.showRaceNotice(), duration);
    }

    updateVehicle(data: VehicleHUDData | null) {
        this.lastVehicle = data;
        const visible = data !== null && !this.game?.playerConfigManager?.getCurrentProfile?.()?.hideHUD;
        for (const widget of this.vehicleWidgets.values()) {
            widget.show(visible);
            if (visible) widget.update(data!);
        }
    }

    scheduleLayoutStabilization() {
        if (this.layoutFrameId !== null) {
            cancelAnimationFrame(this.layoutFrameId)
            this.layoutFrameId = null
        }

        this.layoutFrameId = requestAnimationFrame(() => {
            this.layoutFrameId = null
            if (this.isDestroyed) return

            this.applyHUDConstraints()
            this.applyHUDAnchors()
            this.keepHUDInsideViewport()
            this.applyLayerOrder()
        })
    }

    createHealth(s: HUDConfig) {
        const el = document.createElement('div');
        el.id = 'hud-health';
        el.style.cssText = `display: flex; gap: 5px; position: absolute; pointer-events: none;`; // Add pointer-events none to container

        // Orientation
        if (s.healthOrientation === 'vertical') {
            el.style.flexDirection = 'column-reverse';
            el.style.alignItems = 'center';
        } else {
            el.style.flexDirection = 'row';
            el.style.alignItems = 'center';
        }

        if (s.healthStyle === 'bar') {
            const w = fitLength(s.healthWidth || 300, this.container, 'x', 2);
            const h = fitLength(s.healthHeight || 20, this.container, 'y', 1);
            const isVert = s.healthOrientation === 'vertical';
            const fillDir = isVert ? 'to top' : '90deg';
            const border = h <= 4 || w <= 10 ? 0 : clamp(Math.floor(Math.min(w, h) / 8), 1, 2);
            const showText = s.healthShowText && w >= 44 && h >= 10;
            const fontSize = clamp(Math.round(Math.min(w, h) / 1.5), 6, 24);

            el.innerHTML = `
                <div style="width: ${w}px; height: ${h}px; background: rgba(0,0,0,0.7); border: ${border}px solid #333; border-radius: ${Math.min(w, h) / 2}px; position:relative; overflow:hidden; box-sizing:border-box;">
                    <div id="health-bar-fill" style="width: 100%; height: 100%; background: linear-gradient(${fillDir}, #ff3333, #ff6666); transform-origin: ${isVert ? 'bottom' : 'left'};"></div>
                    ${showText ?
                    `<div id="health-text" style="position:absolute; top:0; left:0; width:100%; height:100%; display:flex; align-items:center; justify-content:center; color:white; font-size:${fontSize}px; font-weight:bold; text-shadow:1px 1px 1px black;">100 / 100</div>`
                    : ''}
                </div>
            `;
        } else if (s.healthStyle === 'hearts') {
            const fontSize = scaleHUDValue(24, this.container, 16, 24);
            el.innerHTML = `<span style="font-size:${fontSize}px; color:#ff3333;">❤❤❤❤</span><span style="font-size:${fontSize}px; color:#555;">♡</span>`;
        } else {
            const fontSize = scaleHUDValue(40, this.container, 22, 40);
            el.innerHTML = `<span id="health-text-simple" style="font-size:${fontSize}px; font-weight:900; color:#ff3333; -webkit-text-stroke:1px white;">100</span>`;
        }

        this.applyPosition(el, s.healthPos);
        this.container.appendChild(el);
        this.healthElement = el;
    }

    createJump(s: HUDConfig) {
        const el = document.createElement('div');
        el.id = 'hud-jump';
        el.style.cssText = `display: flex; align-items: center; position: absolute; pointer-events: none;`;

        // Orientation
        if (s.jumpOrientation === 'vertical') {
            el.style.flexDirection = 'column-reverse';
        } else {
            el.style.flexDirection = 'row';
        }

        if (s.jumpStyle === 'bar') {
            const w = fitLength(s.jumpWidth || 200, this.container, 'x', 2);
            const h = fitLength(s.jumpHeight || 8, this.container, 'y', 1);
            const isVert = s.jumpOrientation === 'vertical';
            const fillDir = isVert ? 'to top' : '90deg';
            const showText = s.jumpShowText && w >= 32 && h >= 8;
            const fontSize = clamp(Math.round(Math.min(w, h) / 1.5), 6, 18);

            el.innerHTML = `
                <div style="width: ${w}px; height: ${h}px; background: rgba(0,0,0,0.7); border-radius: ${Math.min(w, h) / 2}px; overflow:hidden; position:relative; box-sizing:border-box;">
                    <div id="jump-bar-fill" style="width: 100%; height: 100%; background: linear-gradient(${fillDir}, #33ccff, #3388ff); transform-origin: ${isVert ? 'bottom' : 'left'};"></div>
                     ${showText ?
                    `<div id="jump-text" style="position:absolute; top:0; left:0; width:100%; height:100%; display:flex; align-items:center; justify-content:center; color:white; font-size:${fontSize}px; font-weight:bold; text-shadow:1px 1px 1px black;">1</div>`
                    : ''}
                </div>
            `;
        } else {
            const size = scaleHUDValue(50, this.container, 34, 50);
            const center = size / 2;
            const radius = Math.max(10, Math.round(size * 0.4));
            const stroke = Math.max(3, Math.round(size * 0.1));
            const dash = 2 * Math.PI * radius;
            el.innerHTML = `
               <svg width="${size}" height="${size}" data-radius="${radius}" style="transform: rotate(-90deg)">
                   <circle cx="${center}" cy="${center}" r="${radius}" stroke="rgba(0,0,0,0.5)" stroke-width="${stroke}" fill="transparent"/>
                   <circle id="jump-circle-fill" cx="${center}" cy="${center}" r="${radius}" stroke="#33ccff" stroke-width="${stroke}" fill="transparent" stroke-dasharray="${dash}" stroke-dashoffset="${dash}"/>
               </svg>
            `;
        }

        this.applyPosition(el, s.jumpPos);
        this.container.appendChild(el);
        this.jumpElement = el;
    }

    createStamina(s: HUDConfig) {
        const el = document.createElement('div');
        el.id = 'hud-stamina';
        el.style.cssText = `display: flex; align-items: center; position: absolute; pointer-events: none;`;

        // Orientation
        if (s.staminaOrientation === 'vertical') {
            el.style.flexDirection = 'column-reverse';
        } else {
            el.style.flexDirection = 'row';
        }

        if (s.staminaStyle === 'bar') {
            const w = fitLength(s.staminaWidth || 200, this.container, 'x', 2);
            const h = fitLength(s.staminaHeight || 8, this.container, 'y', 1);
            const isVert = s.staminaOrientation === 'vertical';
            const fillDir = isVert ? 'to top' : '90deg';
            const showText = s.staminaShowText && w >= 32 && h >= 8;
            const fontSize = clamp(Math.round(Math.min(w, h) / 1.5), 6, 18);

            el.innerHTML = `
                <div style="width: ${w}px; height: ${h}px; background: rgba(0,0,0,0.7); border-radius: ${Math.min(w, h) / 2}px; overflow:hidden; position:relative; box-sizing:border-box;">
                    <div id="stamina-bar-fill" style="width: 100%; height: 100%; background: linear-gradient(${fillDir}, #ffcc00, #ff5500); transform-origin: ${isVert ? 'bottom' : 'left'};"></div>
                     ${showText ?
                    `<div id="stamina-text" style="position:absolute; top:0; left:0; width:100%; height:100%; display:flex; align-items:center; justify-content:center; color:white; font-size:${fontSize}px; font-weight:bold; text-shadow:1px 1px 1px black;">1</div>`
                    : ''}
                </div>
            `;
        } else {
            const size = scaleHUDValue(50, this.container, 34, 50);
            const center = size / 2;
            const radius = Math.max(10, Math.round(size * 0.4));
            const stroke = Math.max(3, Math.round(size * 0.1));
            const dash = 2 * Math.PI * radius;
            el.innerHTML = `
               <svg width="${size}" height="${size}" data-radius="${radius}" style="transform: rotate(-90deg)">
                   <circle cx="${center}" cy="${center}" r="${radius}" stroke="rgba(0,0,0,0.5)" stroke-width="${stroke}" fill="transparent"/>
                   <circle id="stamina-circle-fill" cx="${center}" cy="${center}" r="${radius}" stroke="#ffcc00" stroke-width="${stroke}" fill="transparent" stroke-dasharray="${dash}" stroke-dashoffset="${dash}"/>
               </svg>
            `;
        }

        this.applyPosition(el, s.staminaPos);
        this.container.appendChild(el);
        this.staminaElement = el;
    }

    createInventory(s: HUDConfig) {
        // Use existing inventory container from game.html
        const el = document.getElementById('inventory-container');

        if (el) {
            // Ensure it's visible (GameHUD manages visibility now based on settings)
            el.style.display = 'flex';
            if (el.parentElement !== this.container) {
                this.container.appendChild(el);
            }
            // Ensure interactive events are allowed on the inventory despite game-hud-layer's pointer-events: none
            el.style.pointerEvents = 'auto';
            // Prevent stretching
            el.style.width = 'max-content';
            el.style.height = 'max-content';

            // Apply positioning from settings
            this.applyPosition(el, s.inventoryPos);

            // Apply Container Style
            const padding = s.inventoryPadding !== undefined ? s.inventoryPadding : 10;
            const baseWidth = s.inventoryContainerWidth || 300;
            const baseHeight = s.inventoryContainerHeight || 100;
            const isFree = s.inventoryFreeLayout;
            const targetCount = s.inventorySlots || 9;
            const metrics = getViewportMetrics(this.container);
            const scaledPadding = scaleHUDValue(padding, this.container, 4, 24);
            let slotSize = scaleHUDValue(s.inventorySlotSize || 50, this.container, 28, 100);
            const availableWidth = Math.max(80, metrics.width - metrics.edge * 2);
            const availableHeight = Math.max(80, metrics.height - metrics.edge * 2);

            if (!isFree) {
                const fittedSlot = Math.floor((availableWidth - scaledPadding * 2 - Math.max(0, targetCount - 1) * scaledPadding) / targetCount);
                slotSize = clamp(slotSize, 24, Math.max(24, fittedSlot));
            }

            const width = Math.min(scaleHUDValue(baseWidth, this.container, 60), availableWidth);
            const height = Math.min(scaleHUDValue(baseHeight, this.container, 50), availableHeight);
            const scaledAutoWidth = targetCount * slotSize + Math.max(0, targetCount - 1) * scaledPadding + scaledPadding * 2;
            const scaledAutoHeight = slotSize + scaledPadding * 2;

            // Allow container configuration
            // If user has set specific width/height in config, use it. Otherwise use max-content or similar?
            // If free layout is ON, we definitely need dimensions.
            if (s.inventoryContainerWidth) el.style.width = `${width}px`;
            else el.style.width = isFree ? `${width}px` : `${Math.min(scaledAutoWidth, availableWidth)}px`;

            const finalHeight = s.inventoryContainerHeight
                ? Math.min(Math.max(height, scaledAutoHeight), availableHeight)
                : Math.min(isFree ? height : scaledAutoHeight, availableHeight);
            el.style.height = `${finalHeight}px`;

            el.style.padding = `${scaledPadding}px`;
            el.style.boxSizing = 'border-box'; // Ensure padding doesn't expand width if set

            // Layout Mode
            if (isFree) {
                el.style.display = 'block'; // Block to allow absolute children relative to it
                el.style.position = 'fixed';
            } else {
                el.style.position = 'fixed';
                el.style.display = 'grid';
                el.style.gap = `${scaledPadding}px`;
                el.style.gridTemplateColumns = `repeat(auto-fit, minmax(${slotSize}px, ${slotSize}px))`;
                el.style.gridAutoRows = `${slotSize}px`;

                // Apply Alignment
                const align = s.inventorySlotAlignment || 'center';
                let justify = 'center';
                let alignContent = 'center';
                let justifyItems = 'center';
                let alignItems = 'center';

                switch (align) {
                    case 'top-left': justify = 'start'; alignContent = 'start'; break;
                    case 'top-center': justify = 'center'; alignContent = 'start'; break;
                    case 'top-right': justify = 'end'; alignContent = 'start'; break;
                    case 'center-left': justify = 'start'; alignContent = 'center'; break;
                    case 'center': justify = 'center'; alignContent = 'center'; alignItems = 'center'; break;
                    case 'center-right': justify = 'end'; alignContent = 'center'; break;
                    case 'bottom-left': justify = 'start'; alignContent = 'end'; break;
                    case 'bottom-center': justify = 'center'; alignContent = 'end'; break;
                    case 'bottom-right': justify = 'end'; alignContent = 'end'; break;
                }

                el.style.justifyContent = justify;
                el.style.alignContent = alignContent;
                el.style.justifyItems = justifyItems;
                el.style.alignItems = alignItems;
            }

            // Handle slot visibility and size based on settings
            const slots = el.querySelectorAll<HTMLElement>('.inventory-slot');
            slots.forEach((slot, index) => {
                // Apply Size
                slot.style.width = `${slotSize}px`;
                slot.style.height = `${slotSize}px`;
                slot.style.boxSizing = 'border-box';

                // Update Number Font Size
                const num = slot.querySelector<HTMLElement>('.slot-number');
                if (num) {
                    num.style.fontSize = `${Math.max(10, slotSize / 5)}px`;
                    // Restore numbers if they were moved
                    num.style.position = 'absolute';
                    num.style.top = '2px';
                    num.style.left = '5px';
                }

                if (index < targetCount) {
                    slot.style.display = 'flex';

                    if (isFree) {
                        slot.style.position = 'absolute';
                        const pos = (s.inventorySlotPositions && s.inventorySlotPositions[index])
                            ? scalePixelPosition(s.inventorySlotPositions[index], metrics.scale)
                            : { left: `${scaledPadding + (index * (slotSize + scaledPadding))}px`, top: `${scaledPadding}px` }; // Fallback simple internal layout

                        slot.style.left = pos.left;
                        slot.style.top = pos.top;
                    } else {
                        slot.style.position = 'relative';
                        slot.style.left = 'auto';
                        slot.style.top = 'auto';
                    }

                } else {
                    slot.style.display = 'none';
                }
            });

            this.inventoryElement = el;
        } else {
            console.warn("GameHUD: #inventory-container not found in DOM.");
        }
    }

    updateHealth(current: number, max: number) {
        this.lastHealth = { current, max };
        if (!this.healthElement) return;

        // Ensure valid numbers
        current = typeof current === 'number' ? current : 100;
        max = (typeof max === 'number' && max > 0) ? max : 100;

        // Health Bar
        if (this.settings.healthStyle === 'bar') {
            const fill = this.healthElement.querySelector<HTMLElement>('#health-bar-fill');
            const text = this.healthElement.querySelector<HTMLElement>('#health-text');
            const percentage = Math.max(0, Math.min(100, (current / max) * 100));

            if (fill) {
                // Determine property based on orientation
                const isVert = this.settings.healthOrientation === 'vertical';
                const prop = isVert ? 'height' : 'width';

                // API v4: animate(targets, parameters)
                animate(fill, {
                    [prop]: `${percentage}%`,
                    easing: 'easeOutQuad',
                    duration: 300
                });
            }

            if (text) {
                text.textContent = `${Math.round(current)} / ${max}`;
            }

        } else if (this.settings.healthStyle === 'hearts') {
            // Hearts logic (simplified for now, just text change or visual)
            // ... existing heart logic or placeholder
            const hearts = Math.ceil((current / max) * 5);
            let hStr = "";
            for (let i = 0; i < 5; i++) hStr += (i < hearts ? "❤" : "♡");
            this.healthElement.innerHTML = `<span style="font-size:24px; color:#ff3333;">${hStr}</span>`;

        } else {
            // Simple Text
            const txt = this.healthElement.querySelector<HTMLElement>('#health-text-simple');
            if (txt) txt.textContent = Math.round(current).toString();
        }
    }

    updateJump(current: number, max: number) {
        this.lastJump = { current, max };
        if (!this.jumpElement) return;

        // Ensure valid numbers
        current = typeof current === 'number' ? current : 0;
        max = (typeof max === 'number' && max > 0) ? max : 1;

        if (this.settings.jumpStyle === 'bar') {
            const fill = this.jumpElement.querySelector<HTMLElement>('#jump-bar-fill');
            const text = this.jumpElement.querySelector<HTMLElement>('#jump-text'); // If text is enabled
            const percentage = Math.max(0, Math.min(100, (current / max) * 100));

            if (fill) {
                const isVert = this.settings.jumpOrientation === 'vertical';
                const prop = isVert ? 'height' : 'width';

                // API v4: animate(targets, parameters)
                animate(fill, {
                    [prop]: `${percentage}%`,
                    easing: 'easeOutQuad',
                    duration: 100
                });
            }
            if (text) {
                text.textContent = Math.floor(current).toString();
            }

        } else {
            // Circle
            const circle = this.jumpElement.querySelector<HTMLElement>('#jump-circle-fill');
            if (circle) {
                const svg = circle.closest('svg');
                const radius = parseFloat(svg?.getAttribute('data-radius') || '20');
                const circumference = 2 * Math.PI * radius;
                const offset = circumference - ((current / max) * circumference);

                // API v4: animate(targets, parameters)
                animate(circle, {
                    strokeDashoffset: offset.toString(),
                    easing: 'linear',
                    duration: 100
                });
            }
        }
    }

    updateStamina(current: number, max: number) {
        this.lastStamina = { current, max };
        if (!this.staminaElement) return;

        // Ensure valid numbers
        current = typeof current === 'number' ? current : 0;
        max = (typeof max === 'number' && max > 0) ? max : 1;

        if (this.settings.staminaStyle === 'bar') {
            const fill = this.staminaElement.querySelector<HTMLElement>('#stamina-bar-fill');
            const text = this.staminaElement.querySelector<HTMLElement>('#stamina-text');
            const percentage = Math.max(0, Math.min(100, (current / max) * 100));

            if (fill) {
                const isVert = this.settings.staminaOrientation === 'vertical';
                const prop = isVert ? 'height' : 'width';

                // API v4: animate(targets, parameters)
                animate(fill, {
                    [prop]: `${percentage}%`,
                    easing: 'easeOutQuad',
                    duration: 100
                });
            }
            if (text) {
                text.textContent = Math.round(current).toString();
            }

        } else {
            // Circle
            const circle = this.staminaElement.querySelector<HTMLElement>('#stamina-circle-fill');
            if (circle) {
                const svg = circle.closest('svg');
                const radius = parseFloat(svg?.getAttribute('data-radius') || '20');
                const circumference = 2 * Math.PI * radius;
                const offset = circumference - ((current / max) * circumference);

                // API v4: animate(targets, parameters)
                animate(circle, {
                    strokeDashoffset: offset.toString(),
                    easing: 'linear',
                    duration: 100
                });
            }
        }
    }

    applyPosition(el: HTMLElement, pos?: UIPosition) {
        if (!pos) return;
        
        // Handle position object
        if (typeof pos === 'object' && pos !== null) {
            applyResponsivePosition(el, pos as UIPositionObject);
        }
        
        // Handle predefined strings
        if (typeof pos === 'string') {
            this.applyPresetPosition(el, pos);
        }
    }

    applyPresetPosition(el: HTMLElement, pos: string) {
        const margin = "20px"
        switch (pos) {
            case 'top-left':
                el.style.top = margin; el.style.left = margin;
                break;
            case 'top-center':
                el.style.top = margin; el.style.left = "50%"; el.style.transform = "translateX(-50%)";
                break;
            case 'top-right':
                el.style.top = margin; el.style.right = margin;
                break;
            case 'middle-left':
                el.style.top = "50%"; el.style.left = margin; el.style.transform = "translateY(-50%)";
                break;
            case 'center':
                el.style.top = "50%"; el.style.left = "50%"; el.style.transform = "translate(-50%, -50%)";
                break;
            case 'middle-right':
                el.style.top = "50%"; el.style.right = margin; el.style.transform = "translateY(-50%)";
                break;
            case 'bottom-left':
                el.style.bottom = margin; el.style.left = margin;
                break;
            case 'bottom-center':
                el.style.bottom = margin; el.style.left = "50%"; el.style.transform = "translateX(-50%)";
                break;
            case 'bottom-right':
                el.style.bottom = margin; el.style.right = margin;
                break;
            default: // Default Top Center
                el.style.top = margin; el.style.left = "50%"; el.style.transform = "translateX(-50%)";
                break;
        }
    }

    getHudElement(id: string) {
        if(id==="paintScore")return this.paintWidget??null;
        if (isRaceHUDId(id)) return this.raceWidgets.get(id) ?? null;
        if (isVehicleHUDId(id)) return this.vehicleWidgets.get(id)?.element ?? null;
        if (id === 'health') return this.healthElement;
        if (id === 'jump') return this.jumpElement;
        if (id === 'stamina') return this.staminaElement;
        if (id === 'inventory') return this.inventoryElement;
        if (id.startsWith('fz_')) return document.getElementById(`fz-counter-${id.substring(3)}`);
        return null;
    }

    getRenderedHudIds() {
        const ids: string[] = [...this.raceWidgets.keys(), ...this.vehicleWidgets.keys()];
        if(this.paintWidget)ids.push("paintScore");
        if (this.healthElement) ids.push('health');
        if (this.jumpElement) ids.push('jump');
        if (this.staminaElement) ids.push('stamina');
        Array.from(this.container.querySelectorAll<HTMLElement>('[id^="fz-counter-"]')).forEach(el => {
            ids.push(`fz_${el.id.substring('fz-counter-'.length)}`);
        });
        return ids;
    }

    getResolvedLayerOrder() {
        const layerOrder = [...(this.settings.layerOrder || ['health', 'jump', 'stamina', 'inventory'])];
        this.getRenderedHudIds().forEach(id => {
            if (!layerOrder.includes(id)) layerOrder.push(id);
        });
        if (!layerOrder.includes('inventory')) layerOrder.push('inventory');
        return layerOrder;
    }

    isAboveInventory(id: string) {
        return this.isAboveParent(id, 'inventory');
    }

    isAboveParent(childId: string, parentId: string) {
        const child = this.getHudElement(childId);
        const parent = this.getHudElement(parentId);
        if (!child || !parent) return false;

        const childZ = parseInt(child.style.zIndex || getComputedStyle(child).zIndex || '0', 10) || 0;
        const parentZ = parseInt(parent.style.zIndex || getComputedStyle(parent).zIndex || '0', 10) || 0;
        if (childZ !== parentZ) return childZ > parentZ;

        const layerOrder = this.getResolvedLayerOrder();
        const childIndex = layerOrder.indexOf(childId);
        const parentIndex = layerOrder.indexOf(parentId);
        return childIndex !== -1 && parentIndex !== -1 && childIndex < parentIndex;
    }

    applyHUDConstraints(ids?: string[]) {
        const constraints = this.settings.hudConstraints || {};
        const targetIds = ids || Object.keys(constraints);

        targetIds.forEach(id => {
            const constraint = constraints[id];
            if (!hasViewportConstraint(constraint)) return;

            const el = this.getHudElement(id);
            if (!el) return;

            applyViewportConstraint(el, this.container, constraint);
            el.dataset.hudConstraint = 'viewport';
        });
    }

    applyHUDAnchors() {
        const anchors = this.settings.hudAnchors || {};

        Object.keys(anchors).forEach(id => {
            const anchor = anchors[id];
            const el = this.getHudElement(id);
            if (!el) return;

            if (hasViewportConstraint(this.settings.hudConstraints?.[id]) ||
                !anchor ||
                !anchor.parentId ||
                !anchor.pos ||
                !this.isAboveParent(id, anchor.parentId)) {
                delete el.dataset.hudParent;
                return;
            }

            const parentEl = this.getHudElement(anchor.parentId);
            if (!parentEl) return;

            const resolved = resolveAnchoredPosition(this.container, parentEl, anchor.pos);
            if (!resolved) return;

            el.dataset.hudParent = anchor.parentId;
            el.style.left = resolved.left;
            el.style.top = resolved.top;
            el.style.bottom = 'auto';
            el.style.right = 'auto';
            el.style.transform = 'none';
        });
    }

    keepHUDInsideViewport() {
        const inventory = this.getHudElement('inventory');
        if (inventory) keepElementInsideContainer(inventory, this.container);

        this.getRenderedHudIds().forEach(id => {
            const el = this.getHudElement(id);
            if (el) keepElementInsideContainer(el, this.container);
        });
    }

    applyLayerOrder() {
        const elementById = new Map<string, HTMLElement | null>([
            ['health', this.healthElement],
            ['jump', this.jumpElement],
            ['stamina', this.staminaElement],
            ['inventory', this.inventoryElement]
        ]);

        for (const [id, widget] of this.raceWidgets) elementById.set(id, widget);
        for (const [id, widget] of this.vehicleWidgets) elementById.set(id, widget.element);
        Array.from(this.container.querySelectorAll<HTMLElement>('[id^="fz-counter-"]')).forEach(el => {
            elementById.set(`fz_${el.id.substring('fz-counter-'.length)}`, el);
        });

        const layerOrder = [...(this.settings.layerOrder || ['health', 'jump', 'stamina', 'inventory'])];
        elementById.forEach((_, id) => {
            if (!layerOrder.includes(id)) layerOrder.push(id);
        });

        const topBase = 100;
        layerOrder.forEach((id, index) => {
            const el = elementById.get(id);
            if (!el) return;
            el.style.zIndex = `${topBase + layerOrder.length - index}`;
        });

        if (this.timerElement) {
            this.timerElement.style.zIndex = `${topBase + layerOrder.length + 1}`;
        }
    }

    updateTimer(timeSeconds: number, style: string, position: UIPosition = 'top-center') {
        if (!this.timerElement) {
            this.timerElement = document.createElement('div')
            this.timerElement.id = 'game-timer-display'
            this.container.appendChild(this.timerElement)
        }

        const h = Math.floor(timeSeconds / 3600)
        const m = Math.floor((timeSeconds % 3600) / 60)
        const s = Math.ceil(timeSeconds % 60)

        const pad = (n: number) => n.toString().padStart(2, '0')
        const text = (h > 0 ? `${pad(h)}:` : '') + `${pad(m)}:${pad(s)}`

        this.timerElement.textContent = text
        this.timerElement.style.display = 'flex'

        // Reset base styles
        this.timerElement.className = ''
        this.timerElement.style.cssText = `
            position: absolute; display: flex; align-items: center; justify-content: center;
        `

        // Apply Position
        this.applyPosition(this.timerElement, position)

        // Apply Styles
        if (style === 'style1') { // Digital Neon
            this.applyNeonStyle(this.timerElement)
        } else if (style === 'style2') { // Minimalist
            this.applyMinimalStyle(this.timerElement)
        } else if (style === 'style3') { // Sports Box
            this.applySportsStyle(this.timerElement)
        } else {
            this.applyNeonStyle(this.timerElement)
        }
    }

    hideTimer() {
        if (this.timerElement) {
            this.timerElement.style.display = 'none'
        }
    }

    destroy() {
        if (this.isDestroyed) return
        this.isDestroyed = true
        for (const widget of this.vehicleWidgets.values()) widget.destroy();
        this.vehicleWidgets.clear();
        this.mobileEvents?.abort();
        this.mobileEvents = null;
        this.mobileControls?.remove();
        this.mobileControls = null;

        if (this.resizeTimer !== null) {
            window.clearTimeout(this.resizeTimer)
            this.resizeTimer = null
        }

        if (this.layoutFrameId !== null) {
            cancelAnimationFrame(this.layoutFrameId)
            this.layoutFrameId = null
        }

        window.removeEventListener('resize', this.onViewportChange)
        window.visualViewport?.removeEventListener('resize', this.onViewportChange)
        window.visualViewport?.removeEventListener('scroll', this.onViewportChange)

        const inventory = document.getElementById('inventory-container')
        if (inventory) {
            document.body.appendChild(inventory)
            inventory.style.display = 'none'
            inventory.style.visibility = 'visible'
            inventory.style.opacity = '1'
        }

        this.healthElement?.remove()
        this.jumpElement?.remove()
        this.staminaElement?.remove()
        this.timerElement?.remove()
        window.clearTimeout(this.noticeTimer);
        this.raceWidgets.clear();
        this.container.remove()

        this.healthElement = null
        this.jumpElement = null
        this.staminaElement = null
        this.timerElement = null
        this.inventoryElement = null
    }

    private updateMobileControls() {
        const isMobile = isMobileTouchDevice();
        const active = isMobile && ["play", "editor"].includes(this.game?.gameMode);
        if (!active) {
            this.mobileEvents?.abort();
            this.mobileEvents = null;
            if (this.mobileControls) {
                this.mobileControls.remove();
                this.mobileControls = null;
            }
            if (typeof document !== "undefined") {
                document.querySelectorAll(".viper-touch-controls").forEach((el) => el.remove());
            }
            return;
        }
        if (this.mobileControls) {
            this.updateMobileActionControls();
            return;
        }

        const controls = document.createElement('div');
        controls.className = 'viper-touch-controls';
        controls.setAttribute('role', 'group');
        controls.setAttribute('aria-label', 'Controles táctiles del juego');
        controls.innerHTML = `
            <div class="viper-touch-look" role="region" aria-label="Desliza para girar la vista"><span>Desliza para mirar</span></div>
            <nav class="viper-touch-topbar" aria-label="Accesos del juego">
                <button type="button" data-menu-action="toggle-menu" aria-label="Mostrar opciones" aria-expanded="false">☰</button>
                <div class="viper-touch-menu" aria-label="Opciones">
                    <button type="button" data-menu-action="settings" aria-label="Abrir configuración">⚙ <span>Configuración</span></button>
                    <button type="button" data-menu-action="chat" aria-label="Abrir o cerrar chat">▰ <span>Chat</span></button>
                    <button type="button" data-menu-action="camera" aria-label="Cambiar vista de cámara">◉ <span>Vista</span></button>
                    ${this.game?.gameMode === 'editor' ? '<button type="button" data-menu-action="build" aria-label="Abrir herramientas de construcción">＋ <span>Objetos</span></button><button type="button" data-menu-action="hierarchy" aria-label="Abrir jerarquía e inspector">☷ <span>Escena</span></button><button type="button" data-menu-action="save" aria-label="Abrir guardar o cargar">▣ <span>Guardar / Cargar</span></button>' : ''}
                </div>
            </nav>
            <div class="viper-touch-move" role="group" aria-label="Movimiento">
                <button type="button" data-move="forward" aria-label="Avanzar">▲</button>
                <div class="viper-touch-move-row">
                    <button type="button" data-move="left" aria-label="Mover a la izquierda">◀</button>
                    <button type="button" data-move="backward" aria-label="Retroceder">▼</button>
                    <button type="button" data-move="right" aria-label="Mover a la derecha">▶</button>
                </div>
            </div>
            <div class="viper-touch-actions" role="group" aria-label="Acciones">
                <button type="button" data-action="interact" aria-label="Interactuar" class="viper-touch-interact">Usar</button>
                <button type="button" data-action="jump" aria-label="Saltar" class="viper-touch-jump">Saltar</button>
                <button type="button" data-action="attack" aria-label="Atacar" class="viper-touch-attack">Atacar</button>
            </div>`;
        this.container.appendChild(controls);
        this.mobileControls = controls;
        this.mobileEvents = new AbortController();
        const signal = this.mobileEvents.signal;
        document.addEventListener('gameSpectatorChanged', () => this.updateMobileActionControls(), { signal });
        document.addEventListener('gamePauseChanged', (event: Event) => {
            controls.classList.toggle('is-paused', Boolean((event as CustomEvent<{ isPaused: boolean }>).detail?.isPaused));
        }, { signal });
        const positionControls = () => {
            const inventory = document.getElementById('inventory-container');
            const inventoryRect = inventory?.getBoundingClientRect();
            if (!inventoryRect || !inventory || getComputedStyle(inventory).display === 'none') return;
            const viewportHeight = window.visualViewport?.height || window.innerHeight;
            const safeBottom = Number.parseFloat(getComputedStyle(document.documentElement).getPropertyValue('--safe-bottom')) || 0;
            const spacing = 10;
            const groupBottom = inventoryRect.top > viewportHeight * 0.45
                ? Math.max(safeBottom + spacing, viewportHeight - inventoryRect.top + spacing)
                : Math.max(safeBottom + spacing, viewportHeight - inventoryRect.bottom - 160);
            const move = controls.querySelector<HTMLElement>('.viper-touch-move');
            const actions = controls.querySelector<HTMLElement>('.viper-touch-actions');
            if (move) move.style.bottom = `${groupBottom}px`;
            if (actions) actions.style.bottom = `${groupBottom}px`;
        };
        requestAnimationFrame(positionControls);
        window.addEventListener('resize', positionControls, { signal });
        window.visualViewport?.addEventListener('resize', positionControls, { signal });

        const releaseAll = () => {
            this.mobilePointerIds.clear();
            for (const key of ['forward', 'backward', 'left', 'right', 'jump', 'crouch', 'attack', 'aim'] as const) {
                this.game?.inputManager?.setVirtualInput?.(key, false);
            }
            document.dispatchEvent(new KeyboardEvent('keyup', { key: 'f', bubbles: true }));
        };
        window.addEventListener('blur', releaseAll, { signal });
        controls.addEventListener('pointerdown', (event) => {
            const target = (event.target as HTMLElement).closest<HTMLButtonElement>('button');
            if (!target) return;
            if (target.dataset.menuAction || target.dataset.editorAction || ['reload', 'drop', 'spectator-prev', 'spectator-next', 'spectator-view'].includes(target.dataset.action || '')) return;
            event.preventDefault();
            target.setPointerCapture?.(event.pointerId);
            this.mobilePointerIds.add(event.pointerId);
            if (target.dataset.move) this.game?.inputManager?.setVirtualInput?.(target.dataset.move, true);
            if (target.dataset.action === 'jump' || target.dataset.action === 'attack' || target.dataset.action === 'aim' || target.dataset.action === 'crouch') {
                this.game?.inputManager?.setVirtualInput?.(target.dataset.action, true);
            }
            if (target.dataset.action === 'interact') {
                document.dispatchEvent(new KeyboardEvent('keydown', { key: 'f', bubbles: true }));
            }
        });
        const releaseButton = (event: PointerEvent) => {
            const target = (event.target as HTMLElement).closest<HTMLButtonElement>('button');
            if (!target) return;
            if (target.dataset.menuAction || target.dataset.editorAction || ['reload', 'drop', 'spectator-prev', 'spectator-next', 'spectator-view'].includes(target.dataset.action || '')) return;
            if (target.dataset.move) this.game?.inputManager?.setVirtualInput?.(target.dataset.move, false);
            if (target.dataset.action === 'jump' || target.dataset.action === 'attack' || target.dataset.action === 'aim' || target.dataset.action === 'crouch') {
                this.game?.inputManager?.setVirtualInput?.(target.dataset.action, false);
            }
            if (target.dataset.action === 'interact') {
                document.dispatchEvent(new KeyboardEvent('keyup', { key: 'f', bubbles: true }));
            }
            this.mobilePointerIds.delete(event.pointerId);
        };
        controls.addEventListener('pointerup', releaseButton);
        controls.addEventListener('pointercancel', releaseButton);
        controls.addEventListener('click', (event) => {
            const target = (event.target as HTMLElement).closest<HTMLButtonElement>('button');
            if (!target) return;
            if (target.dataset.menuAction) {
                if (target.dataset.menuAction === 'toggle-menu') {
                    const nav = target.closest<HTMLElement>('.viper-touch-topbar');
                    const expanded = nav?.classList.toggle('is-open') || false;
                    target.setAttribute('aria-expanded', String(expanded));
                    target.setAttribute('aria-label', expanded ? 'Ocultar opciones' : 'Mostrar opciones');
                    return;
                }
                const nav = target.closest<HTMLElement>('.viper-touch-topbar');
                nav?.classList.remove('is-open');
                nav?.querySelector('[data-menu-action="toggle-menu"]')?.setAttribute('aria-expanded', 'false');
                switch (target.dataset.menuAction) {
                    case 'settings':
                        this.game?.cameraController?.togglePause?.();
                        break;
                    case 'chat':
                        if (this.game?.chatManager?.isChatOpen) {
                            this.game.chatManager.closeChat();
                            target.querySelector('span')!.textContent = 'Chat';
                        } else {
                            this.game?.chatManager?.openChat?.();
                            target.querySelector('span')!.textContent = 'Cerrar chat';
                        }
                        break;
                    case 'camera':
                        if (this.game?.deathManager?.isSpectator) this.game.deathManager.toggleSpectatorPerspective();
                        else this.game?.cameraController?.toggleCameraMode?.();
                        break;
                    case 'build': this.game?.constructionMenu?.toggle?.(); break;
                    case 'hierarchy': this.game?.editorExplorer?.toggleVisibility?.(); break;
                    case 'save':
                        if (!this.game?.constructionMenu?.isVisible) this.game?.constructionMenu?.toggle?.();
                        this.game?.constructionMenu?.switchTab?.('saveload');
                        break;
                }
                return;
            }
            if (target.dataset.action === 'reload' || target.dataset.action === 'drop') {
                const key = target.dataset.action === 'reload' ? 'r' : 'q';
                document.dispatchEvent(new KeyboardEvent('keydown', { key, bubbles: true }));
                document.dispatchEvent(new KeyboardEvent('keyup', { key, bubbles: true }));
                return;
            }
            if (target.dataset.editorAction) {
                this.game?.editorExplorer?.performMobileAction?.(target.dataset.editorAction);
                return;
            }
            if (target.dataset.action === 'spectator-prev' || target.dataset.action === 'spectator-next') {
                this.game?.deathManager?.cycleSpectatorTarget?.(target.dataset.action === 'spectator-next' ? 1 : -1);
                return;
            }
            if (target.dataset.action === 'spectator-view') {
                this.game?.deathManager?.toggleSpectatorPerspective?.();
                return;
            }
            if ((event as MouseEvent).detail !== 0) return;
            if (target.dataset.action === 'interact') {
                document.dispatchEvent(new KeyboardEvent('keydown', { key: 'f', bubbles: true }));
                document.dispatchEvent(new KeyboardEvent('keyup', { key: 'f', bubbles: true }));
                return;
            }
            if (target.dataset.action === 'jump' || target.dataset.action === 'attack' || target.dataset.action === 'aim' || target.dataset.action === 'crouch') {
                const action = target.dataset.action;
                this.game?.inputManager?.setVirtualInput?.(action, true);
                requestAnimationFrame(() => this.game?.inputManager?.setVirtualInput?.(action, false));
            }
        });

        const look = controls.querySelector<HTMLElement>('.viper-touch-look');
        let lastX = 0;
        let lastY = 0;
        look?.addEventListener('pointerdown', (event) => {
            event.preventDefault();
            lastX = event.clientX;
            lastY = event.clientY;
            look.setPointerCapture(event.pointerId);
        });
        look?.addEventListener('pointermove', (event) => {
            if (!look.hasPointerCapture(event.pointerId)) return;
            event.preventDefault();
            const dx = event.clientX - lastX;
            const dy = event.clientY - lastY;
            lastX = event.clientX;
            lastY = event.clientY;
            this.game?.cameraController?.handleTouchLook?.(dx, dy);
        });
        this.updateMobileActionControls();
    }

    private updateMobileActionControls() {
        const controls = this.mobileControls;
        const actions = controls?.querySelector<HTMLElement>('.viper-touch-actions');
        if (!controls || !actions) return;
        const spectator = Boolean(this.game?.deathManager?.isSpectator);
        controls.classList.toggle('is-spectating', spectator);
        actions.setAttribute('aria-label', spectator ? 'Controles de observador' : this.game?.gameMode === 'editor' ? 'Herramientas del editor' : 'Acciones del juego');
        if (spectator) {
            actions.innerHTML = `
                <button type="button" data-action="spectator-prev" aria-label="Jugador anterior">◀ Jugador</button>
                <button type="button" data-action="spectator-view" aria-label="Cambiar perspectiva">Vista</button>
                <button type="button" data-action="spectator-next" aria-label="Jugador siguiente">Jugador ▶</button>
                <button type="button" data-action="jump" aria-label="Subir">Subir</button>
                <button type="button" data-action="crouch" aria-label="Bajar">Bajar</button>`;
        } else if (this.game?.gameMode === 'editor') {
            actions.innerHTML = EDITOR_MOBILE_TOOL_ACTIONS
                .map(({ id, label, ariaLabel }) => `<button type="button" data-editor-action="${id}" aria-label="${ariaLabel}">${label}</button>`)
                .join('');
        } else {
            actions.innerHTML = `
                <button type="button" data-action="interact" aria-label="Interactuar" class="viper-touch-interact">Usar</button>
                <button type="button" data-action="jump" aria-label="Saltar" class="viper-touch-jump">Saltar</button>
                <button type="button" data-action="attack" aria-label="Atacar" class="viper-touch-attack">Atacar</button>
                <button type="button" data-action="aim" aria-label="Apuntar">Apuntar</button>
                <button type="button" data-action="crouch" aria-label="Agacharse">Agachar</button>
                <button type="button" data-action="reload" aria-label="Recargar o rotar">Recargar</button>
                <button type="button" data-action="drop" aria-label="Soltar objeto">Soltar</button>`;
        }
    }

    // --- STYLES ---

    applyNeonStyle(el: HTMLElement) {
        const fontSize = scaleHUDValue(40, this.container, 24, 40)
        const padY = scaleHUDValue(10, this.container, 6, 10)
        const padX = scaleHUDValue(30, this.container, 14, 30)
        el.style.fontFamily = "'Courier New', monospace"
        el.style.fontSize = `${fontSize}px`
        el.style.fontWeight = "bold"
        el.style.color = "#0ff"
        el.style.textShadow = "0 0 10px #0ff, 0 0 20px #0ff"
        el.style.background = "rgba(0, 0, 0, 0.6)"
        el.style.padding = `${padY}px ${padX}px`
        el.style.borderRadius = "8px"
        el.style.border = "2px solid #0ff"
        el.style.boxShadow = "0 0 15px rgba(0, 255, 255, 0.3)"
    }

    applyMinimalStyle(el: HTMLElement) {
        const fontSize = scaleHUDValue(48, this.container, 28, 48)
        el.style.fontFamily = "-apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, Helvetica, Arial, sans-serif"
        el.style.fontSize = `${fontSize}px`
        el.style.fontWeight = "300"
        el.style.color = "#ffffff"
        el.style.textShadow = "0 2px 4px rgba(0,0,0,0.5)"
    }

    applySportsStyle(el: HTMLElement) {
        const fontSize = scaleHUDValue(36, this.container, 22, 36)
        const padX = scaleHUDValue(40, this.container, 16, 40)
        el.style.fontFamily = "Impact, sans-serif"
        el.style.fontSize = `${fontSize}px`
        el.style.color = "#FFD700" // Gold
        el.style.background = "linear-gradient(180deg, #333, #111)"
        el.style.padding = `5px ${padX}px`
        el.style.borderRadius = "4px"
        el.style.border = "2px solid #555"
        el.style.borderBottom = "4px solid #333"
        el.style.boxShadow = "0 4px 10px rgba(0,0,0,0.5)"
        el.style.letterSpacing = "2px"
    }

    updateFarmingCounters(game: any) {
        if (!game) return;

        // Hide standard fire counter if it exists
        const oldCounter = document.getElementById("fuego-counter");
        if (oldCounter) {
            oldCounter.style.display = "none";
        }

        const activeGroups = getActiveFarmingGroups(game);
        // Runs every frame, and measuring the screen for no counter costs as much as for ten.
        if (!activeGroups.length && !this.hasFarmingCounters) return;
        this.hasFarmingCounters = activeGroups.length > 0;

        // 1. Remove counters for groups that are no longer active
        const activeGroupIds = new Set(activeGroups.map(g => g.groupId));
        const existingCounterEls = this.container.querySelectorAll('[id^="fz-counter-"]');
        existingCounterEls.forEach((el: any) => {
            const gId = el.id.substring("fz-counter-".length);
            if (!activeGroupIds.has(gId)) {
                el.remove();
            }
        });

        // 2. Add or update active group counters
        const settings = this.settings || {};
        const profile = game.playerConfigManager?.getCurrentProfile?.() || {};
        const hudSettings = profile.hudSettings || settings;
        const metrics = getViewportMetrics(this.container);
        const counterFont = scaleHUDValue(20, this.container, 14, 20);
        const counterIcon = scaleHUDValue(24, this.container, 18, 24);
        const counterPadY = scaleHUDValue(8, this.container, 5, 8);
        const counterPadX = scaleHUDValue(16, this.container, 9, 16);

        activeGroups.forEach((group, idx) => {
            const gId = group.groupId;
            const count = game.farmingZoneCounts[gId] || 0;

            // Check if this group's counter is hidden in settings
            const showKey = "show_fz_" + gId;
            if (hudSettings[showKey] === false) {
                const el = document.getElementById(`fz-counter-${gId}`);
                if (el) el.remove();
                return;
            }

            let el = document.getElementById(`fz-counter-${gId}`);
            if (!el) {
                el = document.createElement("div");
                el.id = `fz-counter-${gId}`;
                el.style.cssText = `
                    position: absolute;
                    display: flex;
                    gap: 8px;
                    align-items: center;
                    background: rgba(30, 30, 30, 0.65);
                    backdrop-filter: blur(10px);
                    border: 1px solid rgba(255, 255, 255, 0.1);
                    border-radius: 12px;
                    padding: 8px 16px;
                    color: #ff4500;
                    font-family: sans-serif;
                    font-size: 20px;
                    font-weight: bold;
                    pointer-events: none;
                    user-select: none;
                    box-shadow: 0 4px 20px rgba(0,0,0,0.3);
                    z-index: 1000;
                    transition: transform 0.1s ease;
                `;
                this.container.appendChild(el);
            }

            el.style.padding = `${counterPadY}px ${counterPadX}px`;
            el.style.fontSize = `${counterFont}px`;

            // Update texture/icon and text if changed
            const imgEl = el.querySelector("img");
            const spanEl = el.querySelector("span");

            const currentTex = imgEl ? imgEl.src : "";
            const expectedTex = group.itemTexture;

            if (!imgEl || !spanEl || !currentTex.includes(expectedTex)) {
                el.innerHTML = `
                    <img src="${expectedTex}" style="width: ${counterIcon}px; height: ${counterIcon}px; object-fit: contain;">
                    <span>${count}</span>
                `;
            } else {
                const oldCount = parseInt(spanEl.textContent || "0");
                if (oldCount !== count) {
                    spanEl.textContent = count.toString();

                    // Beautiful micro-animation on update!
                    el.style.transform = "scale(1.2)";
                    setTimeout(() => {
                        if (el) el.style.transform = "scale(1.0)";
                    }, 100);
                }
            }

            // Position the counter
            const posKey = "pos_fz_" + gId;
            const customPos = hudSettings[posKey];
            if (customPos) {
                this.applyPosition(el, customPos);
            } else {
                // Default position staggered vertically
                el.style.top = `${metrics.edge + idx * scaleHUDValue(55, this.container, 36, 55)}px`;
                el.style.left = "50%";
                el.style.bottom = "auto";
                el.style.right = "auto";
                el.style.transform = "translateX(-50%)";
            }
        });

        this.applyHUDConstraints();
        this.applyHUDAnchors();
        this.keepHUDInsideViewport();
        this.applyHUDConstraints();
        this.applyLayerOrder();
    }
}

export function getActiveFarmingGroups(game: any) {
    const groups: { [id: string]: { groupId: string; itemTexture: string; itemValue: number } } = {};

    // 1. Scan from editable map objects (if in scene)
    if (game.sceneManager?.scene) {
        byKind(game.sceneManager.scene.children, "farming_zone", game.animationFrameId).forEach((obj: any) => {
            if (obj.userData?.isEditableMapObject) {
                const props = obj.userData.logicProperties || {};
                const gId = props.groupId || "Grupo 1";
                const tex = props.itemTexture || "/assets/textures/fuego.png";
                const val = props.itemValue || 1;
                if (!groups[gId]) {
                    groups[gId] = { groupId: gId, itemTexture: tex, itemValue: val };
                }
            }
        });
    }

    // 2. Scan from game.farmingZones array
    if (game.farmingZones && Array.isArray(game.farmingZones)) {
        game.farmingZones.forEach((zone: any) => {
            const gId = zone.groupId || "Grupo 1";
            const tex = zone.itemTexture || "/assets/textures/fuego.png";
            const val = zone.itemValue || 1;
            if (!groups[gId]) {
                groups[gId] = { groupId: gId, itemTexture: tex, itemValue: val };
            }
        });
    }

    // 3. Scan from game.farmingZone (single direct reference if active)
    if (game.farmingZone) {
        const zone = game.farmingZone;
        const gId = zone.groupId || "Grupo 1";
        const tex = zone.itemTexture || "/assets/textures/fuego.png";
        const val = zone.itemValue || 1;
        if (!groups[gId]) {
            groups[gId] = { groupId: gId, itemTexture: tex, itemValue: val };
        }
    }

    return Object.values(groups);
}
