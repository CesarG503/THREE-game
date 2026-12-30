import { compileUiPackToTheme, type UiPackDocument, injectBaseTokens, type UiPackValidationResult } from "@viper/ui-engine/core";
import {
  createVpBadge,
  createVpButton,
  createVpCallout,
  createVpIcon,
  createVpModal,
  createVpTabs,
  type VpModalHandle,
  type VpTabsHandle,
} from "@viper/ui-components";
import { vanillaTheme } from "@viper/ui-theme-vanilla";
import { getStoredAuth } from "../platform/auth";
import {
  STARTER_UI_PACK,
  deleteUiPackWithOwnership,
  loadStoredUiPacks,
  parseUiPackFile,
  parseUiPackJson,
  saveUiPackWithOwnership,
  syncMyUiPacksFromServer,
} from "./UiPackStorage";

export interface UiPackUploadPanelOptions {
  /** Called when a valid UiPack is imported (already validated and saved locally). */
  onImport: (pack: UiPackDocument, applyNow: boolean) => void;
  /** Called when the user removes a previously uploaded pack. */
  onDelete?: (packId: string) => void;
  /** Called when the user clicks "Aplicar" on an already stored pack. */
  onApply?: (pack: UiPackDocument) => void;
  onClose?: () => void;
}

type UploaderTabId = "upload" | "paste" | "saved";

const RESERVED_IDS = new Set(["vanilla"]);

/**
 * Creator-facing modal for uploading, pasting, validating, exporting and
 * managing declarative `UiPack` theme packages (`.json` / `.uipack.json` / `.zip`).
 * Built on the shared `--vp-*` design system primitives (`createVpModal`, `createVpTabs`,
 * `createVpButton`, `createVpCallout`, `createVpBadge`).
 */
export class UiPackUploadPanel {
  private modal: VpModalHandle | null = null;
  private body: HTMLDivElement | null = null;
  private tabsWrap: HTMLDivElement | null = null;
  private tabsHandle: VpTabsHandle | null = null;
  private activeTab: UploaderTabId = "upload";
  private candidatePack: UiPackDocument | null = null;
  private lastValidation: UiPackValidationResult | null = null;
  private pasteDraft = JSON.stringify(STARTER_UI_PACK, null, 2);
  private applyImmediately = true;
  private readonly options: UiPackUploadPanelOptions;

  constructor(options: UiPackUploadPanelOptions) {
    this.options = options;
  }

  open(initialTab: UploaderTabId = "upload"): void {
    this.close();
    injectBaseTokens({ includeCompatAliases: true });
    this.activeTab = initialTab;
    this.candidatePack = null;
    this.lastValidation = null;

    const auth = getStoredAuth();
    const ownerTag = auth
      ? `Privado · solo tu cuenta (@${auth.user.username})`
      : "Inicia sesión para guardar paquetes privados en tu cuenta";

    const tabsWrap = document.createElement("div");
    tabsWrap.style.cssText =
      "padding:var(--vp-space-3) var(--vp-space-4) 0;flex-shrink:0;";
    this.tabsWrap = tabsWrap;

    const modal = createVpModal({
      title: "Gestor de Paquetes UI (UiPack)",
      subtitle: `Temas declarativos (.json o .zip) validados y sanitizados — ${ownerTag}.`,
      width: "min(660px, 100%)",
      zIndex: 3200,
      onClose: () => {
        this.modal = null;
        this.body = null;
        this.tabsWrap = null;
        this.tabsHandle = null;
        this.options.onClose?.();
      },
    });
    modal.overlay.id = "vp-uipack-uploader";
    modal.dialog.insertBefore(tabsWrap, modal.body);

    this.modal = modal;
    this.body = modal.body;

    this.renderTabs();
    this.renderBody();

    void syncMyUiPacksFromServer()
      .then(() => {
        if (!this.modal) return;
        this.renderTabs();
        if (this.activeTab === "saved") this.renderBody();
      })
      .catch(() => {
        // Keep local scoped cache if server is offline
      });

    document.body.appendChild(modal.overlay);
  }

  close(): void {
    this.modal?.close();
  }

