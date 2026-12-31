import * as THREE from "three";
import {
  FloatingTextLayer,
  HUDStage,
  compileUiPackToTheme,
  type HUDInstanceConfig,
  type HUDLayoutConfig,
  type UIComponentDefinition,
  type UIThemePack,
  type UiPackDocument,
} from "@viper/ui-engine/core";
import { fetchMapUiPacksApi } from "../platform/api";
import { loadStoredUiPacks, syncMyUiPacksFromServer } from "./UiPackStorage";
import {
  vanillaTheme,
  type HotbarSlot,
  type PaintRow,
  type RaceDirectionData,
  type RaceNoticeState,
  type RaceStandingsState,
  type StuntBannerState,
} from "./bridgeTypes";
import type { HUDConfig, UIPosition } from "../types";
import type { VehicleHUDData } from "./modules/VehicleHUD";
import type { RaceCard } from "./modules/RaceHUD";
import type { RaceDirection } from "../checkpoints/RaceGuidance";
import { getActiveFarmingGroups } from "./GameHUD";

export interface LegacyMigrationOptions {
  hideHUD?: boolean;
  activeFarmingGroupIds?: string[];
  includeMobileControls?: boolean;
  isEditor?: boolean;
}

/**
 * Pure migrator from legacy `HUDConfig` (persisted on role profiles)
 * to the headless `@viper/ui-engine` `HUDLayoutConfig`.
 */
function compactSize(width: unknown, height: unknown): { width?: number; height?: number } | undefined {
  const out: { width?: number; height?: number } = {};
  if (typeof width === "number" && Number.isFinite(width)) out.width = width;
  if (typeof height === "number" && Number.isFinite(height)) out.height = height;
  return out.width !== undefined || out.height !== undefined ? out : undefined;
}

function compactObj<T extends Record<string, unknown>>(obj: T): Partial<T> {
  const out: Partial<T> = {};
  for (const [key, value] of Object.entries(obj)) {
    if (value !== undefined) (out as Record<string, unknown>)[key] = value;
  }
  return out;
}

function normalizeSlotPositions(raw: unknown): Record<number, { left: string; top: string }> {
  const out: Record<number, { left: string; top: string }> = {};
  if (Array.isArray(raw)) {
    raw.forEach((pos, idx) => {
      if (pos && typeof pos === "object" && typeof (pos as any).left === "string" && typeof (pos as any).top === "string") {
        out[idx] = { left: (pos as any).left, top: (pos as any).top };
      }
    });
    return out;
  }
  if (raw && typeof raw === "object") {
    for (const [k, pos] of Object.entries(raw)) {
      const idx = Number(k);
      if (Number.isInteger(idx) && idx >= 0 && pos && typeof pos === "object") {
        const p = pos as { left?: unknown; top?: unknown };
        if (typeof p.left === "string" && typeof p.top === "string") {
          out[idx] = { left: p.left, top: p.top };
        }
      }
    }
  }
  return out;
}

