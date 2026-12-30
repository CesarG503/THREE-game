import JSZip from "jszip";
import {
  validateUiPack,
  type UiPackDocument,
  type UiPackValidationResult,
} from "@viper/ui-engine/core";
import { getStoredAuth } from "../platform/auth";
import {
  deleteUiPackApi,
  listMyUiPacksApi,
  saveUiPackApi,
} from "../platform/api";

export const UI_PACK_STORAGE_PREFIX = "viper_custom_uipacks_v1";
export const MAX_JSON_FILE_BYTES = 512 * 1024;
export const MAX_ZIP_FILE_BYTES = 5 * 1024 * 1024;

function getScopedStorageKey(): string | null {
  const userId = getStoredAuth()?.user?.id;
  if (!userId) return null;
  return `${UI_PACK_STORAGE_PREFIX}:${userId}`;
}

export interface ParsedUiPackResult {
  ok: boolean;
  pack?: UiPackDocument;
  validation: UiPackValidationResult;
}

export const STARTER_UI_PACK: UiPackDocument = {
  schemaVersion: 1,
  id: "mi-tema-custom",
  name: "Mi Tema Personalizado",
  description: "Plantilla base para personalizar tokens --vp-* y widgets declarativos.",
  version: "1.0.0",
  extends: "vanilla",
  tokens: {
    "--vp-accent": "#22d3ee",
    "--vp-accent-muted": "rgba(34, 211, 238, 0.16)",
    "--vp-accent-border": "rgba(34, 211, 238, 0.45)",
    "--vp-panel": "#0f172a",
    "--vp-text": "#f8fafc",
    "--vp-radius": "6px",
  },
  styles:
    ".custom-counter { display: flex; align-items: center; gap: 8px; padding: 6px 14px; background: var(--vp-panel); border: 1px solid var(--vp-accent-border); border-radius: var(--vp-radius); color: var(--vp-accent); font-family: var(--vp-font-display); font-weight: 700; } .custom-counter img { width: 1.2em; height: 1.2em; object-fit: contain; }",
  templates: {
    counter: {
      label: "Contador Custom",
      html: '<div class="custom-counter"><img data-bind-src="iconUrl" alt="" /><span data-bind-visible="showLabel" data-bind-text="label"></span><strong data-bind-text="count"></strong></div>',
      defaultProps: { showLabel: false },
    },
  },
};

export function parseUiPackJson(rawText: string): ParsedUiPackResult {
  if (rawText.length > MAX_JSON_FILE_BYTES) {
    return {
      ok: false,
      validation: {
        ok: false,
        errors: [`El archivo JSON supera el límite máximo (${Math.round(MAX_JSON_FILE_BYTES / 1024)} KB).`],
        warnings: [],
      },
    };
  }

  let parsed: unknown;
  try {
    parsed = JSON.parse(rawText);
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err);
    return {
      ok: false,
      validation: {
        ok: false,
        errors: [`JSON inválido: ${message}`],
        warnings: [],
      },
    };
  }

  const validation = validateUiPack(parsed);
  return {
    ok: validation.ok,
    pack: validation.ok ? (parsed as UiPackDocument) : undefined,
    validation,
  };
}

/**
 * Parses a `.zip` UI pack containing:
 * - `uipack.json` or `manifest.json` (required)
 * - `theme.css` or `styles.css` (optional, appended to `pack.styles`)
 * - `templates/<type>.html` (optional, registered under `pack.templates[type]`)
 */
