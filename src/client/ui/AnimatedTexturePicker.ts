import { createVpButton, injectVpSystemStyles } from "@viper/ui-components";
import { systemThemes } from "@viper/ui-engine/core";
import { animatedTexturePath, readAnimatedTexture, galleryTextures, brewTextures } from "../fx/AnimatedTextureSettings";

export class AnimatedTexturePicker {
  readonly element = document.createElement("section");
  private select = document.createElement("select");
  private controls = new Map<string, HTMLInputElement>();
  private currentPath: string | null = null;
  constructor(private apply: (path: string | null) => void) {
    injectVpSystemStyles();
    this.element.className = "vp-card";
    this.element.style.cssText = "display:grid;gap:8px;padding:12px;margin:4px 0;background:var(--vp-panel-3);";
    const title = document.createElement("strong");
    title.className = "vp-field-label";
    title.textContent = "Texturas animadas";
    this.select.className = "vp-select";
    this.select.setAttribute("aria-label", "Textura animada");
    this.select.append(new Option("Elegir textura animada", ""));
    for (const [name, entries] of [["Galería procedural", galleryTextures], ["ShaderBrew", brewTextures]] as const) {
      const group = document.createElement("optgroup"); group.label = name;
      entries.forEach(effect => group.append(new Option(effect, effect)));
      this.select.append(group);
    }
    this.select.append(new Option("Composición personalizada", "Composición"));
    this.select.onchange = () => {
      if (!this.select.value || this.select.value === "Composición") return;
      this.commit({effect:this.select.value,speed:1,scale:1,spin:0});
    };
    this.element.append(title, this.select);
    for (const [key, name, min, max, step] of [
      ["speed","Animation speed",-8,8,0.1],["scale","Pattern scale",0.05,30,0.05],["spin","Spin",-6,6,0.1]
    ] as const) {
      const label = document.createElement("label");
      label.className = "vp-field-hint";
      label.style.cssText = "display:flex;align-items:center;justify-content:space-between;gap:8px;font-weight:700;";
      label.textContent = name;
      const input = document.createElement("input");
      input.className = "vp-input";
      input.type="number"; input.min=String(min); input.max=String(max); input.step=String(step);
      input.style.cssText="width:92px;padding:4px 8px;font-size:var(--vp-text-sm);text-align:center;";
      input.onchange = () => {
        const recipe = readAnimatedTexture(this.currentPath);
        if (!recipe || !Number.isFinite(input.valueAsNumber)) return;
        this.commit({...recipe,[key]:Math.max(min,Math.min(max,input.valueAsNumber))});
      };
      label.append(input); this.controls.set(key,input); this.element.append(label);
    }
    const editor = createVpButton({
      label: "Abrir editor de capas ShaderBrew",
      icon: "sparkles",
      variant: "secondary",
      size: "sm",
      onClick: () => this.openEditor(),
    });
    const clear = createVpButton({
      label: "Quitar textura animada",
      icon: "delete",
      variant: "ghost",
      size: "sm",
      onClick: () => { this.apply(null); this.refresh(null); },
    });
    this.element.append(editor,clear);
    this.refresh(null);
  }
  refresh(path: string | null) {
    this.currentPath = path;
    const recipe = readAnimatedTexture(path);
    this.select.value = recipe?.effect || "";
    for (const [key, input] of this.controls) { input.value = String(recipe?.[key] ?? (key==="spin"?0:1)); input.disabled=!recipe; }
  }
  private commit(recipe) { const path=animatedTexturePath(recipe);this.apply(path);this.refresh(path); }
  private openEditor() {
    const dialog = document.createElement("dialog");
    dialog.className = "vp-panel";
    dialog.style.cssText = [
      "width:96vw",
      "height:94vh",
      "max-width:none",
      "max-height:none",
      "padding:0",
      "overflow:hidden",
      "background:var(--vp-bg)",
      "border-radius:var(--vp-radius-lg)",
      "box-shadow:var(--vp-shadow-dropdown)",
    ].join(";");
    const frame=document.createElement("iframe");frame.src="/shaderbrew.html";frame.title="Editor de materiales ShaderBrew";
    frame.style.cssText="width:100%;height:100%;border:0;display:block;background:var(--vp-bg);";
    dialog.append(frame);document.body.append(dialog);
    const recipe = readAnimatedTexture(this.currentPath);
    const receive=(event: MessageEvent)=>{
      if(event.origin!==location.origin || event.source!==frame.contentWindow)return;
      if(event.data?.type==="shaderbrew-ready") {
        const theme = systemThemes.current;
        if (theme) frame.contentWindow.postMessage({type:"shaderbrew-theme",theme},location.origin);
        if (recipe) {
          const project = recipe.project || (brewTextures.includes(recipe.effect) ? {resolution:256,layers:[
            {name:recipe.effect,effectController:{type:recipe.effect,animate:true},visible:true,opacity:1,blendMode:"Normal"}
          ]} : null);
          if (project) frame.contentWindow.postMessage({type:"shaderbrew-load",project},location.origin);
        }
      }
      if(event.data?.type==="shaderbrew-apply") { this.commit({effect:"Composición",speed:recipe?.speed??1,scale:recipe?.scale??1,spin:recipe?.spin??0,project:event.data.project});dialog.close(); }
      if(event.data?.type==="shaderbrew-close")dialog.close();
    };
    window.addEventListener("message",receive);
    dialog.addEventListener("close",()=>{window.removeEventListener("message",receive);dialog.remove();});
    dialog.showModal();
  }
}