export function legacyHudSettingsToEngineConfig(
  settings: HUDConfig,
  options: LegacyMigrationOptions = {},
): HUDLayoutConfig {
  const s = settings as Record<string, any>;
  const instances: HUDInstanceConfig[] = [];

  if (s.showHealth !== false) {
    instances.push({
      id: "health",
      type: "meter",
      label: "Salud",
      visible: Boolean(s.showHealth ?? true),
      pos: s.healthPos,
      size: { width: s.healthWidth ?? 300, height: s.healthHeight ?? 20 },
      props: {
        variant: s.healthStyle ?? "bar",
        orientation: s.healthOrientation ?? "horizontal",
        width: s.healthWidth ?? 300,
        height: s.healthHeight ?? 20,
        showText: Boolean(s.healthShowText ?? true),
        colorStart: "#ff3333",
        colorEnd: "#ff6666",
        textMode: "ratio",
        heartCount: 5,
      },
    });
  }

  if (s.showJump !== false) {
    instances.push({
      id: "jump",
      type: "meter",
      label: "Salto",
      visible: Boolean(s.showJump ?? true),
      pos: s.jumpPos,
      size: { width: s.jumpWidth ?? 200, height: s.jumpHeight ?? 8 },
      props: {
        variant: s.jumpStyle ?? "bar",
        orientation: s.jumpOrientation ?? "horizontal",
        width: s.jumpWidth ?? 200,
        height: s.jumpHeight ?? 8,
        showText: Boolean(s.jumpShowText ?? false),
        colorStart: "#33ccff",
        colorEnd: "#3388ff",
        textMode: "floor",
      },
    });
  }

  if (s.showStamina !== false) {
    instances.push({
      id: "stamina",
      type: "meter",
      label: "Estamina",
      visible: Boolean(s.showStamina ?? true),
      pos: s.staminaPos,
      size: { width: s.staminaWidth ?? 200, height: s.staminaHeight ?? 8 },
      props: {
        variant: s.staminaStyle ?? "bar",
        orientation: s.staminaOrientation ?? "horizontal",
        width: s.staminaWidth ?? 200,
        height: s.staminaHeight ?? 8,
        showText: Boolean(s.staminaShowText ?? false),
        colorStart: "#ffcc00",
        colorEnd: "#ff5500",
        textMode: "round",
      },
    });
  }

  if (s.showInventory !== false) {
    instances.push({
      id: "inventory",
      type: "hotbar",
      label: "Inventario",
      visible: Boolean(s.showInventory ?? true),
      pos: s.inventoryPos,
      props: {
        slots: s.inventorySlots ?? 9,
        slotSize: s.inventorySlotSize ?? 50,
        fixedSlotSize: Boolean(s.inventoryFixedSlotSize ?? false),
        padding: s.inventoryPadding ?? 10,
        containerWidth: s.inventoryContainerWidth,
        containerHeight: s.inventoryContainerHeight,
        freeLayout: Boolean(s.inventoryFreeLayout ?? false),
        slotAlignment: s.inventorySlotAlignment ?? "center",
        slotPositions: normalizeSlotPositions(s.inventorySlotPositions),
      },
    });
  }

  const gaugeMap: Array<[string, string]> = [
    ["vehicleSpeed", "gauge.speed"],
    ["vehicleFuel", "gauge.fuel"],
    ["vehicleDurability", "gauge.durability"],
  ];
  for (const [id, type] of gaugeMap) {
    const showKey = "show" + id[0]!.toUpperCase() + id.slice(1);
    if (s[showKey] === false) continue;
    instances.push({
      id,
      type,
      visible: true,
      pos: s[id + "Pos"],
      size: compactSize(s[id + "Width"], s[id + "Height"]),
      props: compactObj({
        width: s[id + "Width"],
        height: s[id + "Height"],
        showText: s[id + "ShowText"] !== false,
      }),
    });
  }

  if (s.showVehicleStunts !== false) {
    instances.push({
      id: "vehicleStunts",
      type: "banner.stunt",
      visible: true,
      pos: s.vehicleStuntsPos,
      size: { width: s.vehicleStuntsWidth ?? 280, height: s.vehicleStuntsHeight ?? 110 },
      props: {
        width: s.vehicleStuntsWidth ?? 280,
        height: s.vehicleStuntsHeight ?? 110,
        showDetails: s.vehicleStuntsShowText !== false,
        showTotal: s.vehicleStuntsShowTotal === true,
      },
    });
  }

  const raceMap: Array<[string, string]> = [
    ["raceNotice", "race.notice"],
    ["raceStandings", "race.standings"],
    ["racePosition", "race.position"],
    ["raceMinimap", "race.minimap"],
    ["raceLaps", "race.laps"],
  ];
  for (const [id, type] of raceMap) {
    const showKey = "show" + id[0]!.toUpperCase() + id.slice(1);
    if (s[showKey] === false) continue;
    instances.push({
      id,
      type,
      visible: true,
      pos: s[id + "Pos"],
      size: compactSize(s[id + "Width"], s[id + "Height"]),
      props: compactObj({ width: s[id + "Width"], height: s[id + "Height"] }),
    });
  }

  if (s.showRaceDirection !== false) {
    instances.push({
      id: "raceDirection",
      type: "race.direction",
      visible: true,
      pos: s.raceDirectionPos,
      size: { width: s.raceDirectionWidth ?? 316, height: s.raceDirectionHeight ?? 84 },
      props: {
        width: s.raceDirectionWidth ?? 316,
        height: s.raceDirectionHeight ?? 84,
        arrowOnly: s.raceDirectionArrowOnly !== false,
        showMissing: s.raceDirectionMissing !== false,
        alwaysShow: Boolean(s.raceDirectionAlways),
        styles: s.raceDirectionStyles ?? {
          next: { color: "#42e58b", size: 80 },
          wrong: { color: "#ff7968", size: 80 },
          missing: { color: "#ffcc55", size: 80 },
        },
      },
    });
  }

  if (s.showPaintScore !== false) {
    instances.push({
      id: "paintScore",
      type: "territory.score",
      visible: true,
      pos: s.paintScorePos,
      size: { width: s.paintScoreWidth ?? 504, height: s.paintScoreHeight ?? 96 },
      props: {
        width: s.paintScoreWidth ?? 504,
        height: s.paintScoreHeight ?? 96,
        ownOnly: Boolean(s.paintScoreOwn),
        showMeters: s.paintScoreMeters !== false,
        hiddenIds: Array.isArray(s.paintScoreHidden) ? s.paintScoreHidden : [],
      },
    });
  }

  for (const gId of options.activeFarmingGroupIds ?? []) {
    if (s[`show_fz_${gId}`] === false) continue;
    instances.push({
      id: `fz_${gId}`,
      type: "counter",
      label: `Farmeo: ${gId}`,
      visible: true,
      pos: s[`pos_fz_${gId}`],
    });
  }

  if (options.includeMobileControls) {
    instances.push({
      id: "mobileControls",
      type: "controls.mobile",
      visible: true,
      pos: { top: "0", left: "0" },
      props: { showEditorShortcuts: Boolean(options.isEditor) },
    });
  }

  return {
    themeId: s.themeId ?? "vanilla",
    hidden: Boolean(options.hideHUD),
    layerOrder: s.layerOrder ? [...s.layerOrder] : ["health", "jump", "stamina", "inventory"],
    hudAnchors: s.hudAnchors ? { ...s.hudAnchors } : {},
    hudConstraints: s.hudConstraints ? { ...s.hudConstraints } : {},
    instances,
  };
}

