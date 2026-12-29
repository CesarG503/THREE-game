import { createVpButton, createVpRadio, syncVpRange } from "@viper/ui-components";
import { environmentGroup } from "./environmentMenu";
import { CHECKPOINT, selectedCheckpoints, type Point } from "../checkpoints/CheckpointCircuit";
import { MathUtils, type Object3D } from "three";
import type { Game } from "../Game";
import { normalizeRim, rimGroup, rimLimits, rimStyles, rimTiming, rimVisibility, targetModes, type RimGroup } from "../fx/RimSettings";
import "./RimPanel.css";

function element<K extends keyof HTMLElementTagNameMap>(tag: K, text = "", cls = "") {
  const node = document.createElement(tag);
  node.textContent = text;
  node.className = cls;
  return node;
}

function button(title: string, click: () => void) {
  return createVpButton({ label: title, size: "sm", onClick: click });
}

function check(title: string, checked: boolean, change: (v: boolean) => void) {
  const label = element("label","","rim-check");
  const input = element("input");
  input.type = "checkbox"; input.classList.add("vp-check");
  input.checked = checked;
  input.onchange = () => change(input.checked);
  label.append(input,title);
  return label;
}

function select(title: string, options: Record<string,string>, value: string, change: (v: string) => void) {
  const field = element("select", "", "vp-select");
  field.setAttribute("aria-label",title);
  for (const [id,name] of Object.entries(options)) field.add(new Option(name,id));
  field.value = value;
  field.onchange = () => change(field.value);
  return field;
}

function range([title,min,max,step]: readonly [string,number,number,number], value: number, change: (v: number) => void) {
  const row = element("div","","rim-range");
  const slider = element("input"), number = element("input");
  slider.type = "range"; slider.classList.add("vp-range");
  number.type = "number"; number.classList.add("vp-input");
  for (const field of [slider,number]) {
    field.setAttribute("aria-label",title);
    field.min = String(min);
    field.max = String(max);
    field.step = String(step);
    field.value = String(value);
  }
  syncVpRange(slider);
  slider.oninput = () => { number.value = slider.value; syncVpRange(slider); change(slider.valueAsNumber); };
  number.onchange = () => {
    if (Number.isFinite(number.valueAsNumber)) slider.value = number.value;
    slider.oninput!(new Event("input"));
  };
  row.append(element("span",title),slider,number);
  return row;
}

function mark(game: Game, obj: Object3D, id?: string) {
  if (id) obj.userData.rimGroupId = id;
  else delete obj.userData.rimGroupId;
  game.rimSystem?.track(obj);
  game.broadcastObjectUpdate?.(obj);
}

function options(groups: RimGroup[]) {
  return Object.fromEntries(groups.map(g=>[g.id,g.name]));
}

export function rimInspector(game: Game, container: HTMLElement, current: () => Object3D) {
  const box = element("div","","rim-inspector");
  container.append(box);
  return () => {
    const object = current();
    if (!object) return;
    const selected: Object3D[] = game.editorSelection?.getSelectedObjects?.() || [];
    const objects = object.userData.mapObjectType === CHECKPOINT ? selectedCheckpoints(game, object as Point)
      : selected.includes(object) ? selected.filter(o => o.userData.isEditableMapObject && !o.userData.isEditorGroupPivot) : [object];
    const config = normalizeRim(game.environmentConfig?.rim);
    const marked = (o: Object3D) => config.groups.some(g=>g.id === o.userData.rimGroupId);
    const group = select("Grupo de Rayos X",options(config.groups),marked(object) ? object.userData.rimGroupId : config.groups[0].id,apply);
    const flag = check("Ver con rim",objects.length > 0 && objects.every(marked),v=>apply(v ? group.value : undefined));
    group.addEventListener("change",()=>group.blur());
    const input = flag.querySelector("input")!;
    input.addEventListener("change",()=>input.blur());
    input.indeterminate = !input.checked && objects.some(marked);
    group.hidden = !input.checked && !input.indeterminate;
    function apply(id?: string) {
      for (const obj of objects) mark(game,obj,id);
      input.checked = !!id;
      input.indeterminate = false;
      group.hidden = !id;
      game.constructionMenu?.rimPanel?.refresh();
    }
    box.replaceChildren(flag,group,element("small","Rayos X · Config Entorno"));
  };
}