  private renderTabs(): void {
    if (!this.tabsWrap) return;
    const savedCount = loadStoredUiPacks().length;
    this.tabsWrap.replaceChildren();
    this.tabsHandle = createVpTabs({
      activeId: this.activeTab,
      items: [
        { id: "upload", label: "Subir Archivo" },
        { id: "paste", label: "Pegar / Editar JSON" },
        { id: "saved", label: "Mis Temas", badge: String(savedCount) },
      ],
      onChange: (id) => {
        this.activeTab = id as UploaderTabId;
        this.renderBody();
      },
    });
    this.tabsWrap.appendChild(this.tabsHandle.element);
  }

  private renderBody(): void {
    const body = this.body;
    if (!body) return;
    body.replaceChildren();

    if (this.activeTab === "saved") {
      this.renderSavedTab(body);
      return;
    }

    if (this.activeTab === "upload") {
      this.renderUploadTab(body);
    } else {
      this.renderPasteTab(body);
    }

    if (this.lastValidation) {
      body.appendChild(this.buildValidationReport(this.lastValidation, this.candidatePack));
    }

    if (this.candidatePack && this.lastValidation?.ok) {
      body.appendChild(this.buildImportBar());
    }
  }

  private renderUploadTab(container: HTMLElement): void {
    const dropzone = document.createElement("div");
    dropzone.className = "vp-empty";
    dropzone.style.cssText =
      "text-align:center;cursor:pointer;border-width:2px;transition:border-color var(--vp-dur-fast) var(--vp-ease),background var(--vp-dur-fast) var(--vp-ease);";
    const iconWrap = document.createElement("div");
    iconWrap.style.marginBottom = "8px";
    iconWrap.appendChild(createVpIcon("package", { size: 32, color: "var(--vp-accent)" }));
    dropzone.appendChild(iconWrap);
    const dropCopy = document.createElement("div");
    dropCopy.innerHTML = `
      <div style="font-size:14px;font-weight:700;color:var(--vp-text);">Arrastra tu archivo <code>.uipack.json</code> o <code>.zip</code> aquí</div>
      <div style="font-size:12px;color:var(--vp-muted);margin-top:4px;">O haz clic para elegir un archivo (máx. 512 KB JSON / 5 MB ZIP).</div>
      <div style="font-size:11px;color:var(--vp-subtle);margin-top:8px;">Estructura ZIP opcional: <code>uipack.json</code> + <code>theme.css</code> + <code>templates/*.html</code></div>
    `;
    dropzone.appendChild(dropCopy);

    const fileInput = document.createElement("input");
    fileInput.type = "file";
    fileInput.accept = ".json,.zip,application/json,application/zip";
    fileInput.style.display = "none";

    const handleFile = async (file: File | undefined) => {
      if (!file) return;
      const result = await parseUiPackFile(file);
      this.applyParsedResult(result.pack ?? null, result.validation);
    };

    dropzone.onclick = () => fileInput.click();
    fileInput.onchange = () => void handleFile(fileInput.files?.[0]);
    dropzone.ondragover = (e) => {
      e.preventDefault();
      dropzone.style.borderColor = "var(--vp-accent)";
      dropzone.style.background = "var(--vp-accent-muted)";
    };
    dropzone.ondragleave = () => {
      dropzone.style.borderColor = "";
      dropzone.style.background = "";
    };
    dropzone.ondrop = (e) => {
      e.preventDefault();
      dropzone.ondragleave?.(e);
      void handleFile(e.dataTransfer?.files?.[0]);
    };

    const actions = document.createElement("div");
    actions.style.cssText = "display:flex;justify-content:flex-end;margin-top:var(--vp-space-3);";
    actions.appendChild(
      createVpButton({
        label: "Descargar plantilla (.uipack.json)",
        icon: "download",
        variant: "secondary",
        size: "sm",
        onClick: () => this.downloadPack(STARTER_UI_PACK),
      }),
    );

    container.append(dropzone, fileInput, actions);
  }

  private renderPasteTab(container: HTMLElement): void {
    const textarea = document.createElement("textarea");
    textarea.className = "vp-textarea";
    textarea.value = this.pasteDraft;
    textarea.spellcheck = false;
    textarea.style.cssText =
      "height:220px;font-family:var(--vp-font-mono);font-size:var(--vp-text-md);background:var(--vp-panel-3);";
    textarea.oninput = () => {
      this.pasteDraft = textarea.value;
    };

    const row = document.createElement("div");
    row.style.cssText =
      "display:flex;gap:var(--vp-space-2);justify-content:flex-end;margin-top:var(--vp-space-3);";
    row.appendChild(
      createVpButton({
        label: "Validar JSON",
        icon: "checkCircle",
        variant: "accent",
        size: "sm",
        onClick: () => {
          const result = parseUiPackJson(this.pasteDraft);
          this.applyParsedResult(result.pack ?? null, result.validation);
        },
      }),
    );

    container.append(textarea, row);
  }