/**
 * Writes an edited `HUDLayoutConfig` back into the persisted legacy `HUDConfig`
 * shape so `PlayerConfigManager` and existing network sync remain compatible.
 */
export function engineConfigToLegacyHudSettings(
  config: HUDLayoutConfig,
  base: HUDConfig = {},
): HUDConfig {
  const next: Record<string, any> = {
    ...base,
    themeId: config.themeId ?? base.themeId ?? "vanilla",
    layerOrder: config.layerOrder ? [...config.layerOrder] : base.layerOrder,
    hudAnchors: config.hudAnchors ? { ...config.hudAnchors } : base.hudAnchors,
    hudConstraints: config.hudConstraints ? { ...config.hudConstraints } : base.hudConstraints,
  };

  for (const inst of config.instances) {
    const p = (inst.props ?? {}) as Record<string, any>;
    const visible = inst.visible !== false;

    if (inst.id === "health" || inst.id === "jump" || inst.id === "stamina") {
      const cap = inst.id[0]!.toUpperCase() + inst.id.slice(1);
      next[`show${cap}`] = visible;
      if (inst.pos) next[`${inst.id}Pos`] = inst.pos;
      if (p.variant !== undefined) next[`${inst.id}Style`] = p.variant;
      if (p.orientation !== undefined) next[`${inst.id}Orientation`] = p.orientation;
      if (p.width !== undefined) next[`${inst.id}Width`] = p.width;
      if (p.height !== undefined) next[`${inst.id}Height`] = p.height;
      if (p.showText !== undefined) next[`${inst.id}ShowText`] = p.showText;
      continue;
    }

    if (inst.id === "inventory") {
      next.showInventory = visible;
      if (inst.pos) next.inventoryPos = inst.pos;
      if (p.slots !== undefined) next.inventorySlots = p.slots;
      if (p.slotSize !== undefined) next.inventorySlotSize = p.slotSize;
      if (p.fixedSlotSize !== undefined) next.inventoryFixedSlotSize = Boolean(p.fixedSlotSize);
      if (p.padding !== undefined) next.inventoryPadding = p.padding;
      if (p.containerWidth !== undefined) next.inventoryContainerWidth = p.containerWidth;
      else delete next.inventoryContainerWidth;
      if (p.containerHeight !== undefined) next.inventoryContainerHeight = p.containerHeight;
      else delete next.inventoryContainerHeight;
      if (p.freeLayout !== undefined) next.inventoryFreeLayout = p.freeLayout;
      if (p.slotAlignment !== undefined) next.inventorySlotAlignment = p.slotAlignment;
      if (p.slotPositions !== undefined) next.inventorySlotPositions = p.slotPositions;
      continue;
    }

    if (inst.id === "paintScore") {
      next.showPaintScore = visible;
      if (inst.pos) next.paintScorePos = inst.pos;
      if (p.width !== undefined) next.paintScoreWidth = p.width;
      if (p.height !== undefined) next.paintScoreHeight = p.height;
      if (p.ownOnly !== undefined) next.paintScoreOwn = p.ownOnly;
      if (p.showMeters !== undefined) next.paintScoreMeters = p.showMeters;
      continue;
    }

    if (inst.id.startsWith("fz_")) {
      const gId = inst.id.slice(3);
      next[`show_fz_${gId}`] = visible;
      if (inst.pos) next[`pos_fz_${gId}`] = inst.pos;
      continue;
    }

    const cap = inst.id[0]!.toUpperCase() + inst.id.slice(1);
    next[`show${cap}`] = visible;
    if (inst.pos) next[`${inst.id}Pos`] = inst.pos;
    if (p.width !== undefined) next[`${inst.id}Width`] = p.width;
    if (p.height !== undefined) next[`${inst.id}Height`] = p.height;
    if (inst.id.startsWith("vehicle") && inst.id !== "vehicleStunts" && p.showText !== undefined) {
      next[`${inst.id}ShowText`] = p.showText;
    }
    if (inst.id === "vehicleStunts") {
      if (p.showDetails !== undefined) next.vehicleStuntsShowText = p.showDetails;
      if (p.showTotal !== undefined) next.vehicleStuntsShowTotal = p.showTotal;
    }
    if (inst.id === "raceDirection") {
      if (p.arrowOnly !== undefined) next.raceDirectionArrowOnly = p.arrowOnly;
      if (p.showMissing !== undefined) next.raceDirectionMissing = p.showMissing;
      if (p.alwaysShow !== undefined) next.raceDirectionAlways = p.alwaysShow;
    }
  }

  return next as HUDConfig;
}

