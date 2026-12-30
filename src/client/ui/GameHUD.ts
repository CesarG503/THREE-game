import { MatchTimers } from "./modules/MatchTimers";
import { inventoryCount } from "./modules/InventorySlots";
import type { UIThemePack } from "@viper/ui-engine/core";
import type { RaceDirection } from "../checkpoints/RaceGuidance";
import { ensureStaminaHUDDefaults } from "../managers/PlayerConfigManager";
import type { HUDConfig, UIPosition } from "../types";
import { GameHUDBridge } from "./GameHUDBridge";
import type { StuntBannerState } from "./bridgeTypes";
import type { RaceCard } from "./modules/RaceHUD";
import type { VehicleHUDData } from "./modules/VehicleHUD";

export function isMobileTouchDevice(): boolean {
  if (typeof window === "undefined" || typeof navigator === "undefined") return false;

  try {
    const urlParams = new URLSearchParams(window.location.search);
    if (urlParams.get("touch") === "1" || urlParams.get("mobile") === "1") return true;
    if (urlParams.get("touch") === "0" || urlParams.get("mobile") === "0") return false;
  } catch {
    // Ignore in test or non-browser environments
  }

  try {
    const pref = window.localStorage?.getItem("viper_touch_controls");
    if (pref === "enabled") return true;
    if (pref === "disabled") return false;
  } catch {
    // Ignore
  }

  const ua = navigator.userAgent || "";
  const isMobileUA =
    /Android|webOS|iPhone|iPad|iPod|BlackBerry|IEMobile|Opera Mini|Mobile/i.test(ua) ||
    (navigator.platform === "MacIntel" && navigator.maxTouchPoints > 1);

  const viewportWidth = window.visualViewport?.width || window.innerWidth || 1920;
  const viewportHeight = window.visualViewport?.height || window.innerHeight || 1080;
  const isSmallScreen = viewportWidth <= 920 && viewportHeight <= 540;

  const isWindowsPC = /Windows NT|Win64|WOW64|Win32/i.test(ua);
  const isDesktopMac = /Macintosh/i.test(ua) && navigator.maxTouchPoints <= 1;
  const isDesktopLinux = /Linux/i.test(ua) && !/Android/i.test(ua);

  if ((isWindowsPC || isDesktopMac || isDesktopLinux) && !isSmallScreen) {
    return false;
  }

  const hasFinePointer = Boolean(window.matchMedia?.("(pointer: fine)").matches);
  const hasCoarsePointer = Boolean(window.matchMedia?.("(pointer: coarse)").matches);

  if (!isMobileUA && hasFinePointer && !isSmallScreen) {
    return false;
  }

  const hasTouch = navigator.maxTouchPoints > 0 || "ontouchstart" in window;
  if (!hasTouch) return false;
  if (isMobileUA) return true;
  if (hasCoarsePointer && !hasFinePointer) return true;
  if (isSmallScreen && !hasFinePointer) return true;

  return false;
}

/**
 * Unified HUD facade powered exclusively by `@viper/ui-engine` (`HUDStage` via `GameHUDBridge`).
 * The legacy imperative DOM HUD renderer and `HUDConfigPanel` have been retired.
 */
export class GameHUD {
  bridge: GameHUDBridge | null = null;
  settings: HUDConfig = {};
  isDestroyed = false;
  game: any = null;

  private lastHealth: { current: number; max: number } | null = null;
  private lastJump: { current: number; max: number } | null = null;
  private lastStamina: { current: number; max: number } | null = null;
  private lastInventory: { slots: Array<any>; activeIndex: number } | null = null;
  private lastStunt: StuntBannerState | null = null;
  private lastVehicle: VehicleHUDData | null = null;
  private lastStandings: RaceCard[] | null = null;
  private lastDirection: RaceDirection | undefined;
  private lastPaintScore: {
    rows: Array<{ id: string; name: string; color: string; area: number }>;
    totalArea: number;
    ownId: string;
  } | null = null;
  private lastTimer: { seconds: number; style: string; position: UIPosition } | null = null;

  readonly matchTimers = new MatchTimers();

  constructor() {
    this.hideLegacyInventoryContainer();
    this.ensureBridge();
  }

  get container(): HTMLElement {
    return this.ensureBridge().stage.container;
  }

  isEngineMode(): boolean {
    return true;
  }

  /** Retained as a no-op for external compatibility; engine mode is always active. */
  enableEngineMode(_enabled = true): void {
    this.ensureBridge();
    this.hideLegacyInventoryContainer();
  }

  ensureBridge(): GameHUDBridge {
    if (!this.bridge) {
      this.bridge = new GameHUDBridge(this.game, {
        themeId: this.settings.themeId ?? "vanilla",
      });
    } else if (this.game) {
      this.bridge.setGame(this.game);
    }
    return this.bridge;
  }

  private hideLegacyInventoryContainer(): void {
    if (typeof document === "undefined") return;
    const legacyInventory = document.getElementById("inventory-container");
    if (legacyInventory) {
      legacyInventory.style.display = "none";
      legacyInventory.style.visibility = "hidden";
      legacyInventory.style.pointerEvents = "none";
    }
    document.getElementById("game-hud-layer")?.remove();
  }

  registerTheme(theme: UIThemePack): void {
    this.ensureBridge().registerTheme(theme);
  }

  setTheme(themeId: string): boolean {
    const bridge = this.ensureBridge();
    const ok = bridge.setTheme(themeId);
    if (!ok) return false;
    this.settings.themeId = themeId;
    if (!this.isDestroyed) {
      this.createHUD(this.settings);
    }
    return true;
  }

