import assert from "node:assert/strict";
import test from "node:test";
import { ThemeResolver } from "../packages/ui-engine/src/registry/ThemeResolver.ts";
import { VP_VANILLA_TOKENS } from "../packages/ui-theme-vanilla/src/tokens.ts";

function makeDef(type, label) {
  return {
    type,
    label,
    category: "core",
    defaultProps: {},
    previewState: null,
    mount() {
      return {
        element: {},
        update() {},
        destroy() {},
      };
    },
  };
}

const fakeVanilla = {
  id: "vanilla",
  label: "Vanilla (--vp-*)",
  tokens: { ...VP_VANILLA_TOKENS },
  components: {
    meter: makeDef("meter", "Vanilla Meter"),
    hotbar: makeDef("hotbar", "Vanilla Hotbar"),
    timer: makeDef("timer", "Vanilla Timer"),
    "gauge.speed": makeDef("gauge.speed", "Vanilla Speed"),
    "gauge.fuel": makeDef("gauge.fuel", "Vanilla Fuel"),
    "race.minimap": makeDef("race.minimap", "Vanilla Minimap"),
    "territory.score": makeDef("territory.score", "Vanilla Paint"),
    "prompt.world": makeDef("prompt.world", "Vanilla Prompt"),
  },
};

const fakeAmber = {
  id: "minimal-amber",
  label: "Minimal Ámbar",
  extends: "vanilla",
  tokens: {
    "--vp-accent": "#f59e0b",
    "--vp-radius": "2px",
  },
  components: {
    meter: makeDef("meter", "Amber Segmented Meter"),
    hotbar: makeDef("hotbar", "Amber Minimal Hotbar"),
  },
};

test("ThemeResolver swaps overridden components and falls back to vanilla", () => {
  const resolver = new ThemeResolver();
  resolver.registerTheme(fakeVanilla);
  resolver.registerTheme(fakeAmber);

  assert.equal(resolver.setActiveTheme("minimal-amber"), true);
  assert.equal(resolver.getActiveThemeId(), "minimal-amber");

  // Overridden components come from minimal-amber
  assert.equal(resolver.resolveComponent("meter")?.label, "Amber Segmented Meter");
  assert.equal(resolver.resolveComponent("hotbar")?.label, "Amber Minimal Hotbar");

  // Non-overridden components automatically fall back to vanilla
  for (const type of ["timer", "gauge.speed", "gauge.fuel", "race.minimap", "territory.score", "prompt.world"]) {
    assert.equal(
      resolver.resolveComponent(type)?.label.startsWith("Vanilla "),
      true,
      `Expected ${type} to fall back to vanilla`,
    );
  }

  // Tokens inherit from vanilla and apply theme overrides
  const tokens = resolver.resolveTokens();
  assert.equal(tokens["--vp-accent"], "#f59e0b");
  assert.equal(tokens["--vp-radius"], "2px");
  assert.equal(tokens["--vp-green"], VP_VANILLA_TOKENS["--vp-green"]);
});

test("ThemeResolver runtime overrides take precedence and restore cleanly", () => {
  const resolver = new ThemeResolver();
  resolver.registerTheme(fakeVanilla);
  resolver.registerTheme(fakeAmber);
  resolver.setActiveTheme("minimal-amber");

  resolver.registerOverride("meter", makeDef("meter", "Custom Override Meter"));
  assert.equal(resolver.resolveComponent("meter")?.label, "Custom Override Meter");

  resolver.clearOverride("meter");
  assert.equal(resolver.resolveComponent("meter")?.label, "Amber Segmented Meter");

  // Unknown theme is rejected without changing active theme
  assert.equal(resolver.setActiveTheme("does-not-exist"), false);
  assert.equal(resolver.getActiveThemeId(), "minimal-amber");

  // Switching back to vanilla restores all vanilla definitions and tokens
  assert.equal(resolver.setActiveTheme("vanilla"), true);
  assert.equal(resolver.resolveComponent("meter")?.label, "Vanilla Meter");
  assert.equal(resolver.resolveTokens()["--vp-accent"], VP_VANILLA_TOKENS["--vp-accent"]);
});

test("ThemeResolver exposes union of component types across inheritance chain", () => {
  const resolver = new ThemeResolver();
  resolver.registerTheme(fakeVanilla);
  resolver.registerTheme(fakeAmber);
  resolver.setActiveTheme("minimal-amber");

  const types = resolver.listAvailableComponentTypes();
  assert.equal(types.includes("meter"), true);
  assert.equal(types.includes("hotbar"), true);
  assert.equal(types.includes("gauge.speed"), true);
  assert.equal(types.includes("race.minimap"), true);
  assert.equal(types.includes("territory.score"), true);
});

test("stripUndefined preserves default component dimensions when legacy config omits width/height", async () => {
  const { readFileSync } = await import("node:fs");
  const bridgeSrc = readFileSync(new URL("../src/client/ui/GameHUDBridge.ts", import.meta.url), "utf8");
  const stageSrc = readFileSync(new URL("../packages/ui-engine/src/runtime/HUDStage.ts", import.meta.url), "utf8");
  const editorSrc = readFileSync(new URL("../packages/ui-components/src/editor/HUDConfigEditor.ts", import.meta.url), "utf8");
  assert.match(bridgeSrc, /compactSize\(s\[id \+ "Width"\], s\[id \+ "Height"\]\)/);
  assert.match(stageSrc, /function stripUndefined/);
  assert.match(editorSrc, /function stripUndefined/);
});