/**
 * Thin adapter connecting `THREE-game` runtime events to `@viper/ui-engine`.
 * Translates domain objects (character stats, inventory, vehicles, races,
 * paint territory, farming zones, 3D world prompts and floating damage) into
 * plain state updates for the active `UIThemePack`.
 */
export class GameHUDBridge {
  readonly stage: HUDStage;
  private floatingText: FloatingTextLayer<{ x: number; y: number; z: number }> | null = null;
  private noticeTimer: number | null = null;
  private lastSettings: HUDConfig = {};
  private lastFarmingIds: string[] = [];
  private game: any;

  constructor(game?: any, options?: { themeId?: string; zIndex?: number }) {
    this.game = game;
    this.stage = new HUDStage({
      id: "vp-hud-stage",
      zIndex: options?.zIndex ?? 900,
      mode: "live",
      themeId: options?.themeId ?? "vanilla",
      includeCompatAliases: true,
      onEvent: (instanceId, event, payload) => this.handleComponentEvent(instanceId, event, payload),
    });
    this.stage.registerTheme(vanillaTheme);
    for (const storedPack of loadStoredUiPacks()) {
      try {
        this.registerUiPack(storedPack);
      } catch {
        // Ignore corrupted or incompatible stored pack
      }
    }
  }

  /**
   * Validates and compiles a creator-supplied JSON UiPack into a runnable theme
   * without executing arbitrary JavaScript. Inherits missing widgets from `vanilla`.
   */
  /**
   * Syncs the authenticated creator's private UI packs from the server
   * and registers them in the local stage resolver.
   */
  async syncMyUiPacks(): Promise<void> {
    const packs = await syncMyUiPacksFromServer();
    for (const pack of packs) {
      try {
        this.registerUiPack(pack);
      } catch {
        // Ignore incompatible pack
      }
    }
  }