  getActiveThemeId(): string {
    return this.bridge?.getActiveThemeId() ?? this.settings.themeId ?? "vanilla";
  }

  // Only hide the mounted HUD. Role settings and live widgets keep updating.
  private cinematic = false;

  setCinematic(hidden: boolean): void {
    if (this.isDestroyed || this.cinematic === hidden) return;
    this.cinematic = hidden;
    this.syncVisibility();
  }

  private syncVisibility(): boolean {
    const roleHidden = Boolean(this.game?.playerConfigManager?.getCurrentProfile?.()?.hideHUD);
    document.body.classList.toggle("player-hud-hidden", this.cinematic || roleHidden);
    document.body.classList.toggle("player-cinematic", this.cinematic);
    return roleHidden;
  }

  createHUD(settings: HUDConfig): void {
    if (this.isDestroyed) return;
    this.settings = settings || {};
    this.game?.inventoryManager?.setCapacity?.(inventoryCount(this.settings.inventorySlots));
    ensureStaminaHUDDefaults(this.settings);
    this.hideLegacyInventoryContainer();

    const bridge = this.ensureBridge();
    const hideHUD = this.syncVisibility();
    const isMobile = isMobileTouchDevice() && ["play", "editor"].includes(this.game?.gameMode);

    bridge.setGame(this.game);
    bridge.applySettings(this.settings, {
      hideHUD,
      includeMobileControls: isMobile && !hideHUD,
      isEditor: this.game?.gameMode === "editor",
    });

    if (this.lastHealth) bridge.updateHealth(this.lastHealth.current, this.lastHealth.max);
    if (this.lastJump) bridge.updateJump(this.lastJump.current, this.lastJump.max);
    if (this.lastStamina) bridge.updateStamina(this.lastStamina.current, this.lastStamina.max);
    if (this.lastInventory) {
      bridge.updateInventory(this.lastInventory.slots, this.lastInventory.activeIndex);
    }
    bridge.updateVehicle(this.lastVehicle);
    if (this.lastStunt) bridge.updateStuntBanner(this.lastStunt);
    if (this.lastStandings) bridge.updateRaceStandings(this.lastStandings);
    if (this.lastDirection !== undefined) bridge.updateRaceDirection(this.lastDirection);
    if (this.lastPaintScore) {
      bridge.updatePaintScore(
        this.lastPaintScore.rows,
        this.lastPaintScore.totalArea,
        this.lastPaintScore.ownId,
      );
    }
    this.container.append(this.matchTimers.element);
    if (this.lastTimer) {
      bridge.updateTimer(this.lastTimer.seconds, this.lastTimer.style, this.lastTimer.position);
    }
  }

  updateHealth(current: number, max: number): void {
    this.lastHealth = { current, max };
    this.ensureBridge().updateHealth(current, max);
  }

  updateJump(current: number, max: number): void {
    this.lastJump = { current, max };
    this.ensureBridge().updateJump(current, max);
  }

  updateStamina(current: number, max: number): void {
    this.lastStamina = { current, max };
    this.ensureBridge().updateStamina(current, max);
  }

  syncInventory(slots: Array<any>, activeIndex: number): void {
    this.lastInventory = { slots, activeIndex };
    this.hideLegacyInventoryContainer();
    this.ensureBridge().updateInventory(slots, activeIndex);
  }

  updateVehicle(data: VehicleHUDData | null): void {
    this.lastVehicle = data;
    this.ensureBridge().updateVehicle(data);
  }

  updateStuntBanner(state: StuntBannerState): void {
    if (this.isDestroyed) return;
    this.lastStunt = state.visible ? state : null;
    this.ensureBridge().updateStuntBanner(state);
  }

  updateRaceStandings(cards: RaceCard[]): void {
    this.lastStandings = cards;
    this.ensureBridge().updateRaceStandings(cards);
  }

  updateRaceDirection(direction?: RaceDirection): void {
    this.lastDirection = direction;
    this.ensureBridge().updateRaceDirection(direction);
  }

  showRaceNotice(card?: RaceCard, duration = 3200): void {
    this.ensureBridge().showRaceNotice(card, duration);
  }

  updatePaintScore(
    rows: Array<{ id: string; name: string; color: string; area: number }>,
    totalArea: number,
    ownId: string,
  ): void {
    this.lastPaintScore = { rows, totalArea, ownId };
    this.ensureBridge().updatePaintScore(rows, totalArea, ownId);
  }

  updateTimer(timeSeconds: number, style: string, position: UIPosition = "top-center"): void {
    this.lastTimer = { seconds: timeSeconds, style, position };
    this.ensureBridge().updateTimer(timeSeconds, style, position);
  }

  hideRaceTimer(): void {
    this.lastTimer = null;
    this.ensureBridge().hideTimer();
  }

  hideTimer(): void {
    this.hideRaceTimer();
    this.matchTimers.clear();
  }

  updateFarmingCounters(game: any): void {
    if (!game) return;
    this.ensureBridge().updateFarmingCounters(game);
  }

  getHudElement(id: string): HTMLElement | null {
    return this.bridge?.getElement(id) ?? null;
  }

  destroy(): void {
    if (this.isDestroyed) return;
    this.isDestroyed = true;
    document.body.classList.remove("player-hud-hidden", "player-cinematic");
    this.matchTimers.clear();
    this.bridge?.destroy();
    this.bridge = null;
  }
}

export function getActiveFarmingGroups(game: any) {
  const groups: { [id: string]: { groupId: string; itemTexture: string; itemValue: number } } = {};

  if (game.sceneManager?.scene) {
    game.sceneManager.scene.children.forEach((obj: any) => {
      if (obj.userData?.isEditableMapObject && obj.userData.mapObjectType === "farming_zone") {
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