export class RimPanel {
  readonly element = element("section","","camera-shaders rim-panel");
  private config = normalizeRim();
  private selected = "";
  private open = false;
  private body = element("div","","rim-body");
  private bloomHint = element("small");
  constructor(private game: Game) {
    this.element.setAttribute("aria-label","Shaders de jugabilidad");
    this.refresh();
  }

  refresh() {
    this.config = normalizeRim(this.game.environmentConfig?.rim);
    const details = element("details");
    details.open = this.open || this.config.enabled;
    details.ontoggle = () => { if (details.isConnected) this.open = details.open; };
    details.append(element("summary","Rayos X · Rim y Fresnel"),this.body);
    const heading = element("h3","Shaders de jugabilidad");
    environmentGroup(this.element, heading, "eye", "var(--vp-magenta)");
    this.element.replaceChildren(heading, details);
    this.draw();
  }

  private save(redraw = false) {
    this.game.updateEnvironmentConfig({rim:this.config});
    if (redraw) this.draw();
  }

  refreshBloom() {
    const layers = this.game.sceneManager?.activeCameraLayers ?? this.game.environmentConfig?.cameraLayers;
    const bloom = layers?.some((layer: {effect:string;enabled:boolean;strength:number}) =>
      layer.effect==="bloom" && layer.enabled && layer.strength>0);
    this.bloomHint.textContent = bloom
      ? "Bloom activo. Ajusta el brillo con la intensidad del neón."
      : "Activa Resplandor (Bloom) en Shaders de cámara para ver el halo.";
  }

  private roleList(title: string, ids: string[]) {
    const field = element("fieldset","","rim-roles");
    field.append(element("legend",title));
    const profiles = this.game.playerConfigManager?.profiles || [];
    for (const profile of profiles) field.append(check(profile.name,ids.includes(profile.id),enabled=>{
      if (enabled) ids.push(profile.id);
      else ids.splice(ids.indexOf(profile.id),1);
      this.save();
    }));
    if (!profiles.length) field.append(element("small","Crea los roles en Config Jugador."));
    return field;
  }

  private visibilityRules(group: RimGroup) {
    const row = element("div","","rim-grid rim-modes");
    for (const key of ["normalVisibility","focusVisibility"] as const) {
      const focused = key === "focusVisibility";
      const field = element("fieldset");
      field.disabled = group.when === (focused ? "normal" : "focus");
      const title = focused ? "Con X · Enfoque" : "Sin X · Normal";
      field.append(element("legend",title + (field.disabled ? " · Inactivo" : "")));
      for (const [value,label] of Object.entries(rimVisibility)) {
        const option = element("label", "", "vp-radio-row");
        const input = createVpRadio({
          name: "rim-" + key, value, checked: group[key] === value,
          onChange: () => {
            group[key] = value as keyof typeof rimVisibility;
            this.save();
          },
        });
        option.append(input,label);
        field.append(option);
      }
      if (focused) {
        const boost = check("Resaltar automáticamente con X",group.focusBoost,v=>{
          group.focusBoost = v;
          this.save();
        });
        const syncBoost = () => { boost.querySelector("input")!.disabled = group.focusVisibility === "hidden"; };
        field.addEventListener("change",syncBoost);
        syncBoost();
        field.append(boost, element("small","Aumenta el brillo y el grosor del borde durante el enfoque."));
      }
      row.append(field);
    }
    return row;
  }

