import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import { ThemeManager } from "../packages/ui-engine/src/themes/ThemeManager.ts";
import { ThemeResolver } from "../packages/ui-engine/src/registry/ThemeResolver.ts";
import { VP_VANILLA_TOKENS } from "../packages/ui-theme-vanilla/src/tokens.ts";
import { VP_SYSTEM_CSS } from "../packages/ui-theme-vanilla/src/styles/systemCss.ts";
import { VP_MINIMAL_TOKENS } from "../packages/ui-theme-minimal/src/tokens.ts";
import { MINIMAL_SYSTEM_CSS } from "../packages/ui-theme-minimal/src/styles/minimalSystemCss.ts";
import { MINIMAL_HUD_CSS } from "../packages/ui-theme-minimal/src/styles/minimalHudCss.ts";

const vanilla = {
  schemaVersion: 1, id: "vanilla", name: "Vanilla", version: "1.0.0",
  tokens: VP_VANILLA_TOKENS, styles: VP_SYSTEM_CSS,
};
const alternate = {
  ...vanilla, id: "test", extends: "vanilla", name: "Test",
  tokens: { "--vp-accent": "orange", "--vp-test": "1px" },
  styles: ".vp-btn { border-radius: 1px; }",
};

test("trusted service themes inherit, override and revert in the same style element", (t) => {
  const elements = [];
  const previous = Object.getOwnPropertyDescriptor(globalThis, "document");
  t.after(() => {
    if (previous) Object.defineProperty(globalThis, "document", previous);
    else delete globalThis.document;
  });
  globalThis.document = {
    head: { appendChild: el => elements.push(el) },
    documentElement: { dataset: {} },
    createElement: () => ({}),
    getElementById: id => elements.find(el => el.id === id),
  };
  const manager = new ThemeManager();
  manager.register(vanilla);
  manager.register(alternate);
  manager.activate("vanilla");
  const original = elements[0].textContent;
  manager.activate("test");
  assert.equal(document.documentElement.dataset.vpSystemTheme, "test");
  assert.equal(manager.current.tokens["--vp-font"], vanilla.tokens["--vp-font"]);
  assert.match(elements[0].textContent, /--vp-accent: orange;/);
  assert.ok(elements[0].textContent.endsWith(alternate.styles));
  manager.ensureMounted();
  manager.activate("vanilla");
  assert.equal(elements.length, 1);
  assert.equal(elements[0].textContent, original);
  assert.equal(manager.current.tokens["--vp-test"], undefined);
});

test("invalid entries and unknown selections leave the last good theme active", () => {
  const manager = new ThemeManager();
  manager.register(vanilla);
  manager.activate("vanilla");
  const prior = manager.current;
  for (const patch of [
    { schemaVersion: 2 }, { id: "vanilla" }, { id: "../bad" }, { extends: "test" },
    { extends: "missing" }, { extends: undefined, tokens: {} },
    { tokens: { "--wrong": "red" } }, { tokens: { "--vp-x": "red;}" } },
  ]) assert.throws(() => manager.register({ ...alternate, ...patch }));
  assert.throws(() => manager.activate("missing"));
  assert.equal(manager.current, prior);
});

test("creator HUD selection and the global registry remain independent", () => {
  const manager = new ThemeManager();
  manager.register(vanilla);
  manager.activate("vanilla");
  const hud = new ThemeResolver();
  hud.registerTheme({ id: "vanilla", components: {} });
  hud.registerTheme({ id: "test", extends: "vanilla", tokens: alternate.tokens, components: {} });
  assert.equal(hud.setActiveTheme("test"), true);
  assert.equal(hud.resolveTokens()["--vp-accent"], "orange");
  assert.equal(manager.current.tokens["--vp-accent"], vanilla.tokens["--vp-accent"]);
  assert.throws(() => manager.activate("test"));
});

