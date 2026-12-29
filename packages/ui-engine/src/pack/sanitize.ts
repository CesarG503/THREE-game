const FORBIDDEN_TAGS = new Set([
  "script",
  "iframe",
  "object",
  "embed",
  "style",
  "link",
  "meta",
  "base",
  "form",
  "input",
  "textarea",
  "select",
  "option",
]);

const FORBIDDEN_URL_PROTOCOL = /^\s*(javascript|vbscript|file):/i;
const DATA_URL_PATTERN = /^\s*data:/i;
const SAFE_DATA_IMAGE_PATTERN = /^\s*data:image\/(png|jpeg|jpg|webp|gif|svg\+xml);/i;

export function isSafeUrl(url: string): boolean {
  const trimmed = url.trim();
  if (!trimmed) return false;
  if (FORBIDDEN_URL_PROTOCOL.test(trimmed)) return false;
  if (DATA_URL_PATTERN.test(trimmed)) {
    return SAFE_DATA_IMAGE_PATTERN.test(trimmed);
  }
  return true;
}

/**
 * Sanitizes creator-provided HTML/SVG template markup.
 * Removes executable tags, inline event handlers (`on*`), and unsafe URLs.
 * Works both in browser DOM and in pure Node tests (regex fallback when DOMParser is absent).
 */
export function sanitizeTemplateHtml(html: string): string {
  if (typeof DOMParser !== "undefined") {
    const parser = new DOMParser();
    const doc = parser.parseFromString(`<div>${html}</div>`, "text/html");
    const root = doc.body.firstElementChild;
    if (!root) return "";
    scrubElementTree(root);
    return root.innerHTML;
  }

  // Pure Node fallback for server-side validation/testing
  let clean = html;
  for (const tag of FORBIDDEN_TAGS) {
    clean = clean.replace(new RegExp(`<${tag}\\b[^>]*>[\\s\\S]*?<\\/${tag}>`, "gi"), "");
    clean = clean.replace(new RegExp(`<${tag}\\b[^>]*\\/?>`, "gi"), "");
  }
  clean = clean.replace(/\s+on[a-z]+\s*=\s*(?:"[^"]*"|'[^']*'|[^\s>]+)/gi, "");
  clean = clean.replace(/(href|src|xlink:href)\s*=\s*(?:"([^"]*)"|'([^']*)')/gi, (full, attr, d, s) => {
    const val = d ?? s ?? "";
    return isSafeUrl(val) ? full : `${attr}=""`;
  });
  return clean;
}

function scrubElementTree(root: Element): void {
  const toRemove: Element[] = [];
  const walker = root.querySelectorAll("*");
  walker.forEach((el) => {
    if (FORBIDDEN_TAGS.has(el.tagName.toLowerCase())) {
      toRemove.push(el);
      return;
    }
    for (const attr of Array.from(el.attributes)) {
      const name = attr.name.toLowerCase();
      if (name.startsWith("on") || name === "srcdoc" || name === "formaction") {
        el.removeAttribute(attr.name);
        continue;
      }
      if ((name === "src" || name === "href" || name === "xlink:href") && !isSafeUrl(attr.value)) {
        el.removeAttribute(attr.name);
      }
    }
  });
  for (const el of toRemove) el.remove();
}

const UNSAFE_CSS_PATTERNS: ReadonlyArray<RegExp> = [
  /@import\b[^;]*;?/gi,
  /@charset\b[^;]*;?/gi,
  /expression\s*\([^)]*\)/gi,
  /behavior\s*:[^;}]+;?/gi,
  /-moz-binding\s*:[^;}]+;?/gi,
  /javascript\s*:/gi,
  /vbscript\s*:/gi,
];

/**
 * Strips dangerous CSS constructs and scopes every top-level rule selector
 * under `[data-ui-theme="<themeId>"]`. Preserves `@keyframes` blocks intact.
 */
export function sanitizeAndScopeCss(rawCss: string, themeId: string): string {
  if (!rawCss.trim()) return "";
  let css = rawCss.replace(/\/\*[\s\S]*?\*\//g, "");
  for (const pattern of UNSAFE_CSS_PATTERNS) {
    css = css.replace(pattern, "");
  }

  const scope = `[data-ui-theme="${themeId}"]`;
  const out: string[] = [];
  let i = 0;

  while (i < css.length) {
    const open = css.indexOf("{", i);
    if (open === -1) break;
    const header = css.slice(i, open).trim();

    // Find matching closing brace accounting for nested blocks (@keyframes, @media).
    let depth = 1;
    let j = open + 1;
    while (j < css.length && depth > 0) {
      if (css[j] === "{") depth++;
      else if (css[j] === "}") depth--;
      j++;
    }
    const body = css.slice(open + 1, j - 1);
    i = j;

    if (!header) continue;

    if (header.startsWith("@keyframes") || header.startsWith("@-webkit-keyframes")) {
      out.push(`${header} {${body}}`);
      continue;
    }

    if (header.startsWith("@media") || header.startsWith("@supports") || header.startsWith("@container")) {
      const scopedInner = sanitizeAndScopeCss(body, themeId);
      out.push(`${header} {\n${scopedInner}\n}`);
      continue;
    }

    if (header.startsWith("@")) {
      // Drop unknown at-rules (@font-face, @import, etc.) for safety.
      continue;
    }

    const scopedSelector = header
      .split(",")
      .map((part) => part.trim())
      .filter(Boolean)
      .map((sel) => (sel.includes(scope) ? sel : `${scope} ${sel}`))
      .join(", ");

    if (scopedSelector) {
      out.push(`${scopedSelector} {${body}}`);
    }
  }

  return out.join("\n");
}
