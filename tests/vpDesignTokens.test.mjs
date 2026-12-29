import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import { VP_VANILLA_TOKENS } from "../packages/ui-theme-vanilla/src/tokens.ts";

test("VP_VANILLA_TOKENS includes canonical base and Studio tokens", () => {
  const required = [
    "--vp-bg",
    "--vp-panel",
    "--vp-panel-2",
    "--vp-panel-3",
    "--vp-border-subtle",
    "--vp-border-normal",
    "--vp-border-hover",
    "--vp-border-focus",
    "--vp-text",
    "--vp-muted",
    "--vp-subtle",
    "--vp-accent",
    "--vp-accent-hover",
    "--vp-accent-muted",
    "--vp-accent-border",
    "--vp-success",
    "--vp-success-bg",
    "--vp-warning",
    "--vp-warning-bg",
    "--vp-danger",
    "--vp-danger-bg",
    "--vp-text-xs",
    "--vp-text-sm",
    "--vp-text-md",
    "--vp-text-lg",
    "--vp-text-xl",
    "--vp-text-title",
    "--vp-shadow-accent",
  ];
  for (const key of required) {
    assert.ok(key in VP_VANILLA_TOKENS, `Missing canonical token: ${key}`);
  }
});

test("platform/styles.ts and viperTheme.ts delegate :root tokens to injectBaseTokens", () => {
  const platformStyles = readFileSync(
    new URL("../src/client/ui/platform/styles.ts", import.meta.url),
    "utf8",
  );
  const viperTheme = readFileSync(
    new URL("../src/client/ui/viperTheme.ts", import.meta.url),
    "utf8",
  );

  assert.ok(platformStyles.includes("injectVpSystemStyles()"));
  assert.equal(/--vp-bg:\s*#/i.test(platformStyles), false);
  assert.equal(/\.vp-primary-btn\s*\{/.test(platformStyles), false);
  assert.equal(/\.vp-input,\s*\.vp-textarea\s*\{/.test(platformStyles), false);
  assert.equal(/\.vp-badge\s*\{/.test(platformStyles), false);

  assert.ok(viperTheme.includes("injectBaseTokens({ includeCompatAliases: true })"));
  assert.equal(/--viper-accent:\s*#/i.test(viperTheme), false);
  assert.ok(viperTheme.includes("@font-face"));
});

test("vpSystemCss and system factories expose the shared .vp-* kit", () => {
  const cssSrc = readFileSync(
    new URL("../packages/ui-theme-vanilla/src/styles/systemCss.ts", import.meta.url),
    "utf8",
  );
  const compSrc = readFileSync(
    new URL("../packages/ui-components/src/system/components.ts", import.meta.url),
    "utf8",
  );
  const indexSrc = readFileSync(
    new URL("../packages/ui-components/src/index.ts", import.meta.url),
    "utf8",
  );

  const requiredClasses = [
    ".vp-surface",
    ".vp-panel",
    ".vp-card",
    ".vp-btn",
    ".vp-primary-btn",
    ".vp-secondary-btn",
    ".vp-danger-btn",
    ".vp-ghost-btn",
    ".vp-btn--accent",
    ".vp-btn--tinted",
    ".vp-btn--icon",
    ".vp-field",
    ".vp-input",
    ".vp-textarea",
    ".vp-select",
    ".vp-range",
    ".vp-badge",
    ".vp-callout",
    ".vp-tabs",
    ".vp-tab",
    ".vp-overlay",
    ".vp-modal",
    ".vp-modal-header",
    ".vp-modal-body",
    ".vp-modal-footer",
  ];
  for (const cls of requiredClasses) {
    assert.ok(cssSrc.includes(cls), `Missing system CSS class: ${cls}`);
  }

  for (const fn of [
    "export function createVpButton",
    "export function createVpBadge",
    "export function createVpCallout",
    "export function createVpField",
    "export function createVpTabs",
    "export function createVpModal",
  ]) {
    assert.ok(compSrc.includes(fn), `Missing factory: ${fn}`);
  }

  assert.ok(indexSrc.includes('export * from "./system/index";'));
});

test("StudioTokens and studioDockTheme.css consume var(--vp-*) tokens", () => {
  const studioTokens = readFileSync(
    new URL("../src/client/ui/studio/StudioTokens.ts", import.meta.url),
    "utf8",
  );
  const dockCss = readFileSync(
    new URL("../src/client/ui/studio/dock/studioDockTheme.css", import.meta.url),
    "utf8",
  );

  assert.ok(studioTokens.includes("injectBaseTokens()"));
  assert.ok(studioTokens.includes('surfaceBase: "var(--vp-bg,'));
  assert.ok(studioTokens.includes('accent: "var(--vp-accent,'));
  assert.ok(studioTokens.includes('sizeMd: "var(--vp-text-md,'));

  assert.ok(dockCss.includes("var(--vp-panel,"));
  assert.ok(dockCss.includes("var(--vp-border-subtle,"));
  assert.ok(dockCss.includes("var(--vp-border-focus,"));
});

test("platform/dom.ts re-exports canonical primitives without duplication", () => {
  const domSrc = readFileSync(
    new URL("../src/client/ui/platform/dom.ts", import.meta.url),
    "utf8",
  );
  assert.ok(domSrc.includes('from "@viper/ui-engine/core"'));
  assert.equal(/document\.createElement/.test(domSrc), false);
});

test("no hex alpha suffixes are concatenated directly onto StudioTokens.colors", () => {
  const files = [
    "../src/client/ui/screens/ScreenPresetEditor.ts",
    "../src/client/ui/screens/ScreenBasicPanel.ts",
  ];
  for (const file of files) {
    const src = readFileSync(new URL(file, import.meta.url), "utf8");
    assert.equal(
      /StudioTokens\.colors\.[a-zA-Z0-9_]+\}[0-9a-fA-F]{2}/.test(src),
      false,
      `Found hex suffix concatenation in ${file}`,
    );
  }
});

test("Solar offline icon subset supports bold, bold-duotone and linear styles", () => {
  const subsetSrc = readFileSync(
    new URL("../packages/ui-engine/src/icons/solarSubset.ts", import.meta.url),
    "utf8",
  );
  const iconsSrc = readFileSync(
    new URL("../packages/ui-engine/src/icons/index.ts", import.meta.url),
    "utf8",
  );
  const indexSrc = readFileSync(
    new URL("../packages/ui-engine/src/core.ts", import.meta.url),
    "utf8",
  );

  assert.ok(subsetSrc.includes('"prefix":"solar"'));
  assert.ok(subsetSrc.includes('"box-bold"'));
  assert.ok(subsetSrc.includes('"box-bold-duotone"'));
  assert.ok(subsetSrc.includes('"box-linear"'));
  assert.ok(iconsSrc.includes("addCollection("));
  assert.ok(iconsSrc.includes("export function createVpIcon"));
  assert.ok(iconsSrc.includes("export function setVpIconStyle"));
  assert.ok(iconsSrc.includes("export function getVpIconStyle"));
  assert.ok(indexSrc.includes('export * from "./icons/index";'));
});

test("reusable item-accent card primitive lives in @viper/ui-components and powers ConstructionMenu", () => {
  const accentSrc = readFileSync(
    new URL("../packages/ui-components/src/system/itemAccent.ts", import.meta.url),
    "utf8",
  );
  const cssSrc = readFileSync(
    new URL("../packages/ui-theme-vanilla/src/styles/systemCss.ts", import.meta.url),
    "utf8",
  );
  const menuSrc = readFileSync(
    new URL("../src/client/ui/ConstructionMenu.ts", import.meta.url),
    "utf8",
  );

  assert.ok(accentSrc.includes("export function resolveVpAccentColor"));
  assert.ok(accentSrc.includes("export function applyVpItemAccent"));
  assert.ok(accentSrc.includes("export function createVpItemCard"));
  assert.ok(cssSrc.includes(".vp-accent-tinted"));
  assert.ok(cssSrc.includes(".vp-item-card"));
  assert.ok(cssSrc.includes("color-mix(in srgb, var(--vp-item-accent)"));
  assert.ok(menuSrc.includes("createVpItemCard("));
  assert.ok(menuSrc.includes("applyVpItemAccent("));
});

test("legacy HUD system is retired and GameHUD delegates unconditionally to GameHUDBridge", () => {
  const hudSrc = readFileSync(
    new URL("../src/client/ui/GameHUD.ts", import.meta.url),
    "utf8",
  );
  const playerCfgSrc = readFileSync(
    new URL("../src/client/ui/PlayerConfigPanel.ts", import.meta.url),
    "utf8",
  );
  const paintSysSrc = readFileSync(
    new URL("../src/client/paint/PaintSystem.ts", import.meta.url),
    "utf8",
  );

  assert.equal(/HUDConfigPanel/.test(playerCfgSrc), false);
  assert.equal(/Editar HUD e Inventario \(Legacy\)/.test(playerCfgSrc), false);
  assert.equal(/drawPaintWidget/.test(paintSysSrc), false);
  assert.ok(hudSrc.includes("isEngineMode(): boolean {\n    return true;\n  }"));
  assert.equal(/applyNeonStyle|applySportsStyle|fz-counter-/.test(hudSrc), false);
});

test("live HUD widgets never leak previewState or child SVG visibility:visible", () => {
  const defSrc = readFileSync(
    new URL("../packages/ui-engine/src/primitives/defineVisualComponent.ts", import.meta.url),
    "utf8",
  );
  const stuntSrc = readFileSync(
    new URL("../packages/ui-hud/src/components/StuntBannerWidget.ts", import.meta.url),
    "utf8",
  );
  const gaugesSrc = readFileSync(
    new URL("../packages/ui-hud/src/components/VehicleGauges.ts", import.meta.url),
    "utf8",
  );
  const timerSrc = readFileSync(
    new URL("../packages/ui-hud/src/components/TimerWidget.ts", import.meta.url),
    "utf8",
  );
  const promptSrc = readFileSync(
    new URL("../packages/ui-hud/src/components/PromptWidget.ts", import.meta.url),
    "utf8",
  );

  assert.ok(defSrc.includes("initialState?: TState;"));
  assert.ok(defSrc.includes("if (hasState) invokeRender();"));
  assert.ok(stuntSrc.includes("initialState: { visible: false, score: 0 }"));
  assert.ok(timerSrc.includes("initialState: { seconds: 0, active: false }"));
  assert.ok(promptSrc.includes("initialState: { visible: false }"));
  assert.equal(/setAttribute\("visibility",\s*props\.showText\s*\?\s*"visible"/.test(gaugesSrc), false);
  assert.equal(gaugesSrc.includes('removeAttribute("visibility")'), true);
});

test("vp-btn--success clears text-shadow and HUDConfigEditor exposes resize handles", () => {
  const cssSrc = readFileSync(
    new URL("../packages/ui-theme-vanilla/src/styles/systemCss.ts", import.meta.url),
    "utf8",
  );
  const compSrc = readFileSync(
    new URL("../packages/ui-components/src/system/components.ts", import.meta.url),
    "utf8",
  );
  const editorSrc = readFileSync(
    new URL("../packages/ui-components/src/editor/HUDConfigEditor.ts", import.meta.url),
    "utf8",
  );
  const pcmSrc = readFileSync(
    new URL("../src/client/managers/PlayerConfigManager.ts", import.meta.url),
    "utf8",
  );

  assert.ok(compSrc.includes('| "success"'));
  assert.ok(cssSrc.includes(".vp-btn--success"));
  assert.ok(/\.vp-btn--success\s*\{[^}]*text-shadow:\s*none/s.test(cssSrc));
  assert.ok(editorSrc.includes("renderResizeHandles("));
  assert.ok(editorSrc.includes('variant: "success"'));
  assert.ok(pcmSrc.includes('bottom: "106px"'));
  assert.ok(pcmSrc.includes('bottom: "132px"'));
  assert.ok(pcmSrc.includes('bottom: "154px"'));
  assert.equal(pcmSrc.includes("inventoryContainerHeight: 94"), false);
  assert.ok(pcmSrc.includes("isLegacyInventoryAnchor("));
  assert.ok(pcmSrc.includes("isLegacyCoordPos("));
});

test("ensureStaminaHUDDefaults aligns bars left with inventory above the hotbar", () => {
  const pcmSrc = readFileSync(
    new URL("../src/client/managers/PlayerConfigManager.ts", import.meta.url),
    "utf8",
  );

  // Guard: legacy cramped inside-hotbar anchors must no longer be assigned on new profiles
  assert.equal(/63\.000%|73\.620%|84\.259%/.test(pcmSrc.replace(/migrateBar\([^)]*\)/g, "")), false);
  assert.equal(/hudAnchors\.stamina\s*=\s*\{\s*parentId:\s*"inventory",\s*pos:\s*\{\s*left:\s*"5\.912%"/s.test(pcmSrc), false);

  // Guard: bars are anchored flush left (0px) above the hotbar with crisp non-overlapping gaps
  assert.ok(pcmSrc.includes('health: { parentId: "inventory", pos: { left: "0px", top: "-28px" } }'));
  assert.ok(pcmSrc.includes('jump: { parentId: "inventory", pos: { left: "0px", top: "-50px" } }'));
  assert.ok(pcmSrc.includes('stamina: { parentId: "inventory", pos: { left: "0px", top: "-72px" } }'));

  // Guard: fallback positions when inventory is hidden match left edge of 556px hotbar
  assert.ok(pcmSrc.includes('inventory: { left: "50%", bottom: "16px", transform: "translateX(-50%)" }'));
  assert.ok(pcmSrc.includes('health: { left: "calc(50% - 278px)", bottom: "106px" }'));
  assert.ok(pcmSrc.includes('jump: { left: "calc(50% - 278px)", bottom: "132px" }'));
  assert.ok(pcmSrc.includes('stamina: { left: "calc(50% - 278px)", bottom: "154px" }'));
});

test("Actor Studio, actor dialogues and editor overlays are registered in vanillaSystemTheme", () => {
  const systemSrc = readFileSync(
    new URL("../packages/ui-theme-vanilla/src/system.ts", import.meta.url),
    "utf8",
  );
  const studioCss = readFileSync(
    new URL("../packages/ui-theme-vanilla/src/styles/actorStudioCss.ts", import.meta.url),
    "utf8",
  );
  const talkView = readFileSync(
    new URL("../src/client/ui/actors/ActorTalkView.ts", import.meta.url),
    "utf8",
  );
  const nameplates = readFileSync(
    new URL("../src/client/ui/actors/ActorNameplates.ts", import.meta.url),
    "utf8",
  );

  for (const mod of ["actorPanelCss", "actorStudioCss", "actorTalkCss", "editorOverlayCss", "objectInspectorCss", "combatPanelsCss"]) {
    assert.ok(systemSrc.includes(`./styles/${mod}`), `Missing style module import: ${mod}`);
  }
  assert.ok(studioCss.includes(".st-bar .st-focus"));
  assert.equal(studioCss.includes("#0008"), false);
  assert.equal(/ensureViperTheme|--viper-|viper-actor-talk-style/.test(talkView), false);
  assert.ok(talkView.includes("injectVpSystemStyles()"));
  assert.equal(/style\.cssText/.test(nameplates), false);
  assert.ok(nameplates.includes("va-nameplate"));
});