  private previewButton(hold: boolean) {
    const system = this.game.rimSystem;
    const preview = button(hold ? "Mantén para probar" : system.focused ? "Salir del enfoque" : "Probar enfoque",()=>{
      if (!hold && system.pressFocus()) this.draw();
    });
    preview.disabled = !this.config.enabled;
    if (hold) {
      preview.onpointerdown = e => {
        if (e.button !== 0 || !system.pressFocus()) return;
        preview.setPointerCapture(e.pointerId);
      };
      preview.onlostpointercapture = preview.onblur = () => system.releaseFocus();
      preview.onkeydown = e => {
        if (!e.repeat && (e.key === " " || e.key === "Enter")) system.pressFocus();
      };
      preview.onkeyup = e => {
        if (e.key === " " || e.key === "Enter") system.releaseFocus();
      };
    }
    return preview;
  }

  private draw() {
    const c = this.config;
    const group = c.groups.find(g=>g.id===this.selected) ?? c.groups[0];
    this.selected = group.id;
    const marked = (this.game.sceneManager.scene.children as Object3D[]).filter(o => o.userData.isEditableMapObject &&
      !o.userData.isEditorGroupPivot && o.userData.rimGroupId);
    const top = element("div","","shader-actions");
    top.append(check("Activar Rayos X",c.enabled,v=>{ c.enabled=v; this.save(true); }),
      check("Enfoque con X",c.focusEnabled,v=>{ c.focusEnabled=v; this.save(true); }));
    const focus = element("div","","rim-grid");
    const hold = c.focusKey === "hold";
    if (c.focusEnabled) {
      top.append(select("Control del enfoque",{toggle:"Tocar X para alternar",hold:"Mantener X presionada"},c.focusKey,
        v=>{c.focusKey=v==="hold"?"hold":"toggle";this.save(true);}), this.previewButton(hold));
      focus.append(range(["Oscurecer entorno (%)",0,100,1],c.dim,v=>{c.dim=v;this.save();}),
        range(["Desaturar entorno (%)",0,100,1],c.desaturate,v=>{c.desaturate=v;this.save();}));
    }
    const hint = !c.focusEnabled ? "El enfoque está desactivado. Solo se aplican las reglas sin X." :
      hold ? "Mantén X para enfocar y suéltala para volver al modo normal." :
      "Pulsa X para enfocar y vuelve a pulsarla para regresar al modo normal.";
    const tabs = element("div","","shader-actions rim-tabs");
    for (const g of c.groups) {
      const tab = button(g.name,()=>{this.selected=g.id;this.draw();});
      tab.setAttribute("aria-pressed",String(g===group));
      tab.style.setProperty("--rim-color",g.color);
      if (!g.enabled) tab.classList.add("rim-off");
      tabs.append(tab);
    }
    const create = (copy: boolean) => {
      const id = MathUtils.generateUUID();
      const g = copy ? {...structuredClone(group),id,name:group.name.slice(0,52)+" · copia"} : rimGroup(id,"Grupo "+(c.groups.length+1));
      c.groups.push(g);
      this.selected = id;
      this.save(true);
      this.game.objectInspector?.refreshRim?.();
      const field = this.body.querySelector<HTMLInputElement>(".rim-name")!;
      field.focus(); field.select();
    };
    tabs.append(button("+ Grupo",()=>create(false)),button("Duplicar",()=>create(true)));
    const head = element("div","","shader-actions");
    const name = element("input","","vp-input rim-name");
    name.setAttribute("aria-label","Nombre del grupo");
    name.maxLength = 60;
    name.value = group.name;
    name.onchange = ()=>{group.name=name.value.trim()||group.name;this.save(true);};
    const members = marked.filter(o=>o.userData.rimGroupId===group.id);
    const remove = button("Eliminar grupo",()=>{
      if (members.length && !confirm("Se desmarcarán "+members.length+" objetos. ¿Eliminar el grupo?")) return;
      for (const o of members) mark(this.game,o);
      c.groups = c.groups.filter(g=>g!==group);
      this.save(true);
      this.game.objectInspector?.refreshRim?.();
    });
    remove.disabled = c.groups.length===1;
    head.append(check("Grupo activo",group.enabled,v=>{group.enabled=v;this.save(true);}), name, remove);

    const rules = element("div","","rim-rules");
    rules.append(element("span","Cuándo resaltar"),select("Cuándo resaltar",rimTiming,group.when,
      v=>{group.when=v as RimGroup["when"];this.save(true);}),this.visibilityRules(group));
    if (!c.focusEnabled && group.when==="focus") {
      rules.append(element("small","Activa «Enfoque con X» para ver este grupo.","rim-warning"));
    }
    rules.append(element("span","Quién puede ver"),select("Quién puede ver",{all:"Cualquier rol",selected:"Solo roles elegidos"},
      group.viewers === null ? "all":"selected",v=>{group.viewers=v==="all"?null:[];this.save(true);}));
    if (group.viewers !== null) rules.append(this.roleList("Roles que pueden ver este grupo",group.viewers));
    rules.append(element("span","Jugadores a resaltar"),select("Jugadores a resaltar",targetModes,group.players,
      v=>{group.players=v as RimGroup["players"];this.save(true);}));
    if (group.players==="selected") rules.append(this.roleList("Roles a resaltar",group.roles));
    const color = element("input");
    color.type = "color"; color.classList.add("vp-color");
    color.value = group.color;
    color.setAttribute("aria-label","Color del rim");
    color.oninput = ()=>{group.color=color.value;tabs.querySelector<HTMLElement>('[aria-pressed="true"]')!.style.setProperty("--rim-color",group.color);this.save();};
    const look = element("div","","shader-actions");
    look.append(color,select("Estilo del rim",rimStyles,group.style,v=>{group.style=v as RimGroup["style"];this.save(true);}));
    rules.append(element("span","Aspecto"),look);
    const effects = element("div","","shader-actions");
    effects.append(check("Pulso",group.pulse,v=>{group.pulse=v;this.save(true);}),
      check("Neón",group.neon,v=>{group.neon=v;this.save(true);}));
    rules.append(element("span","Efectos del grupo"),effects);
    if (group.neon) {
      this.refreshBloom();
      rules.append(element("span","Resplandor"),this.bloomHint);
    }
    const controls = element("div","","rim-grid");
    for (const key of Object.keys(rimLimits) as (keyof typeof rimLimits)[]) {
      if ((key==="thickness" || key==="spacing") && group.style!=="grid" || key==="fill" && group.style!=="fill") continue;
      if ((key==="frequency" || key==="amplitude") && !group.pulse || key==="emission" && !group.neon) continue;
      if (key==="opacity") controls.append(range([rimLimits.opacity[0],0,100,1],Math.round(group.opacity*100),
        v=>{group.opacity=v/100;this.save();}));
      else controls.append(range(rimLimits[key],group[key],v=>{group[key]=v;this.save();}));
    }
    const list = element("div","","rim-list");
    list.append(element("strong","Objetos marcados · "+members.length),
      element("small","En H → Visibilidad, marca «Ver con rim» y elige el grupo. Los objetos invisibles quedan excluidos."));
    for (const o of members) {
      const row = element("div","","shader-actions");
      const label = (o.userData.customName || o.userData.mapObjectType || "Objeto")+" · "+String(o.userData.uuid||o.uuid).slice(-6);
      const assign = (id?: string)=>{
        mark(this.game,o,id);
        this.game.objectInspector?.refreshRim?.();
        this.draw();
      };
      row.append(element("span",label),select("Mover "+label,options(c.groups),group.id,assign),button("Quitar",()=>assign()));
      list.append(row);
    }
    this.body.replaceChildren(top,element("small",hint),focus,tabs,head,rules,controls,element("small","Si un jugador coincide con varios grupos, gana la prioridad más alta. En empate se usa el primero."),list);
  }
}
