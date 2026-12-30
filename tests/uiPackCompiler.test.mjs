import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import {
  evaluateBindCondition,
  formatBoundStyleValue,
} from "../packages/ui-engine/src/pack/bindExpr.ts";
import {
  isSafeUrl,
  sanitizeAndScopeCss,
  sanitizeTemplateHtml,
} from "../packages/ui-engine/src/pack/sanitize.ts";
import { validateUiPack } from "../packages/ui-engine/src/pack/validateUiPack.ts";

test("declarative UiPack prototype passes validation cleanly", () => {
  const pack = {
    schemaVersion: 1,
    id: "custom-sample",
    name: "Sample UiPack",
    extends: "vanilla",
    tokens: {
      "--vp-accent": "#f59e0b",
      "--vp-radius": "3px",
    },
    styles: ".sample-track { width: var(--vp-meter-w, 240px); height: var(--vp-meter-h, 10px); }",
    templates: {
      meter: {
        html: '<div class="sample-track" data-bind-style="--vp-meter-w:width:px;--vp-meter-h:height:px"></div>',
      },
    },
  };
  const result = validateUiPack(pack);

  assert.equal(result.ok, true, `Unexpected errors: ${result.errors.join("; ")}`);
  assert.equal(result.errors.length, 0);
  assert.equal(result.warnings.length, 0);
});

test("validateUiPack rejects invalid ids, non---vp- tokens and bad schemaVersion", () => {
  const bad = validateUiPack({
    schemaVersion: 99,
    id: "BAD ID!",
    name: "",
    tokens: {
      "--primary": "#fff",
      "--vp-bad": "javascript:alert(1)",
    },
    templates: {
      meter: { html: "<div onclick='evil()'><script>alert(1)</script></div>" },
    },
  });

  assert.equal(bad.ok, false);
  assert.ok(bad.errors.some((e) => e.includes("schemaVersion")));
  assert.ok(bad.errors.some((e) => e.includes("Invalid pack id")));
  assert.ok(bad.errors.some((e) => e.includes("--primary")));
  assert.ok(bad.errors.some((e) => e.includes("--vp-bad")));
  assert.ok(bad.warnings.some((w) => w.includes("<script>")));
  assert.ok(bad.warnings.some((w) => w.includes("inline event handlers")));
});

test("sanitizeTemplateHtml strips script, iframe, inline handlers and unsafe URLs", () => {
  const dirty =
    '<div onclick="hack()">ok<script>alert(1)</script><iframe src="https://evil"></iframe>' +
    '<img src="javascript:alert(2)" alt="x"><img src="/assets/ok.png" alt="y"></div>';
  const clean = sanitizeTemplateHtml(dirty);

  assert.equal(/<script/i.test(clean), false);
  assert.equal(/<iframe/i.test(clean), false);
  assert.equal(/onclick/i.test(clean), false);
  assert.equal(/javascript:/i.test(clean), false);
  assert.equal(clean.includes("/assets/ok.png"), true);
});

test("isSafeUrl allows relative/https/image-data URLs and blocks executable schemes", () => {
  assert.equal(isSafeUrl("/assets/textures/fuego.png"), true);
  assert.equal(isSafeUrl("https://cdn.example.com/icon.png"), true);
  assert.equal(isSafeUrl("data:image/png;base64,AAAA"), true);
  assert.equal(isSafeUrl("javascript:alert(1)"), false);
  assert.equal(isSafeUrl("data:text/html,<script>x</script>"), false);
});