export async function parseUiPackZip(
  data: ArrayBuffer | Uint8Array,
): Promise<ParsedUiPackResult> {
  const byteLength = data instanceof Uint8Array ? data.byteLength : data.byteLength;
  if (byteLength > MAX_ZIP_FILE_BYTES) {
    return {
      ok: false,
      validation: {
        ok: false,
        errors: [`El archivo ZIP supera el límite máximo (${Math.round(MAX_ZIP_FILE_BYTES / (1024 * 1024))} MB).`],
        warnings: [],
      },
    };
  }

  let zip: JSZip;
  try {
    zip = await JSZip.loadAsync(data);
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err);
    return {
      ok: false,
      validation: {
        ok: false,
        errors: [`No se pudo leer el archivo ZIP: ${message}`],
        warnings: [],
      },
    };
  }

  const manifestEntry =
    zip.file(/(^|\/)(uipack|manifest)\.json$/i)[0] ?? null;
  if (!manifestEntry) {
    return {
      ok: false,
      validation: {
        ok: false,
        errors: ["El ZIP debe contener un archivo `uipack.json` o `manifest.json`."],
        warnings: [],
      },
    };
  }

  const manifestText = await manifestEntry.async("string");
  let parsed: Record<string, unknown>;
  try {
    const raw = JSON.parse(manifestText);
    if (!raw || typeof raw !== "object" || Array.isArray(raw)) {
      throw new Error("El manifiesto debe ser un objeto JSON.");
    }
    parsed = raw as Record<string, unknown>;
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err);
    return {
      ok: false,
      validation: {
        ok: false,
        errors: [`Manifiesto JSON inválido: ${message}`],
        warnings: [],
      },
    };
  }

  const warnings: string[] = [];

  // Optional external CSS file inside zip
  const cssEntry = zip.file(/(^|\/)(theme|styles)\.css$/i)[0] ?? null;
  if (cssEntry) {
    const cssText = await cssEntry.async("string");
    parsed.styles = [typeof parsed.styles === "string" ? parsed.styles : "", cssText]
      .filter(Boolean)
      .join("\n\n");
  }

  // Optional templates/*.html files inside zip
  const templateFiles = zip.file(/(^|\/)templates\/([^/]+)\.html$/i);
  if (templateFiles.length > 0) {
    const templates = (
      parsed.templates && typeof parsed.templates === "object" && !Array.isArray(parsed.templates)
        ? { ...(parsed.templates as Record<string, any>) }
        : {}
    ) as Record<string, any>;

    for (const file of templateFiles) {
      const match = file.name.match(/templates\/([^/]+)\.html$/i);
      const typeName = match?.[1];
      if (!typeName) continue;
      const html = await file.async("string");
      templates[typeName] = { ...(templates[typeName] ?? {}), html };
    }
    parsed.templates = templates;
  }

  const validation = validateUiPack(parsed);
  return {
    ok: validation.ok,
    pack: validation.ok ? (parsed as unknown as UiPackDocument) : undefined,
    validation: {
      ok: validation.ok,
      errors: validation.errors,
      warnings: [...warnings, ...validation.warnings],
    },
  };
}

export async function parseUiPackFile(file: File): Promise<ParsedUiPackResult> {
  const name = file.name.toLowerCase();
  if (name.endsWith(".zip")) {
    const buffer = await file.arrayBuffer();
    return parseUiPackZip(buffer);
  }
  if (name.endsWith(".json")) {
    const text = await file.text();
    return parseUiPackJson(text);
  }
  return {
    ok: false,
    validation: {
      ok: false,
      errors: ["Formato no soportado. Sube un archivo `.json`, `.uipack.json` o `.zip`."],
      warnings: [],
    },
  };
}

export function loadStoredUiPacks(): UiPackDocument[] {
  if (typeof window === "undefined" || !window.localStorage) return [];
  const key = getScopedStorageKey();
  if (!key) return [];
  try {
    const raw = window.localStorage.getItem(key);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return parsed.filter((item): item is UiPackDocument => validateUiPack(item).ok);
  } catch {
    return [];
  }
}

export function saveStoredUiPack(pack: UiPackDocument): void {
  if (typeof window === "undefined" || !window.localStorage) return;
  const key = getScopedStorageKey();
  if (!key) return;
  const list = loadStoredUiPacks().filter((p) => p.id !== pack.id);
  list.push(pack);
  window.localStorage.setItem(key, JSON.stringify(list));
}

export function removeStoredUiPack(id: string): void {
  if (typeof window === "undefined" || !window.localStorage) return;
  const key = getScopedStorageKey();
  if (!key) return;
  const list = loadStoredUiPacks().filter((p) => p.id !== id);
  window.localStorage.setItem(key, JSON.stringify(list));
}

function replaceStoredUiPacks(packs: UiPackDocument[]): void {
  if (typeof window === "undefined" || !window.localStorage) return;
  const key = getScopedStorageKey();
  if (!key) return;
  window.localStorage.setItem(key, JSON.stringify(packs));
}

/**
 * Pulls ONLY the authenticated user's private UI packs from the server
 * and refreshes the per-user local cache.
 */
export async function syncMyUiPacksFromServer(): Promise<UiPackDocument[]> {
  if (!getStoredAuth()?.session?.token) return [];
  const response = await listMyUiPacksApi();
  const validPacks = response.uiPacks
    .map((entry) => entry.pack)
    .filter((doc): doc is UiPackDocument => validateUiPack(doc).ok);
  replaceStoredUiPacks(validPacks);
  return validPacks;
}

/**
 * Saves a UI pack strictly under the authenticated user's server account.
 * Rejects unauthenticated uploads to guarantee ownership.
 */
export async function saveUiPackWithOwnership(pack: UiPackDocument): Promise<UiPackDocument> {
  if (!getStoredAuth()?.session?.token) {
    throw new Error("Inicia sesión para subir paquetes UI privados asociados a tu cuenta.");
  }
  await saveUiPackApi(pack);
  saveStoredUiPack(pack);
  return pack;
}

/**
 * Deletes a UI pack from the authenticated user's server account and local cache.
 */
export async function deleteUiPackWithOwnership(idOrSlug: string): Promise<void> {
  if (!getStoredAuth()?.session?.token) {
    throw new Error("Inicia sesión para eliminar paquetes UI de tu cuenta.");
  }
  await deleteUiPackApi(idOrSlug);
  removeStoredUiPack(idOrSlug);
}
