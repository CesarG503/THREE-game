import assert from "node:assert/strict";
import test from "node:test";
import {
  BUILTIN_UI_PACK_IDS,
  extractReferencedUiPackIds,
  validateServerUiPack,
} from "../server/shared/uiPackRules.ts";

test("validateServerUiPack rejects reserved built-in theme IDs", () => {
  for (const id of BUILTIN_UI_PACK_IDS) {
    const res = validateServerUiPack({
      schemaVersion: 1,
      id,
      name: "Spoof",
    });
    assert.equal(res.ok, false, `Expected built-in id "${id}" to be rejected`);
    assert.ok(res.errors.some((e) => e.includes("reserved")));
  }
});

test("validateServerUiPack accepts valid private creator pack", () => {
  const res = validateServerUiPack({
    schemaVersion: 1,
    id: "mi-pack-privado",
    name: "Mi Pack Privado",
    tokens: { "--vp-accent": "#22d3ee" },
    styles: ".x { color: var(--vp-accent); }",
    templates: { counter: { html: '<div class="x" data-bind-text="count"></div>' } },
  });
  assert.equal(res.ok, true, `Unexpected errors: ${res.errors.join("; ")}`);
});

test("extractReferencedUiPackIds finds custom packs and ignores built-in themes", () => {
  const mapData = {
    uiPackId: "pack-mapa",
    environmentConfig: { uiPackId: "vanilla" },
    playerConfig: {
      profiles: [
        { id: "admin", hudSettings: { themeId: "pack-rol-a" } },
        { id: "default", hudSettings: { themeId: "vanilla" } },
        { id: "vip", hudSettings: { themeId: "pack-mapa" } },
      ],
    },
  };

  const ids = extractReferencedUiPackIds(mapData).sort();
  assert.deepEqual(ids, ["pack-mapa", "pack-rol-a"]);
});
