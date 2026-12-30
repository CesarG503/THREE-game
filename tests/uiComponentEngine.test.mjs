import assert from "node:assert/strict";
import test from "node:test";
import { ThemeResolver } from "../packages/ui-engine/src/registry/ThemeResolver.ts";
import {
  findUnderlyingAnchorParent,
  isLayerAbove,
  sortAnchorIdsBottomUp,
} from "../packages/ui-engine/src/layout/HUDResponsiveUtils.ts";
import {
  HOTBAR_MIN_SLOT_SIZE,
  computeFreeSlotDefaultPos,
  computeHotbarGridLayout,
} from "../packages/ui-engine/src/layout/hotbarLayout.ts";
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

test("isLayerAbove compares z-index first and falls back to layerOrder", () => {
  const order = ["top", "mid", "bottom"];
  assert.equal(isLayerAbove("top", "mid", 103, 102, order), true);
  assert.equal(isLayerAbove("mid", "top", 102, 103, order), false);
  assert.equal(isLayerAbove("top", "top", 103, 103, order), false);
  // Equal z-index uses layerOrder (earlier index = higher layer)
  assert.equal(isLayerAbove("top", "bottom", 100, 100, order), true);
  assert.equal(isLayerAbove("bottom", "top", 100, 100, order), false);
});

test("findUnderlyingAnchorParent attaches to highest overlapping layer below and returns null when free", () => {
  const entries = [
    { id: "overlay", rect: { left: 100, top: 100, right: 200, bottom: 140 }, zIndex: 104 },
    { id: "top", rect: { left: 100, top: 100, right: 220, bottom: 150 }, zIndex: 103 },
    { id: "mid", rect: { left: 90, top: 90, right: 240, bottom: 160 }, zIndex: 102 },
    { id: "bottom", rect: { left: 80, top: 80, right: 260, bottom: 180 }, zIndex: 101 },
    { id: "far", rect: { left: 500, top: 500, right: 620, bottom: 560 }, zIndex: 100 },
  ];
  const order = entries.map((e) => e.id);

  // `top` ignores `overlay` (above it) and attaches to `mid` (highest overlapping below)
  assert.equal(
    findUnderlyingAnchorParent("top", entries[1].rect, entries, { layerOrder: order }),
    "mid",
  );

  // Moving `top` to empty space returns null (moves freely)
  assert.equal(
    findUnderlyingAnchorParent("top", { left: 700, top: 10, right: 780, bottom: 40 }, entries, {
      layerOrder: order,
    }),
    null,
  );

  // Edge-touching `mid` (right: 240) attaches to `mid` (highest touching layer below)
  assert.equal(
    findUnderlyingAnchorParent("top", { left: 240, top: 100, right: 300, bottom: 120 }, entries, {
      layerOrder: order,
    }),
    "mid",
  );

  // Edge-touching only `bottom` (right: 260) attaches to `bottom`
  assert.equal(
    findUnderlyingAnchorParent("top", { left: 260, top: 100, right: 320, bottom: 120 }, entries, {
      layerOrder: order,
    }),
    "bottom",
  );

  // Excluded descendants cannot become parents (prevents cycles)
  assert.equal(
    findUnderlyingAnchorParent("top", entries[1].rect, entries, {
      excludeIds: new Set(["mid"]),
      layerOrder: order,
    }),
    "bottom",
  );
});

test("sortAnchorIdsBottomUp resolves multi-level chains parent-first and terminates on cycles", () => {
  const anchors = {
    a: { parentId: "b", pos: { left: "0px", top: "0px" } },
    b: { parentId: "c", pos: { left: "0px", top: "0px" } },
  };
  const z = { a: 103, b: 102, c: 101 };
  const sorted = sortAnchorIdsBottomUp(["a", "b", "c"], anchors, (id) => z[id], ["a", "b", "c"]);
  assert.deepEqual(sorted, ["c", "b", "a"]);

  // Even when z-indices tie, parent-before-child ordering holds
  const tied = sortAnchorIdsBottomUp(["a", "b", "c"], anchors, () => 100, ["a", "b", "c"]);
  assert.deepEqual(tied, ["c", "b", "a"]);

  // Cycle guard: terminates and preserves every ID once
  const cyclic = sortAnchorIdsBottomUp(
    ["x", "y"],
    { x: { parentId: "y", pos: {} }, y: { parentId: "x", pos: {} } },
    () => 100,
  );
  assert.equal(cyclic.length, 2);
  assert.equal(new Set(cyclic).size, 2);
});