test("sanitizeAndScopeCss scopes selectors, keeps @keyframes and strips @import/expressions", () => {
  const css = `
    @import url("https://evil.example/a.css");
    @keyframes pop { 0% { transform: scale(1); } 100% { transform: scale(1.2); } }
    .box, .card { color: var(--vp-accent); width: expression(alert(1)); }
    @media (max-width: 600px) { .box { padding: 4px; } }
  `;
  const scoped = sanitizeAndScopeCss(css, "solar-amber");

  assert.equal(/@import/i.test(scoped), false);
  assert.equal(/expression\s*\(/i.test(scoped), false);
  assert.equal(scoped.includes("@keyframes pop"), true);
  assert.equal(scoped.includes('[data-ui-theme="solar-amber"] .box'), true);
  assert.equal(scoped.includes('[data-ui-theme="solar-amber"] .card'), true);
});

test("evaluateBindCondition supports safe declarative comparisons without eval", () => {
  const scope = { ratio: 0.18, count: 5, showText: true, label: "Fuego" };

  assert.equal(evaluateBindCondition(scope, "ratio<0.25"), true);
  assert.equal(evaluateBindCondition(scope, "ratio>=0.5"), false);
  assert.equal(evaluateBindCondition(scope, "count==5"), true);
  assert.equal(evaluateBindCondition(scope, "count!=5"), false);
  assert.equal(evaluateBindCondition(scope, "showText"), true);
  assert.equal(evaluateBindCondition(scope, "!showText"), false);
  assert.equal(evaluateBindCondition(scope, "label==Fuego"), true);
});

test("ZIP pack with uipack.json + theme.css + templates/counter.html validates cleanly", async () => {
  const { default: JSZip } = await import("jszip");
  const zip = new JSZip();
  zip.file(
    "uipack.json",
    JSON.stringify({
      schemaVersion: 1,
      id: "zip-pack-test",
      name: "ZIP Pack Test",
      tokens: { "--vp-accent": "#22d3ee" },
    }),
  );
  zip.file("theme.css", ".zip-c { color: var(--vp-accent); }");
  zip.file("templates/counter.html", '<div class="zip-c" data-bind-text="count"></div>');

  const buffer = await zip.generateAsync({ type: "uint8array" });
  const loaded = await JSZip.loadAsync(buffer);
  const manifest = JSON.parse(await loaded.file("uipack.json").async("string"));
  manifest.styles = await loaded.file("theme.css").async("string");
  manifest.templates = {
    counter: { html: await loaded.file("templates/counter.html").async("string") },
  };

  const res = validateUiPack(manifest);
  assert.equal(res.ok, true, `Unexpected errors: ${res.errors.join("; ")}`);
  assert.equal(res.errors.length, 0);
});

test("formatBoundStyleValue appends safe CSS units without doubling existing units", () => {
  assert.equal(formatBoundStyleValue(240, "px"), "240px");
  assert.equal(formatBoundStyleValue("12", "px"), "12px");
  assert.equal(formatBoundStyleValue("240px", "px"), "240px");
  assert.equal(formatBoundStyleValue(74, "%"), "74%");
  assert.equal(formatBoundStyleValue(74), "74");
  assert.equal(formatBoundStyleValue(Number.NaN, "px"), "");
  assert.equal(formatBoundStyleValue(10, "px;color:red"), "10");
  assert.equal(formatBoundStyleValue(null, "px"), "");
});

test("no implicit example amber themes remain registered in runtime defaults", () => {
  const bridgeSrc = readFileSync(
    new URL("../src/client/ui/GameHUDBridge.ts", import.meta.url),
    "utf8",
  );
  const panelSrc = readFileSync(
    new URL("../src/client/ui/PlayerConfigPanel.ts", import.meta.url),
    "utf8",
  );

  assert.equal(/ui-theme-example|solar-amber|minimalAmberTheme/.test(bridgeSrc), false);
  assert.equal(/ui-theme-example|solar-amber|minimalAmberTheme/.test(panelSrc), false);
});

test("vanilla theme CSS stays active for themes extending vanilla", () => {
  const cssSrc = readFileSync(
    new URL("../packages/ui-theme-vanilla/src/styles/vanillaThemeCss.ts", import.meta.url),
    "utf8",
  );
  const stageSrc = readFileSync(
    new URL("../packages/ui-engine/src/runtime/HUDStage.ts", import.meta.url),
    "utf8",
  );
  const editorSrc = readFileSync(
    new URL("../packages/ui-components/src/editor/HUDConfigEditor.ts", import.meta.url),
    "utf8",
  );

  assert.ok(cssSrc.includes(':where([data-ui-theme="vanilla"], [data-ui-themes~="vanilla"])'));
  assert.equal(/\[data-ui-theme="vanilla"\]\s+\.vp-/.test(cssSrc), false);
  assert.ok(stageSrc.includes("dataset.uiThemes"));
  assert.ok(editorSrc.includes("dataset.uiThemes"));
});