  private renderSavedTab(container: HTMLElement): void {
    const packs = loadStoredUiPacks();
    if (packs.length === 0) {
      const empty = document.createElement("div");
      empty.className = "vp-empty";
      empty.style.textAlign = "center";
      empty.textContent = "Aún no has subido ningún paquete UI personalizado.";
      container.appendChild(empty);
      return;
    }

    const list = document.createElement("div");
    list.style.cssText = "display:flex;flex-direction:column;gap:var(--vp-space-2);";

    for (const pack of packs) {
      const card = document.createElement("div");
      card.className = "vp-card";
      card.style.cssText = "display:flex;align-items:center;justify-content:space-between;gap:var(--vp-space-3);";

      const info = document.createElement("div");
      info.style.cssText = "min-width:0;flex:1;";
      const tplCount = Object.keys(pack.templates ?? {}).length;
      const tokCount = Object.keys(pack.tokens ?? {}).length;

      const nameRow = document.createElement("div");
      nameRow.style.cssText = "display:flex;align-items:center;gap:var(--vp-space-2);flex-wrap:wrap;";
      const title = document.createElement("strong");
      title.style.cssText = "font-size:var(--vp-text-lg);color:var(--vp-text);";
      title.textContent = pack.name;
      nameRow.append(
        title,
        createVpBadge({ text: `v${pack.version ?? "1.0.0"}`, tone: "muted", size: "sm" }),
      );

      const meta = document.createElement("div");
      meta.style.cssText = "font-size:var(--vp-text-sm);color:var(--vp-muted);margin-top:2px;";
      meta.textContent = `${pack.id} · ${tokCount} tokens · ${tplCount} plantillas`;
      info.append(nameRow, meta);

      const btns = document.createElement("div");
      btns.style.cssText = "display:flex;gap:6px;flex-shrink:0;";
      btns.append(
        createVpButton({
          label: "Aplicar",
          icon: "check",
          variant: "accent",
          size: "xs",
          onClick: () => {
            this.options.onApply?.(pack);
            this.close();
          },
        }),
        createVpButton({
          label: "Exportar",
          icon: "export",
          variant: "ghost",
          size: "xs",
          onClick: () => this.downloadPack(pack),
        }),
        createVpButton({
          label: "Eliminar",
          icon: "delete",
          variant: "danger",
          size: "xs",
          onClick: () => {
            void deleteUiPackWithOwnership(pack.id)
              .then(() => {
                this.options.onDelete?.(pack.id);
                this.renderTabs();
                this.renderBody();
              })
              .catch((err) => {
                this.lastValidation = {
                  ok: false,
                  errors: [err instanceof Error ? err.message : String(err)],
                  warnings: [],
                };
                this.renderBody();
              });
          },
        }),
      );

      card.append(info, btns);
      list.appendChild(card);
    }

    container.appendChild(list);
  }

  private applyParsedResult(
    pack: UiPackDocument | null,
    validation: UiPackValidationResult,
  ): void {
    const errors = [...validation.errors];
    const warnings = [...validation.warnings];

    if (pack) {
      if (RESERVED_IDS.has(pack.id)) {
        errors.push(`El id "${pack.id}" está reservado por un tema del sistema. Usa otro id.`);
      } else {
        try {
          compileUiPackToTheme(pack, { baseTheme: vanillaTheme });
        } catch (err) {
          errors.push(
            `Error al compilar el paquete: ${err instanceof Error ? err.message : String(err)}`,
          );
        }
      }
    }

    const ok = errors.length === 0 && pack !== null;
    this.candidatePack = ok ? pack : null;
    this.lastValidation = { ok, errors, warnings };
    this.renderBody();
  }