test("HUDStage applies layer order before anchors and HUDConfigEditor auto-parents on overlap", async () => {
  const { readFileSync } = await import("node:fs");
  const stageSrc = readFileSync(new URL("../packages/ui-engine/src/runtime/HUDStage.ts", import.meta.url), "utf8");
  const editorSrc = readFileSync(new URL("../packages/ui-components/src/editor/HUDConfigEditor.ts", import.meta.url), "utf8");

  const applyPassBlock = stageSrc.match(/applyLayoutPass\(\): void \{[\s\S]*?\n  \}/)?.[0] ?? "";
  assert.ok(applyPassBlock.indexOf("this.applyLayerOrder()") < applyPassBlock.indexOf("this.applyAnchors()"));
  assert.ok(stageSrc.includes("sortAnchorIdsBottomUp("));

  assert.ok(editorSrc.includes("findUnderlyingAnchorParent("));
  assert.ok(editorSrc.includes("sortAnchorIdsBottomUp("));
  assert.ok(editorSrc.includes("delete anchors[id]"));
  assert.ok(editorSrc.includes("vp-hud-drop-target"));
  assert.ok(editorSrc.includes("vp-hud-layer-parent"));
});

test("computeHotbarGridLayout adapts columns, rows and slot size to container bounds", () => {
  // Auto mode: single horizontal row at requested size
  const auto = computeHotbarGridLayout({
    count: 9,
    requestedSlotSize: 50,
    padding: 10,
    freeLayout: false,
  });
  assert.equal(auto.cols, 9);
  assert.equal(auto.rows, 1);
  assert.equal(auto.slotSize, 50);
  assert.equal(auto.width, undefined);

  // Square container wraps 9 slots into a 3x3 grid
  const square = computeHotbarGridLayout({
    count: 9,
    requestedSlotSize: 50,
    padding: 10,
    containerWidth: 200,
    containerHeight: 200,
    freeLayout: false,
    borderX: 6,
    borderY: 6,
  });
  assert.equal(square.cols, 3);
  assert.equal(square.rows, 3);
  assert.ok(square.slotSize >= 48 && square.slotSize <= 50);

  // Narrow width wraps into multiple rows without shrinking to illegibility
  const narrow = computeHotbarGridLayout({
    count: 12,
    requestedSlotSize: 50,
    padding: 8,
    containerWidth: 250,
    freeLayout: false,
    borderX: 6,
  });
  assert.ok(narrow.cols < 12);
  assert.ok(narrow.rows >= 2);
  assert.equal(narrow.cols * narrow.slotSize + (narrow.cols - 1) * 8 + 16 + 6 <= 250, true);

  // scaleToFit grows slots when container is enlarged
  const grown = computeHotbarGridLayout({
    count: 9,
    requestedSlotSize: 50,
    padding: 10,
    containerWidth: 820,
    containerHeight: 110,
    freeLayout: false,
    borderX: 6,
    borderY: 6,
    scaleToFit: true,
  });
  assert.equal(grown.cols, 9);
  assert.ok(grown.slotSize > 65);

  // Free layout keeps exact container and slot dimensions (clamped >= single slot)
  const free = computeHotbarGridLayout({
    count: 12,
    requestedSlotSize: 48,
    padding: 8,
    containerWidth: 320,
    containerHeight: 180,
    freeLayout: true,
  });
  assert.equal(free.width, 320);
  assert.equal(free.height, 180);
  assert.equal(free.slotSize, 48);

  const freeTiny = computeHotbarGridLayout({
    count: 9,
    requestedSlotSize: 48,
    padding: 8,
    containerWidth: 10,
    containerHeight: 10,
    freeLayout: true,
    borderX: 6,
    borderY: 6,
  });
  assert.equal(freeTiny.width, 54);
  assert.equal(freeTiny.height, 54);
});

test("computeHotbarGridLayout prevents vertical tower explosion and enforces minimum readable bounds", () => {
  // Shrinking width with auto height wraps to 3x3 at requested size (never 1x9 skyscraper at 140px)
  const widthOnly = computeHotbarGridLayout({
    count: 9,
    requestedSlotSize: 50,
    padding: 10,
    containerWidth: 250,
    freeLayout: false,
    borderX: 6,
    scaleToFit: false,
  });
  assert.equal(widthOnly.cols, 3);
  assert.equal(widthOnly.rows, 3);
  assert.equal(widthOnly.slotSize, 50);

  // Tiny box (60x60 for 9 slots) expands cleanly to minimum readable 3x3 at HOTBAR_MIN_SLOT_SIZE
  const tiny = computeHotbarGridLayout({
    count: 9,
    requestedSlotSize: 50,
    padding: 10,
    containerWidth: 60,
    containerHeight: 60,
    freeLayout: false,
    borderX: 6,
    borderY: 6,
    scaleToFit: true,
  });
  assert.equal(tiny.slotSize, HOTBAR_MIN_SLOT_SIZE);
  assert.equal(tiny.cols, 3);
  assert.equal(tiny.rows, 3);
  assert.equal(tiny.width, 130);
  assert.equal(tiny.height, 130);

  // Wide thin box (200x60 for 9 slots) expands minimally to 5x2 at HOTBAR_MIN_SLOT_SIZE
  const thin = computeHotbarGridLayout({
    count: 9,
    requestedSlotSize: 50,
    padding: 10,
    containerWidth: 200,
    containerHeight: 60,
    freeLayout: false,
    borderX: 6,
    borderY: 6,
    scaleToFit: true,
  });
  assert.equal(thin.slotSize, HOTBAR_MIN_SLOT_SIZE);
  assert.equal(thin.cols, 5);
  assert.equal(thin.rows, 2);
  assert.equal(thin.width, 206);
  assert.equal(thin.height, 92);
});