  /**
   * Loads ONLY the UI packs explicitly attached to a readable map so players
   * render the creator's HUD without gaining library access to those packs.
   */
  async loadMapUiPacks(mapIdOrSlug: string): Promise<string[]> {
    const response = await fetchMapUiPacksApi(mapIdOrSlug);
    const loadedIds: string[] = [];
    for (const entry of response.uiPacks) {
      if (!entry.pack) continue;
      try {
        const theme = this.registerUiPack(entry.pack as UiPackDocument);
        loadedIds.push(theme.id);
      } catch {
        // Skip invalid remote pack
      }
    }
    return loadedIds;
  }

  registerUiPack(
    pack: UiPackDocument,
    resolveAssetUrl?: (assetRef: string) => string,
  ): UIThemePack {
    const theme = compileUiPackToTheme(pack, {
      baseTheme: vanillaTheme,
      resolveAssetUrl,
    });
    this.stage.registerTheme(theme);
    return theme;
  }

  applyUiPack(
    pack: UiPackDocument,
    resolveAssetUrl?: (assetRef: string) => string,
  ): UIThemePack {
    const theme = this.registerUiPack(pack, resolveAssetUrl);
    this.setTheme(theme.id);
    return theme;
  }

  setGame(game: any): void {
    this.game = game;
  }

  registerTheme(theme: UIThemePack): void {
    this.stage.registerTheme(theme);
  }

  setTheme(themeId: string): boolean {
    const ok = this.stage.setTheme(themeId);
    if (ok) this.lastSettings.themeId = themeId;
    return ok;
  }

  getActiveThemeId(): string {
    return this.stage.getActiveThemeId();
  }

  registerOverride<TState, TProps extends Record<string, unknown>>(
    type: string,
    definition: UIComponentDefinition<TState, TProps>,
  ): void {
    this.stage.registerOverride(type, definition);
  }

  clearOverride(type: string): void {
    this.stage.clearOverride(type);
  }

  applySettings(settings: HUDConfig, options: LegacyMigrationOptions = {}): void {
    this.lastSettings = settings || {};
    const groupIds =
      options.activeFarmingGroupIds ??
      (this.game ? getActiveFarmingGroups(this.game).map((g) => g.groupId) : []);
    this.lastFarmingIds = groupIds;

    const config = legacyHudSettingsToEngineConfig(this.lastSettings, {
      ...options,
      activeFarmingGroupIds: groupIds,
    });
    this.stage.render(config);
  }

  updateHealth(current: number, max: number): void {
    this.stage.updateInstance("health", { current, max });
  }

  updateJump(current: number, max: number): void {
    this.stage.updateInstance("jump", { current, max });
  }

  updateStamina(current: number, max: number): void {
    this.stage.updateInstance("stamina", { current, max });
  }

  updateInventory(rawSlots: Array<any>, activeIndex: number): void {
    const slots: Array<HotbarSlot | null> = rawSlots.map((item) =>
      item
        ? {
            uid: this.game?.gameMode === "editor" ? item.uid : undefined,
            label: item.name,
            iconUrl: item.iconPath,
            count: typeof item.count === "number" ? item.count : undefined,
            durability: item.type === "java_item" && item.remaining > 0
              ? { left: item.remaining, total: item.entry.uses }
              : undefined,
          }
        : null,
    );
    this.stage.updateInstance("inventory", { slots, activeIndex });
  }

  updateVehicle(data: VehicleHUDData | null): void {
    const visible = data !== null && !this.game?.playerConfigManager?.getCurrentProfile?.()?.hideHUD;
    for (const id of ["vehicleSpeed", "vehicleFuel", "vehicleDurability"]) {
      this.stage.setInstanceVisible(id, visible);
    }
    if (!visible || !data) return;
    const broken = data.durabilityEnabled && data.durability <= 0;
    this.stage.updateInstance("vehicleSpeed", {
      speed: data.speed,
      maxSpeed: data.maxSpeed,
      jetpack: data.jetpack,
      broken,
    });
    this.stage.updateInstance("vehicleFuel", {
      fuel: data.fuel,
      maxFuel: data.maxFuel,
    });
    this.stage.updateInstance("vehicleDurability", {
      value: data.durability,
      max: data.maxDurability,
      enabled: data.durabilityEnabled,
      broken,
    });
  }

