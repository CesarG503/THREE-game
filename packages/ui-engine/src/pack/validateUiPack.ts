import type {
  UiPackDocument,
  UiPackValidationResult,
} from "./UiPackTypes";

const UI_PACK_SCHEMA_VERSION = 1;

const PACK_ID_PATTERN = /^[a-z0-9][a-z0-9_-]{1,47}$/;
const TOKEN_KEY_PATTERN = /^--vp-[a-z0-9-]+$/;
const MAX_CSS_BYTES = 128 * 1024;
const MAX_TEMPLATE_BYTES = 32 * 1024;
const MAX_TEMPLATES = 40;

/**
 * Pure runtime validator shared by client and server.
 * Rejects malformed schemas, unsafe token names, executable patterns and oversized payloads.
 */
export function validateUiPack(input: unknown): UiPackValidationResult {
  const errors: string[] = [];
  const warnings: string[] = [];

  if (!input || typeof input !== "object" || Array.isArray(input)) {
    return { ok: false, errors: ["UiPack must be a JSON object."], warnings };
  }

  const doc = input as Partial<UiPackDocument>;

  if (doc.schemaVersion !== UI_PACK_SCHEMA_VERSION) {
    errors.push(
      `Unsupported schemaVersion: expected ${UI_PACK_SCHEMA_VERSION}, got ${String(doc.schemaVersion)}.`,
    );
  }

  if (typeof doc.id !== "string" || !PACK_ID_PATTERN.test(doc.id)) {
    errors.push(
      `Invalid pack id "${String(doc.id)}": use 2-48 lowercase letters, digits, "-" or "_".`,
    );
  }

  if (typeof doc.name !== "string" || !doc.name.trim()) {
    errors.push("UiPack must include a non-empty name.");
  }

  if (doc.tokens !== undefined) {
    if (!doc.tokens || typeof doc.tokens !== "object" || Array.isArray(doc.tokens)) {
      errors.push("tokens must be a plain object mapping --vp-* keys to strings.");
    } else {
      for (const [key, value] of Object.entries(doc.tokens)) {
        if (!TOKEN_KEY_PATTERN.test(key)) {
          errors.push(`Invalid token "${key}": all pack tokens must start with "--vp-".`);
        }
        if (typeof value !== "string") {
          errors.push(`Token "${key}" value must be a string.`);
        } else if (/expression\s*\(|javascript\s*:/i.test(value)) {
          errors.push(`Token "${key}" contains an unsafe CSS expression.`);
        }
      }
    }
  }

  if (doc.styles !== undefined) {
    if (typeof doc.styles !== "string") {
      errors.push("styles must be a string.");
    } else {
      if (doc.styles.length > MAX_CSS_BYTES) {
        errors.push(`styles exceeds maximum size (${MAX_CSS_BYTES} bytes).`);
      }
      if (/@import\b/i.test(doc.styles)) {
        warnings.push("CSS @import rules will be stripped during sanitization.");
      }
      if (/expression\s*\(|javascript\s*:/i.test(doc.styles)) {
        warnings.push("Unsafe CSS expressions will be stripped during sanitization.");
      }
    }
  }

  if (doc.templates !== undefined) {
    if (!doc.templates || typeof doc.templates !== "object" || Array.isArray(doc.templates)) {
      errors.push("templates must be an object keyed by component type.");
    } else {
      const entries = Object.entries(doc.templates);
      if (entries.length > MAX_TEMPLATES) {
        errors.push(`Too many templates (${entries.length}); maximum is ${MAX_TEMPLATES}.`);
      }
      for (const [type, tpl] of entries) {
        if (!tpl || typeof tpl !== "object") {
          errors.push(`Template "${type}" must be an object.`);
          continue;
        }
        if (typeof tpl.html !== "string" || !tpl.html.trim()) {
          errors.push(`Template "${type}" must include a non-empty html string.`);
          continue;
        }
        if (tpl.html.length > MAX_TEMPLATE_BYTES) {
          errors.push(`Template "${type}" html exceeds ${MAX_TEMPLATE_BYTES} bytes.`);
        }
        if (/<script\b/i.test(tpl.html)) {
          warnings.push(`Template "${type}" contained <script> tags which will be stripped.`);
        }
        if (/\son[a-z]+\s*=/i.test(tpl.html)) {
          warnings.push(`Template "${type}" contained inline event handlers which will be stripped.`);
        }
      }
    }
  }

  if (doc.assets !== undefined) {
    if (!doc.assets || typeof doc.assets !== "object" || Array.isArray(doc.assets)) {
      errors.push("assets must be an object mapping asset names to IDs or URLs.");
    } else {
      for (const [key, ref] of Object.entries(doc.assets)) {
        if (typeof ref !== "string" || !ref.trim()) {
          errors.push(`Asset "${key}" must be a non-empty string.`);
        } else if (/^\s*(javascript|vbscript):/i.test(ref)) {
          errors.push(`Asset "${key}" uses a forbidden URL protocol.`);
        }
      }
    }
  }

  return { ok: errors.length === 0, errors, warnings };
}