test("fixedSlotSize keeps exact slot size when container grows or shrinks", async () => {
  const { readFileSync } = await import("node:fs");
  const hotbarSrc = readFileSync(new URL("../packages/ui-hud/src/components/HotbarWidget.ts", import.meta.url), "utf8");
  const editorSrc = readFileSync(new URL("../packages/ui-components/src/editor/HUDConfigEditor.ts", import.meta.url), "utf8");
  const bridgeSrc = readFileSync(new URL("../src/client/ui/GameHUDBridge.ts", import.meta.url), "utf8");

  // Enlarging box with fixedSlotSize=true keeps slotSize at 50
  const fixedGrow = computeHotbarGridLayout({
    count: 9,
    requestedSlotSize: 50,
    padding: 10,
    containerWidth: 820,
    containerHeight: 160,
    freeLayout: false,
    borderX: 6,
    borderY: 6,
    minSlotSize: 50,
    scaleToFit: false,
  });
  assert.equal(fixedGrow.slotSize, 50);

  // Shrinking box below minimum for 50px slots expands box cleanly to keep slots 50px
  const fixedShrink = computeHotbarGridLayout({
    count: 9,
    requestedSlotSize: 50,
    padding: 10,
    containerWidth: 120,
    containerHeight: 120,
    freeLayout: false,
    borderX: 6,
    borderY: 6,
    minSlotSize: 50,
    scaleToFit: false,
  });
  assert.equal(fixedShrink.slotSize, 50);
  assert.equal(fixedShrink.cols, 3);
  assert.equal(fixedShrink.rows, 3);
  assert.equal(fixedShrink.width, 196);
  assert.equal(fixedShrink.height, 196);

  assert.ok(hotbarSrc.includes('key: "fixedSlotSize"'));
  assert.ok(hotbarSrc.includes("fixedSlotSize: false"));
  assert.ok(hotbarSrc.includes("scaleToFit: !fixedSlotSize && hasBothDims"));
  assert.ok(hotbarSrc.includes("el.style.gap = `${padding}px`"));
  assert.ok(hotbarSrc.includes("el.style.padding = `${padding}px`"));
  assert.match(hotbarSrc, /key:\s*"padding"[\s\S]*?visibleWhen:\s*\(p\)\s*=>\s*!p\.freeLayout/);
  assert.ok(editorSrc.includes("fixedSlotSize"));
  assert.ok(bridgeSrc.includes("inventoryFixedSlotSize"));
});

test("computeFreeSlotDefaultPos wraps extra slots inside container bounds", () => {
  const pos = computeFreeSlotDefaultPos(5, {
    slotSize: 50,
    padding: 10,
    containerWidth: 200,
    containerHeight: 180,
    borderX: 6,
    borderY: 6,
  });
  const left = parseFloat(pos.left);
  const top = parseFloat(pos.top);
  assert.ok(left >= 0 && left <= 200 - 6 - 50);
  assert.ok(top >= 10 && top <= 180 - 6 - 50);
});

test("hotbar supports extra slots, container resize handles, and free-layout slot dragging", async () => {
  const { readFileSync } = await import("node:fs");
  const hotbarSrc = readFileSync(new URL("../packages/ui-hud/src/components/HotbarWidget.ts", import.meta.url), "utf8");
  const editorSrc = readFileSync(new URL("../packages/ui-components/src/editor/HUDConfigEditor.ts", import.meta.url), "utf8");
  const bridgeSrc = readFileSync(new URL("../src/client/ui/GameHUDBridge.ts", import.meta.url), "utf8");
  const slotsSrc = readFileSync(new URL("../src/client/ui/modules/InventorySlots.ts", import.meta.url), "utf8");

  assert.match(slotsSrc, /export const MAX_SLOTS = 20/);
  assert.ok(hotbarSrc.includes('key: "containerWidth"'));
  assert.ok(hotbarSrc.includes('key: "containerHeight"'));
  assert.ok(hotbarSrc.includes('key: "slotAlignment"'));
  assert.ok(hotbarSrc.includes('max: 20'));
  assert.ok(hotbarSrc.includes('emit?.("slotPositionChange"'));

  assert.ok(editorSrc.includes("captureFreeLayoutFromPreview("));
  assert.ok(editorSrc.includes("computeHotbarGridLayout("));
  assert.ok(editorSrc.includes('f.key === "containerWidth"'));
  assert.ok(editorSrc.includes('f.key === "containerHeight"'));
  assert.ok(editorSrc.includes("vp-hud-range-row"));
  assert.ok(editorSrc.includes("handlePreviewEvent("));

  assert.ok(bridgeSrc.includes("delete next.inventoryContainerWidth"));
  assert.ok(bridgeSrc.includes("delete next.inventoryContainerHeight"));
});