  updateStuntBanner(state: StuntBannerState): void {
    this.stage.updateInstance("vehicleStunts", state);
  }

  updateRaceStandings(cards: RaceCard[]): void {
    const first = cards[0];
    const payload: RaceStandingsState | null = first
      ? {
          id: first.id,
          racers: first.racers ?? [],
          course: first.course,
          lap: first.lap,
          goal: first.goal,
          position: first.position,
        }
      : null;
    for (const id of ["raceStandings", "racePosition", "raceMinimap", "raceLaps"]) {
      this.stage.updateInstance(id, payload);
    }
  }

  updateRaceDirection(direction?: RaceDirection): void {
    const payload: RaceDirectionData | null = direction
      ? {
          angle: direction.angle,
          next: direction.next,
          missing: direction.missing,
          distance: direction.distance,
        }
      : null;
    this.stage.updateInstance("raceDirection", payload);
  }

  showRaceNotice(card?: RaceCard, duration = 3200): void {
    if (this.noticeTimer !== null) {
      window.clearTimeout(this.noticeTimer);
      this.noticeTimer = null;
    }
    const payload: RaceNoticeState | null = card
      ? {
          title: card.title,
          lines: card.lines,
          accent: card.accent,
          position: card.position,
          fieldSize: card.fieldSize,
        }
      : null;
    this.stage.updateInstance("raceNotice", payload);
    if (card) {
      this.noticeTimer = window.setTimeout(() => {
        this.noticeTimer = null;
        this.stage.updateInstance("raceNotice", null);
      }, duration);
    }
  }

  updatePaintScore(rows: PaintRow[], totalArea: number, ownId: string): void {
    this.stage.updateInstance("paintScore", { rows, totalArea, ownId });
  }

  updateTimer(timeSeconds: number, style: string, position: UIPosition = "top-center"): void {
    if (!this.stage.getElement("timer")) {
      const cfg = this.stage.getLayoutConfig();
      cfg.instances.push({
        id: "timer",
        type: "timer",
        visible: true,
        pos: position,
        props: { variant: style || "style1" },
      });
      this.stage.render(cfg);
    } else {
      this.stage.configureInstance("timer", { variant: style || "style1" });
    }
    this.stage.updateInstance("timer", { seconds: timeSeconds, active: true });
  }

  hideTimer(): void {
    this.stage.updateInstance("timer", { seconds: 0, active: false });
  }

  updateFarmingCounters(game: any): void {
    const groups = getActiveFarmingGroups(game);
    const nextIds = groups.map((g) => g.groupId);
    const changed =
      nextIds.length !== this.lastFarmingIds.length ||
      nextIds.some((id, i) => id !== this.lastFarmingIds[i]);

    if (changed) {
      this.applySettings(this.lastSettings, { activeFarmingGroupIds: nextIds });
    }

    for (const group of groups) {
      this.stage.updateInstance(`fz_${group.groupId}`, {
        label: group.groupId,
        iconUrl: group.itemTexture,
        count: game.farmingZoneCounts?.[group.groupId] ?? 0,
      });
    }
  }

  spawnFloatingText(
    text: string | number,
    worldPos: { x: number; y: number; z: number },
    color?: string,
    duration = 1.0,
  ): void {
    if (!this.floatingText && this.game?.sceneManager?.camera) {
      const scratch = new THREE.Vector3();
      this.floatingText = new FloatingTextLayer({
        projector: (pos) => {
          const camera = this.game?.sceneManager?.camera;
          if (!camera) return { x: 0, y: 0, visible: false };
          scratch.set(pos.x, pos.y, pos.z).project(camera);
          if (scratch.z >= 1) return { x: 0, y: 0, visible: false };
          return {
            x: (scratch.x * 0.5 + 0.5) * window.innerWidth,
            y: -scratch.y * 0.5 * window.innerHeight + 0.5 * window.innerHeight,
            visible: true,
          };
        },
      });
    }
    this.floatingText?.spawn(text, worldPos, color, duration);
  }