  private buildValidationReport(
    validation: UiPackValidationResult,
    pack: UiPackDocument | null,
  ): HTMLElement {
    const wrap = document.createElement("div");
    wrap.style.cssText = "margin-top:var(--vp-space-3);display:flex;flex-direction:column;gap:var(--vp-space-2);";

    if (validation.errors.length > 0) {
      wrap.appendChild(
        createVpCallout({
          tone: "danger",
          title: `Errores (${validation.errors.length})`,
          text: validation.errors.join(" • "),
        }),
      );
    }

    if (validation.warnings.length > 0) {
      wrap.appendChild(
        createVpCallout({
          tone: "warning",
          title: `Avisos de sanitización (${validation.warnings.length})`,
          text: validation.warnings.join(" • "),
        }),
      );
    }

    if (validation.ok && pack) {
      const summary = createVpCallout({
        tone: "success",
        title: "Paquete válido listo para importar",
        text: "",
      });
      const tokenEntries = Object.entries(pack.tokens ?? {});
      const tplKeys = Object.keys(pack.templates ?? {});
      const swatches = tokenEntries
        .slice(0, 8)
        .filter(([, v]) => /^#|^rgb/i.test(v))
        .map(
          ([k, v]) =>
            `<span title="${this.escape(k)}: ${this.escape(v)}" style="display:inline-block;width:14px;height:14px;border-radius:3px;border:1px solid rgba(255,255,255,0.35);background:${this.escape(v)};"></span>`,
        )
        .join("");

      const detail = document.createElement("div");
      detail.style.cssText = "color:var(--vp-text);font-size:var(--vp-text-md);";
      detail.innerHTML = `
        <div><strong>${this.escape(pack.name)}</strong> (<code>${this.escape(pack.id)}</code> · v${this.escape(pack.version ?? "1.0.0")} · hereda de <code>${this.escape(pack.extends ?? "vanilla")}</code>)</div>
        <div style="margin-top:4px;color:var(--vp-muted);">
          Tokens <code>--vp-*</code>: ${tokenEntries.length} ${swatches ? `<span style="display:inline-flex;gap:3px;vertical-align:middle;margin-left:6px;">${swatches}</span>` : ""}
        </div>
        <div style="margin-top:2px;color:var(--vp-muted);">
          Plantillas custom: ${tplKeys.length ? tplKeys.map((t) => `<code>${this.escape(t)}</code>`).join(", ") : "ninguna (solo tokens/estilos)"}
        </div>
      `;
      summary.appendChild(detail);
      wrap.appendChild(summary);
    }

    return wrap;
  }

  private buildImportBar(): HTMLElement {
    const bar = document.createElement("div");
    bar.style.cssText =
      "display:flex;align-items:center;justify-content:space-between;gap:var(--vp-space-3);margin-top:var(--vp-space-3);padding-top:var(--vp-space-3);border-top:1px solid var(--vp-border);";

    const label = document.createElement("label");
    label.style.cssText = "display:flex;align-items:center;gap:6px;font-size:var(--vp-text-md);cursor:pointer;";
    const chk = document.createElement("input");
    chk.type = "checkbox";
    chk.checked = this.applyImmediately;
    chk.onchange = () => {
      this.applyImmediately = chk.checked;
    };
    label.append(chk, "Aplicar este tema inmediatamente");

    const importBtn = createVpButton({
      label: "Importar Paquete UI",
      icon: "upload",
      variant: "success",
      size: "sm",
      onClick: () => {
        if (!this.candidatePack) return;
        const pack = this.candidatePack;
        importBtn.disabled = true;
        importBtn.textContent = "Guardando...";
        void saveUiPackWithOwnership(pack)
          .then(() => {
            this.options.onImport(pack, this.applyImmediately);
            this.renderTabs();
            this.close();
          })
          .catch((err) => {
            importBtn.disabled = false;
            importBtn.textContent = "Importar Paquete UI";
            this.lastValidation = {
              ok: false,
              errors: [err instanceof Error ? err.message : String(err)],
              warnings: [],
            };
            this.renderBody();
          });
      },
    });

    bar.append(label, importBtn);
    return bar;
  }

  private downloadPack(pack: UiPackDocument): void {
    const blob = new Blob([JSON.stringify(pack, null, 2)], { type: "application/json" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `${pack.id}.uipack.json`;
    a.click();
    URL.revokeObjectURL(url);
  }

  private escape(text: string): string {
    const div = document.createElement("div");
    div.textContent = text;
    return div.innerHTML;
  }
}