test("minimal system theme extends vanilla, overrides flat tokens, and reverts cleanly", (t) => {
  const elements = [];
  const previous = Object.getOwnPropertyDescriptor(globalThis, "document");
  t.after(() => {
    if (previous) Object.defineProperty(globalThis, "document", previous);
    else delete globalThis.document;
  });
  globalThis.document = {
    head: { appendChild: el => elements.push(el) },
    documentElement: { dataset: {} },
    createElement: () => ({}),
    getElementById: id => elements.find(el => el.id === id),
  };
  const systemSrc = readFileSync(
    new URL("../packages/ui-theme-minimal/src/system.ts", import.meta.url),
    "utf8",
  );
  assert.match(systemSrc, /id:\s*"minimal"/);
  assert.match(systemSrc, /extends:\s*"vanilla"/);

  const minimalSystemTheme = {
    schemaVersion: 1,
    id: "minimal",
    name: "Minimal Flat",
    version: "1.0.0",
    extends: "vanilla",
    tokens: VP_MINIMAL_TOKENS,
    styles: MINIMAL_SYSTEM_CSS,
  };
  const manager = new ThemeManager();
  manager.register(vanilla);
  manager.register(minimalSystemTheme);
  manager.activate("vanilla");
  const original = elements[0].textContent;

  manager.activate("minimal");
  assert.equal(document.documentElement.dataset.vpSystemTheme, "minimal");
  assert.equal(manager.current.extends, "vanilla");
  assert.equal(manager.current.tokens["--vp-shadow-card"], "none");
  assert.equal(manager.current.tokens["--vp-gloss"], "transparent");
  assert.equal(manager.current.tokens["--vp-text-md"], vanilla.tokens["--vp-text-md"]);
  assert.equal(manager.current.tokens["--vp-space-3"], vanilla.tokens["--vp-space-3"]);
  assert.equal(manager.current.tokens["--vp-accent"], VP_MINIMAL_TOKENS["--vp-accent"]);
  assert.ok(elements[0].textContent.endsWith(MINIMAL_SYSTEM_CSS));

  manager.activate("vanilla");
  assert.equal(elements.length, 1);
  assert.equal(elements[0].textContent, original);
  assert.equal(document.documentElement.dataset.vpSystemTheme, "vanilla");
});

test("minimal HUD pack extends vanilla without mutating global system theme", () => {
  const indexSrc = readFileSync(
    new URL("../packages/ui-theme-minimal/src/index.ts", import.meta.url),
    "utf8",
  );
  assert.match(indexSrc, /id:\s*"minimal"/);
  assert.match(indexSrc, /extends:\s*"vanilla"/);

  const minimalSystemTheme = {
    schemaVersion: 1,
    id: "minimal",
    name: "Minimal Flat",
    version: "1.0.0",
    extends: "vanilla",
    tokens: VP_MINIMAL_TOKENS,
    styles: MINIMAL_SYSTEM_CSS,
  };
  const minimalTheme = {
    id: "minimal",
    label: "Minimal Flat (--vp-*)",
    extends: "vanilla",
    styles: MINIMAL_HUD_CSS,
    components: {},
  };

  const manager = new ThemeManager();
  manager.register(vanilla);
  manager.register(minimalSystemTheme);
  manager.activate("vanilla");

  const hud = new ThemeResolver();
  hud.registerTheme({ id: "vanilla", styles: ":where([data-ui-theme=\"vanilla\"]) .vp-meter {}", components: {} });
  hud.registerTheme(minimalTheme);
  assert.equal(hud.setActiveTheme("minimal"), true);
  assert.deepEqual(
    hud.resolveStyles().map(entry => entry.id),
    ["vanilla", "minimal"],
  );
  assert.equal(manager.current.id, "vanilla");
  assert.equal(minimalTheme.extends, "vanilla");
  assert.equal(minimalTheme.styles.includes(":where([data-ui-theme=\"minimal\"]"), true);
});