  update(dt: number): void {
    this.floatingText?.update(dt);
  }

  getElement(id: string): HTMLElement | null {
    return this.stage.getElement(id);
  }

  suppress(reason: string): void {
    this.stage.suppress(reason);
  }

  release(reason: string): void {
    this.stage.release(reason);
  }

  destroy(): void {
    if (this.noticeTimer !== null) {
      window.clearTimeout(this.noticeTimer);
      this.noticeTimer = null;
    }
    this.floatingText?.destroy();
    this.floatingText = null;
    this.stage.destroy();
  }

  private handleComponentEvent(instanceId: string, event: string, payload?: unknown): void {
    if (instanceId === "inventory") {
      if (event === "selectSlot" && typeof payload === "number") {
        this.game?.inventoryManager?.selectSlot?.(payload);
      } else if (event === "useSlot" && typeof payload === "number") {
        this.game?.javaGear?.equip(payload);
      } else if (event === "dropSlot" && payload && typeof payload === "object") {
        const { from, to } = payload as { from: number; to: number };
        const inv = this.game?.inventoryManager;
        if (inv && Array.isArray(inv.slots) && from !== to) {
          const tmp = inv.slots[from];
          inv.slots[from] = inv.slots[to];
          inv.slots[to] = tmp;
          inv.updateUI?.();
          if (inv.currentSlotIndex === from || inv.currentSlotIndex === to) inv.onItemChange?.(inv.getCurrentItem());
        }
      } else if (event === "dropExternal" && payload && typeof payload === "object") {
        const { to } = payload as { to: number };
        this.game?.inventoryManager?.handleDrop?.(to);
      }
      return;
    }

    if (instanceId === "mobileControls") {
      const data = (payload ?? {}) as Record<string, any>;
      if (event === "virtualInput") {
        this.game?.inputManager?.setVirtualInput?.(data.key, Boolean(data.pressed));
      } else if (event === "action") {
        if (data.action === "interact") {
          document.dispatchEvent(
            new KeyboardEvent(data.pressed ? "keydown" : "keyup", { key: "f", bubbles: true }),
          );
        } else if (data.action === "reload" || data.action === "drop") {
          if (data.pressed) {
            const key = data.action === "reload" ? "r" : "q";
            document.dispatchEvent(new KeyboardEvent("keydown", { key, bubbles: true }));
            document.dispatchEvent(new KeyboardEvent("keyup", { key, bubbles: true }));
          }
        } else if (data.action === "spectator-prev" || data.action === "spectator-next") {
          if (data.pressed) this.game?.deathManager?.cycleSpectatorTarget?.(data.action === "spectator-next" ? 1 : -1);
        } else if (data.action === "spectator-view") {
          if (data.pressed) this.game?.deathManager?.toggleSpectatorPerspective?.();
        } else {
          this.game?.inputManager?.setVirtualInput?.(data.action, Boolean(data.pressed));
        }
      } else if (event === "editorAction") {
        this.game?.editorExplorer?.performMobileAction?.(data.action);
      } else if (event === "look") {
        this.game?.cameraController?.handleTouchLook?.(data.dx ?? 0, data.dy ?? 0);
      } else if (event === "menuAction") {
        switch (data.action) {
          case "settings": this.game?.cameraController?.togglePause?.(); break;
          case "chat":
            if (this.game?.chatManager?.isChatOpen) this.game.chatManager.closeChat();
            else this.game?.chatManager?.openChat?.();
            break;
          case "camera":
            if (this.game?.deathManager?.isSpectator) this.game.deathManager.toggleSpectatorPerspective();
            else this.game?.cameraController?.toggleCameraMode?.();
            break;
          case "build": this.game?.constructionMenu?.toggle?.(); break;
          case "hierarchy": this.game?.editorExplorer?.toggleVisibility?.(); break;
          case "save":
            if (!this.game?.constructionMenu?.isVisible) this.game?.constructionMenu?.toggle?.();
            this.game?.constructionMenu?.switchTab?.("saveload");
            break;
        }
      }
    }
  }
}
