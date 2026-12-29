import { createVpButton } from "@viper/ui-components";
import { environmentGroup } from "./environmentMenu";
import { toggleWorld } from '../terrain/WorldBiomes';
import { WorldPanel,regionColor } from './WorldPanel';
import { BiomePanel } from './BiomePanel';
import { TerrainWorldEditor } from '../terrain/TerrainWorldEditor';
import { applyLandscape, DEFAULT_TERRAIN, TERRAIN_PRESETS, minimumShovelRadius, normalizeTerrain, terrainBounds } from '../terrain/TerrainSettings';
import type { TerrainSettings, TerrainTool } from '../terrain/TerrainSettings';
import { terrainSurface } from '../terrain/TerrainVolume';
import { TerrainField, TERRAIN_LAYERS } from '../terrain/TerrainField';

const controlStyle = 'min-width:0;';
export class TerrainPanel {
  readonly element = document.createElement('section');
  private world:WorldPanel;
  private ecosystem:BiomePanel;
  private landscapeHint = document.createElement('p');
  private preset = document.createElement('select');
  private controls = new Map<keyof TerrainSettings, HTMLInputElement | HTMLSelectElement>();
  private settings = normalizeTerrain();
  private previewField:TerrainField;
  private undo: TerrainSettings[] = [];
  private redo: TerrainSettings[] = [];
  private fingerprint = '';
  private status = document.createElement('p');
  private canvas = document.createElement('canvas');
  private viewX = 0; private viewZ = 0; private span = 120;
  private viewInputs: HTMLInputElement[] = [];
  private shovelRadius = 1.15;
  private get brushRadius() {
    return this.tool==='dig' ? Math.max(minimumShovelRadius(this.settings),this.shovelRadius) : this.radius;
  }
  private tool: TerrainTool = 'raise'; private radius = 8; private strength = 3; private target = 0;
  private pending: TerrainSettings | null = null;
  private lastPoint: { x: number; z: number; y?: number } | null = null;
  private undoButton!: HTMLButtonElement; private redoButton!: HTMLButtonElement;
  private frame = 0;
  private previewDirty = true;
  private previewImage:ImageData|null=null;
  private blend = 8; private endHeight = 10; private rectangleStart: {x:number;z:number}|null = null;
  private hover: {x:number;z:number}|null = null;
  private mapMode = 'relief'; private contours = true;
  private readout = document.createElement('p');
  readonly worldEditor: TerrainWorldEditor;
  constructor(private game: any) {
    this.element.setAttribute('aria-label', 'Terreno procedural'); this.element.setAttribute('role', 'region');
    const title = document.createElement('h3'); title.textContent = 'Montañas y terreno procedural'; title.style.margin = '0'; this.element.append(title);
    environmentGroup(this.element, title, "layers", "var(--vp-green)");
    this.text(this.element, 'Marching Cubes · Malla 3D por sectores, colisiones y ocho materiales PBR. La semilla reproduce el paisaje.');
    this.boolean(this.element, 'enabled', 'Activar terreno procedural');
    this.world=new WorldPanel(delta=>this.patch(delta),()=>this.refresh(true),three=>{
      this.radius=Math.max(14,this.radius);
      strengthInput.value='10';this.strength=10;selectTool('biome');
      mode.value=this.mapMode='biome';
      if(three)this.worldEditor.start();
      else{
        (editor.parentElement as HTMLDetailsElement).open=true;
        this.draw();this.canvas.scrollIntoView({block:'center'});
      }
    });
    this.element.append(this.world.element);
    const presets = document.createElement('div'); presets.style.cssText = 'display:flex;gap:6px;flex-wrap:wrap;';
    const preset = this.preset; preset.className = 'vp-select'; preset.setAttribute('aria-label', 'Paisaje predefinido');
    Object.keys(TERRAIN_PRESETS).forEach(name => preset.add(new Option(name, name))); presets.append(preset);
    this.button(presets, 'Aplicar paisaje', () => this.commit(applyLandscape(this.settings,preset.value)));
    this.landscapeHint.className = 'vp-field-hint';
    this.landscapeHint.style.margin = '0';
    this.element.append(presets,this.landscapeHint);
    const shovel = createVpButton({
      label: 'Probar pala 3D',
      variant: 'success',
      size: 'sm',
      icon: 'edit',
      onClick: () => {
        this.refresh();
        if(!this.settings.enabled) this.patch({enabled:true});
        selectTool('dig');
        this.worldEditor.start();
      },
    });
    presets.append(shovel);
    this.button(presets,'Regenerar excavaciones',()=> {
      if(this.settings.strokes.some(s=>s.tool==='dig')) this.patch({strokes:this.settings.strokes.filter(s=>s.tool!=='dig')});
    });
    this.text(this.element,'La pala recorta el volumen donde haces clic. Regenerar excavaciones rellena los huecos de la pala y conserva tus demás trazos.');
    this.ecosystem=new BiomePanel(this.section('Clima y naturaleza por bioma'),patch=>this.patch(patch));
    const extent = this.section('Extensión y rendimiento', true);
    this.select(extent, 'mode', 'Extensión del terreno', [['map','Tamaño del mapa'],['custom','Tamaño personalizado'],['infinite','Infinito alrededor del jugador y cámara']]);
    this.text(extent, 'Por defecto usa el ancho y largo del mapa. En mapas circulares o dibujados cubre su rectángulo envolvente. El modo infinito carga sectores cercanos y mantiene las reglas de paredes y muerte del mapa.');
    this.number(extent, 'width', 'Ancho del terreno (X)', 10, 100000, 10);
    this.number(extent, 'depth', 'Largo del terreno (Z)', 10, 100000, 10);
    this.number(extent, 'centerX', 'Centro del terreno X', -1e6, 1e6, 1);
    this.number(extent, 'centerZ', 'Centro del terreno Z', -1e6, 1e6, 1);
    this.number(extent, 'chunkSize', 'Tamaño de sector', 16, 256, 16);
    this.select(extent, 'resolution', 'Detalle por sector', [['16','Bajo · 16 × 16'],['32','Medio · 32 × 32'],['64','Alto · 64 × 64'],['128','Ultra · 128 × 128']]);
    this.number(extent, 'viewDistance', 'Radio visible en sectores', 1, 4, 1);
    this.boolean(extent, 'collision', 'Colisiones del terreno');
    const relief = this.section('Relieve y semilla');
    this.boolean(relief, 'valley', 'Valle con sendero y terrazas de roca');
    this.number(relief, 'seed', 'Semilla', 0, 2147483647, 1);
    this.button(relief, 'Nueva semilla', () => this.patch({ seed: Math.floor(Math.random() * 2147483647) }));
    this.number(relief, 'height', 'Altura de las montañas', 0, 1000, 1);
    this.number(relief, 'baseHeight', 'Elevación base', -2000, 2000, 1);
    this.number(relief, 'scale', 'Escala del ruido', 5, 5000, 5);
    this.number(relief, 'octaves', 'Octavas de detalle', 1, 12, 1);
    this.number(relief, 'persistence', 'Persistencia del detalle', 0.1, 0.9, 0.05);
    this.number(relief, 'lacunarity', 'Frecuencia entre octavas', 1.2, 3, 0.1);
    this.number(relief, 'ridges', 'Crestas', 0, 1, 0.05);
    this.number(relief, 'erosion', 'Suavizado de pendientes', 0, 3, 0.1);
    this.number(relief, 'spawnPlateau', 'Radio de zona plana en el origen', 0, 200, 1);
    this.number(relief, 'spawnHeight', 'Altura de zona plana', -2000, 2000, 1);
    const water = this.section('Agua y costas');
    this.boolean(water, 'waterEnabled', 'Mostrar agua');
    this.boolean(water, 'water2', 'Water2 · reflejos, refracción y flujo');
    this.select(water, 'waterMode', 'Distribución del agua', [['sea','Inundar bajo el nivel del agua'],['painted','Solo zonas pintadas']]);
    this.number(water, 'waterLevel', 'Nivel del agua', -2000, 2000, 0.5);
    this.number(water, 'shoreWidth', 'Transición de la costa', 0.1, 100, 0.5);
    this.color(water, 'waterColor', 'Color del agua');
    this.number(water, 'waterOpacity', 'Opacidad del agua', 0.05, 1, 0.05);
    this.number(water, 'waveSpeed', 'Velocidad de ondas', 0, 5, 0.1);
    this.text(water, 'El agua aparece donde el terreno está por debajo de su nivel. Puedes excavar y pintar lagos, o secar zonas con el pincel. La superficie de agua es visual.');
    const biomes = this.section('Materiales PBR y biomas');
    this.boolean(biomes, 'snowEnabled', 'Nieve automática');
    this.number(biomes, 'snowLine', 'Altura de inicio de nieve', -2000, 3000, 1);
    this.number(biomes, 'snowBlend', 'Transición de nieve', 0.1, 200, 1);
    this.number(biomes, 'snowSlope', 'Pendiente máxima de nieve', 0, 2, 0.05);
    this.number(biomes, 'rockSlope', 'Pendiente de aparición de roca', 0.05, 3, 0.05);
    this.color(biomes, 'dirtColor', 'Color de tierra');
    this.color(biomes, 'gravelColor', 'Color de grava');
    this.color(biomes, 'mudColor', 'Color de barro');
    this.color(biomes, 'vegetationColor', 'Color de vegetación');
    this.color(biomes, 'grassColor', 'Color de césped'); this.color(biomes, 'rockColor', 'Color de roca');
    this.color(biomes, 'sandColor', 'Color de arena'); this.color(biomes, 'snowColor', 'Color de nieve');
    this.text(biomes, 'La pendiente se expresa como subida / distancia horizontal. Los pinceles de bioma permiten corregir la distribución automática.');
    const nature = this.section('Elementos naturales y árboles');
    this.boolean(nature, 'foliage', 'Generar elementos naturales');
    this.select(nature, 'treeStyle', 'Árboles', [['polygon','Poligonales'],['mixed','Mezcla'],['ez','EZ-Tree']]);
    this.number(nature, 'ezRatio', 'Proporción de EZ-Tree en la mezcla', 0, 1, 0.05);
    this.number(nature, 'natureDensity', 'Densidad de elementos', 0, 2, 0.1);
    this.text(nature, 'El mapa recuerda la mezcla y la densidad de cada paisaje. El valor 0,5 reparte los árboles aproximadamente por igual. El césped se ajusta por separado.');
    const grassSec = this.section('Grama procedural');
    this.boolean(grassSec, 'grassEnabled', 'Activar grama procedural 3D');
    this.text(grassSec, 'Distribuye grama animada por todo el terreno respetando orillas, pendientes, nieve y claros naturales. Usa los pinceles "Pintar césped" o "Quitar grama" para editar zonas a mano.');
    this.text(grassSec, 'Cerca del jugador crecen hojas curvas. A media distancia se dibujan matas simplificadas. Fuera del radio solo queda la textura del suelo.');
    this.button(grassSec, 'Aplicar grama densa', () => this.patch({
      grassEnabled:true, grassSpacing:0.27, grassBladesPerPoint:24, grassClusterRadius:0.24,
      grassHeightMin:0.21, grassHeightMax:0.54, grassWidthMin:0.04, grassWidthMax:0.105,
      grassPatchContrast:0.17, grassMaxDistance:40,
    }));
    this.color(grassSec, 'grassColorA', 'Color A (Puntas)'); this.color(grassSec, 'grassColorB', 'Color B (Variación)');
    this.number(grassSec, 'grassBaseDarkness', 'Oscuridad en la base', 0, 1, 0.05);
    this.number(grassSec, 'grassColorSamples', 'Muestras de color', 2, 12, 1);
    this.number(grassSec, 'grassSpacing', 'Espaciado entre matas (m)', 0.2, 5, 0.05);
    this.number(grassSec, 'grassBladesPerPoint', 'Hojas por mata', 1, 60, 1);
    this.number(grassSec, 'grassClusterRadius', 'Radio de mata (m)', 0.05, 3, 0.05);
    this.number(grassSec, 'grassHeightMin', 'Altura mínima (m)', 0.05, 3, 0.05);
    this.number(grassSec, 'grassHeightMax', 'Altura máxima (m)', 0.05, 4, 0.05);
    this.number(grassSec, 'grassWidthMin', 'Ancho mínimo (m)', 0.01, 0.5, 0.01);
    this.number(grassSec, 'grassWidthMax', 'Ancho máximo (m)', 0.01, 0.8, 0.01);
    this.number(grassSec, 'grassWindSpeed', 'Velocidad del viento', 0, 5, 0.05);
    this.number(grassSec, 'grassWindSize', 'Tamaño de olas de viento', 0.2, 15, 0.1);
    this.number(grassSec, 'grassWindDisplacement', 'Fuerza del viento', 0, 2, 0.05);
    this.number(grassSec, 'grassUpBias', 'Inclinación vertical', 0, 5, 0.1);
    this.number(grassSec, 'grassShoreMargin', 'Margen desde la orilla (m)', -5, 50, 0.2);
    this.number(grassSec, 'grassShoreFade', 'Transición en orillas (m)', 0.1, 50, 0.2);
    this.number(grassSec, 'grassSlopeMax', 'Pendiente máxima de grama', 0.05, 3, 0.05);
    this.number(grassSec, 'grassSlopeFade', 'Transición en pendientes', 0.05, 2, 0.05);
    this.number(grassSec, 'grassSnowFade', 'Transición bajo la nieve (m)', 0.1, 50, 0.5);
    this.number(grassSec, 'grassPatchScale', 'Tamaño de claros naturales (m)', 2, 200, 1);
    this.number(grassSec, 'grassPatchContrast', 'Contraste de claros naturales', 0, 1, 0.05);
    this.number(grassSec, 'grassEdgeFade', 'Transición en bordes del mapa (m)', 0, 50, 0.5);
    this.number(grassSec, 'grassMaxDistance', 'Radio base alrededor del jugador (m)', 15, 72, 1);
    const editor = this.section('Editar terreno a mano');
    editor.parentElement!.addEventListener('toggle', () => this.draw());
    this.text(editor, 'Arrastra sobre el mapa para pintar. Cada trazo se aplica al soltar. Las coordenadas son X horizontal y Z vertical. Puedes deshacer hasta 50 cambios de esta sesión.');
    const tool = document.createElement('select'); tool.className = 'vp-select'; tool.setAttribute('aria-label', 'Pincel de terreno');
    const tools: [TerrainTool, string][] = [['biome','Pintar bioma'],['dig','Pala volumétrica'],['mountain','Crear montaña'],['lake','Crear lago'],['rect_flatten','Aplanar rectángulo'],['ramp','Rampa rectangular'],['raise','Elevar'],['lower','Excavar'],['flatten','Aplanar a una altura'],['water','Pintar agua'],['dry','Secar'],['snow','Pintar nieve'],['grass','Pintar césped'],['vegetation','Pintar vegetación'],['dirt','Pintar tierra'],['sand','Pintar arena'],['mud','Pintar barro'],['gravel','Pintar grava'],['no_grass','Quitar grama'],['rock','Pintar roca'],['natural','Restaurar bioma automático']];
    tools.forEach(([id,name]) => tool.add(new Option(name,id))); tool.value=this.tool; tool.onchange = () => selectTool(tool.value as TerrainTool); this.row(editor, 'Pincel de terreno', tool);
    const radiusInput=this.localNumber(editor, 'Radio del pincel', this.radius, 1, 500, n => {
      if (this.tool==='dig') this.shovelRadius=Math.min(64, n);
      else this.radius = n;
      radiusInput.value=String(this.brushRadius);
    },0.05);
    const selectTool = (value:TerrainTool) => {
      if(value==='biome'&&!this.settings.world.enabled)this.patch(toggleWorld(this.settings,true));
      this.tool=value;
      tool.value=value;
      radiusInput.min=String(value==='dig' ? minimumShovelRadius(this.settings) : 1);
      radiusInput.max=value==='dig' ? '64' : '500';
      radiusInput.value=String(this.brushRadius);
    };
    const strengthInput=this.localNumber(editor, 'Fuerza del pincel', this.strength, 0.1, 100, n => this.strength = n);
    const targetInput=this.localNumber(editor, 'Altura para aplanar', this.target, -2000, 2000, n => this.target = n);
    const blendInput=this.localNumber(editor, 'Transición exterior del rectángulo (m)', this.blend, 0.1, 200, n=>this.blend=n,0.5);
    const endInput=this.localNumber(editor, 'Altura final de la rampa', this.endHeight, -2000, 2000, n=>this.endHeight=n);
    this.button(editor,'Tomar altura del centro de vista',()=>{this.target=terrainSurface(this.previewField,null,this.viewX,this.viewZ).height;targetInput.value=this.target.toFixed(2);});
    this.text(editor,'Montaña usa la fuerza como altura añadida. Lago excava esa profundidad bajo el nivel de agua. Rectángulo aplana todo el interior a la altura elegida y suaviza una franja exterior. Rampa conecta la altura inicial y final siguiendo el arrastre. La selección admite hasta 2.000 m por eje.');
    const mode=document.createElement('select'); mode.className = 'vp-select';mode.style.cssText=controlStyle;
    for(const [value,label] of [['relief','Relieve sombreado'],['height','Colores por altura'],['biome','Biomas']])mode.add(new Option(label,value));
    mode.onchange=()=>{this.mapMode=mode.value;this.draw();};this.row(editor,'Vista del mapa',mode);
    const contours=document.createElement('input');contours.type='checkbox'; contours.classList.add("vp-check");contours.checked=true;contours.onchange=()=>{this.contours=contours.checked;this.draw();};this.row(editor,'Curvas de nivel cada 5 m',contours);
    this.button(editor,'Acercar mapa',()=>{this.span=Math.max(10,this.span/1.5);this.syncView();this.draw();});
    this.button(editor,'Alejar mapa',()=>{this.span=Math.min(100000,this.span*1.5);this.syncView();this.draw();});
    this.worldEditor=new TerrainWorldEditor(this.game,{
      tools,biome:()=>this.world.brush, get:()=>({tool:this.tool,radius:this.brushRadius,strength:this.strength,height:this.target,blend:this.blend,endHeight:this.endHeight}),
      set:(values)=>{
        if(this.tool==='dig'&&values.radius!==undefined) {this.shovelRadius=values.radius;selectTool('dig');return;}
        if(values.height!==undefined){this.target=values.height;targetInput.value=String(values.height);}
        if(values.tool)selectTool(values.tool);
        for(const [key,input] of [['radius',radiusInput],['strength',strengthInput],['blend',blendInput],['endHeight',endInput]] as const){if(values[key]!==undefined){this[key]=values[key];input.value=String(values[key]);}}
      },
      begin:()=>this.beginStroke(), point:(x,z,y)=>this.paintPoint(x,z,y), end:()=>this.endStroke(), cancel:()=>{this.pending=null;this.rectangleStart=null;this.draw();},
      undo:()=>this.travel(this.undo,this.redo), redo:()=>this.travel(this.redo,this.undo)
    });
    this.button(editor,'Editar mapa físico en 3D',()=>{if(!this.settings.enabled){this.status.textContent='Activa el terreno procedural para editarlo en 3D.';return;}this.worldEditor.start();});
    this.viewInputs = [
      this.localNumber(editor, 'Centro de vista X', 0, -1e6, 1e6, n => { this.viewX = n; this.draw(); }),
      this.localNumber(editor, 'Centro de vista Z', 0, -1e6, 1e6, n => { this.viewZ = n; this.draw(); }),
      this.localNumber(editor, 'Ancho de vista', this.span, 10, 100000, n => { this.span = n; this.draw(); }),
    ];
    this.button(editor, 'Encuadrar terreno', () => this.fit());
    this.button(editor, 'Centrar en jugador', () => {
      const position = this.game.character?.getPosition();
      if (position) { this.viewX = position.x; this.viewZ = position.z; this.syncView(); this.draw(); }
    });
    this.canvas.width = this.canvas.height = 256;
    this.canvas.setAttribute('aria-label', 'Mapa para esculpir terreno');
    this.canvas.style.cssText = 'width:100%;max-width:420px;aspect-ratio:1;display:block;touch-action:none;cursor:crosshair;border:2.5px solid var(--vp-ink);border-radius:var(--vp-radius-sm);box-shadow:0 3px 0 var(--vp-ink);'; editor.append(this.canvas);
    this.canvas.onpointerdown = event => {
      if (event.button !== 0 || !this.settings.enabled) return;
      event.preventDefault(); this.canvas.setPointerCapture(event.pointerId);
      this.beginStroke(); this.paint(event);
    };
    this.canvas.onpointermove = event => { this.paint(event); };
    this.canvas.onpointerup = event => {
      if (!this.pending) return;
      this.paint(event);
      if (this.canvas.hasPointerCapture(event.pointerId)) this.canvas.releasePointerCapture(event.pointerId);
      this.endStroke();
    };
    this.canvas.onpointercancel = () => { this.pending = null; this.rectangleStart=null; this.draw(); };
    this.readout.style.cssText='font-size:12px;color:var(--vp-text);margin:0';editor.append(this.readout);
    const history = document.createElement('div'); history.style.cssText = 'display:flex;gap:6px;flex-wrap:wrap;'; editor.append(history);
    this.undoButton = this.button(history, 'Deshacer terreno', () => this.travel(this.undo, this.redo));
    this.redoButton = this.button(history, 'Rehacer terreno', () => this.travel(this.redo, this.undo));
    this.button(history, 'Borrar ediciones manuales', () => this.patch({ strokes: [] }));
    const workspace = document.createElement('div');
    workspace.style.cssText = 'display:grid;grid-template-columns:repeat(auto-fit,minmax(min(100%,280px),1fr));gap:18px;align-items:start;';
    const brushControls = document.createElement('div'); brushControls.style.cssText = 'display:grid;gap:8px;';
    const preview = document.createElement('div'); preview.style.cssText = 'display:grid;gap:10px;justify-items:center;';
    for (const child of Array.from(editor.children)) {
      if (child === this.canvas || child === history || child === this.readout) preview.append(child); else brushControls.append(child);
    }
    workspace.append(brushControls,preview); editor.append(workspace);
    this.element.append(this.status); this.status.className = 'vp-field-hint'; this.status.style.margin = '0'; this.status.setAttribute('role','status');
    this.refresh(); this.fit();
  }
  private text(parent: HTMLElement, text: string) { const p = document.createElement('p'); p.className = 'vp-field-hint'; p.textContent = text; p.style.margin = '2px 0'; parent.append(p); }
  private section(name: string, open = false) {
    const details = document.createElement('details'); details.className = 'vp-card'; details.open = open; details.style.cssText = 'padding:9px 12px;background:var(--vp-panel-3);';
    const summary = document.createElement('summary'); summary.textContent = name; summary.style.cssText = 'cursor:pointer;font-family:var(--vp-font-display);font-weight:800;font-size:var(--vp-text-sm);color:var(--vp-text);list-style-position:inside;';
    const body = document.createElement('div'); body.style.cssText = 'display:grid;gap:8px;padding-top:8px;'; details.append(summary, body); this.element.append(details); return body;
  }
  private row(parent: HTMLElement, name: string, control: HTMLElement) {
    const isCheck = control instanceof HTMLInputElement && control.type === 'checkbox';
    const row = document.createElement('label');
    row.className = isCheck ? 'vp-check-row' : '';
    if (!isCheck) row.style.cssText = 'display:flex;align-items:center;justify-content:space-between;gap:10px;font-size:var(--vp-text-sm);font-weight:600;';
    const text = document.createElement('span'); text.textContent = name;
    if (isCheck) row.append(control, text);
    else row.append(text, control);
    parent.append(row); control.setAttribute('aria-label',name);
  }
  private button(parent: HTMLElement, name: string, click: () => void) {
    const button = createVpButton({ label: name, size: 'sm' });
    button.onclick = click; parent.append(button); return button;
  }
  private localNumber(parent: HTMLElement, name: string, value: number, min: number, max: number, change: (n: number) => void, step = 1) {
    const input = document.createElement('input'); input.type = 'number'; input.classList.add("vp-input"); input.min = String(min); input.max = String(max); input.step = String(step); input.value = String(value);
    input.style.cssText = controlStyle + 'width:100px;'; input.onchange = () => {
      const parsed = Number(input.value); const n = Number.isFinite(parsed) ? Math.min(max, Math.max(min, parsed)) : value;
      input.value = String(n); change(n);
    }; this.row(parent,name,input); return input;
  }
  private number(parent: HTMLElement, key: keyof TerrainSettings, name: string, min: number, max: number, step: number) {
    this.controls.set(key,this.localNumber(parent,name,Number(DEFAULT_TERRAIN[key]),min,max,n => this.patch({[key]:n}),step));
  }
  private boolean(parent: HTMLElement, key: keyof TerrainSettings, name: string) {
    const input = document.createElement('input'); input.type = 'checkbox'; input.classList.add("vp-check"); input.onchange = () => this.patch({[key]:input.checked}); this.controls.set(key,input); this.row(parent,name,input);
  }
  private select(parent: HTMLElement, key: keyof TerrainSettings, name: string, options: [string,string][]) {
    const input = document.createElement('select'); input.className = 'vp-select'; input.style.cssText = controlStyle + 'max-width:60%;'; options.forEach(([v,l]) => input.add(new Option(l,v)));
    input.onchange = () => this.patch({[key]:typeof DEFAULT_TERRAIN[key] === 'number' ? Number(input.value) : input.value}); this.controls.set(key,input); this.row(parent,name,input);
  }
  private color(parent: HTMLElement, key: keyof TerrainSettings, name: string) {
    const input = document.createElement('input'); input.type = 'color'; input.classList.add("vp-color"); input.onchange = () => this.patch({[key]:input.value}); this.controls.set(key,input); this.row(parent,name,input);
  }
  private patch(patch: Partial<TerrainSettings>) {
    const next={...this.settings,...patch};
    if(!next.world.enabled && !('world' in patch) && ('grassEnabled' in patch || 'treeStyle' in patch || 'ezRatio' in patch || 'natureDensity' in patch)) {
      const {landscapeName,treeStyle,ezRatio,natureDensity,grassEnabled}=next;
      if(landscapeName) next.natureByLandscape={...next.natureByLandscape,[landscapeName]:{treeStyle,ezRatio,natureDensity,grassEnabled}};
    }
    this.commit(next);
  }
  private commit(value: TerrainSettings) {
    this.undo.push(structuredClone(this.settings)); if (this.undo.length > 50) this.undo.shift(); this.redo = [];
    this.apply(value);
  }
  private apply(value: TerrainSettings) {
    this.settings = normalizeTerrain(value); this.fingerprint = JSON.stringify(this.settings);
    this.game.updateEnvironmentConfig({ proceduralTerrain: this.settings });
    if (this.game.networkManager?.collaborativeMode && !this.game.networkManager.editorSession) this.game.networkManager.broadcastMapSync(this.game.saveMap());
    this.refresh(true);
  }
  private travel(from: TerrainSettings[], to: TerrainSettings[]) { const value = from.pop(); if (!value) return; to.push(structuredClone(this.settings)); this.apply(value); }
  refresh(force = false) {
    const settings = normalizeTerrain(this.game.environmentConfig?.proceduralTerrain), fingerprint = JSON.stringify(settings);
    if (!force && this.fingerprint === fingerprint) { if (this.previewDirty) this.draw(); return; }
    if (this.fingerprint && this.fingerprint !== fingerprint) { this.undo = []; this.redo = []; this.pending = null; }
    this.settings = settings; this.fingerprint = fingerprint;
    this.previewField=new TerrainField(settings);
    this.world.refresh(settings);
    this.ecosystem.refresh(settings.world.enabled?{...settings,landscapeName:this.world.brush.value}:settings);
    this.preset.parentElement!.style.display=settings.world.enabled?'none':'flex';
    if(settings.landscapeName) this.preset.value=settings.landscapeName;
    const waterHint = settings.water2 && settings.waterEnabled
      ? ' La cascada nace en la orilla derecha cerca de Z = −16 m si el cauce tiene agua.' : '';
    this.landscapeHint.textContent=settings.world.enabled?'Elige el perfil que quieras editar y abre Clima y naturaleza por bioma. En Extensión puedes elegir terreno infinito.':settings.biome==='caves'
      ? 'Desde el origen, camina hacia Z negativo junto al río. Apunta la pala al techo para abrir la bóveda.'+waterHint
      : settings.biome==='jungle' ? 'Bambú, árboles y musgo acompañan el cauce.'+waterHint
      : settings.biome==='fields' ? 'Los cultivos siguen las parcelas y el camino bordea el río.'+waterHint
      : settings.biome==='coast' ? 'Desde el origen, avanza hacia X positivo para llegar al mar y hacia X negativo para subir al acantilado.'
      : '';
    this.landscapeHint.hidden=!this.landscapeHint.textContent;
    for (const [key, input] of this.controls) {
      if (input instanceof HTMLInputElement && input.type === 'checkbox') input.checked = Boolean(settings[key]);
      else input.value = String(settings[key]);
      if (key==='ezRatio') input.disabled = settings.treeStyle!=='mixed';
      if (key==='valley') input.disabled = settings.biome!=='classic';
      if (['width','depth','centerX','centerZ'].includes(key)) input.disabled = settings.mode !== 'custom';
    }
    this.undoButton.disabled = !this.undo.length; this.redoButton.disabled = !this.redo.length;
    this.status.textContent = `${settings.enabled ? 'Terreno activo' : 'Terreno desactivado'} · ${settings.strokes.length} marcas manuales guardadas`;
    this.draw();
  }
  private nextWeatherReport=0;
  reportWeather(){
    const now=performance.now();
    if(now<this.nextWeatherReport)return;
    this.nextWeatherReport=now+500;
    const weather=this.game.proceduralTerrain?.weather;
    this.ecosystem.report(weather?.current,weather?.landscape);
  }
  private fit() {
    const b = terrainBounds(this.settings,this.game.environmentConfig);
    if (b) { this.viewX = (b.minX+b.maxX)/2; this.viewZ = (b.minZ+b.maxZ)/2; this.span = Math.max(b.maxX-b.minX,b.maxZ-b.minZ)*1.1; }
    else { this.span = this.settings.chunkSize * (this.settings.viewDistance * 2 + 1); }
    this.syncView(); this.draw();
  }
  private syncView() { [this.viewX,this.viewZ,this.span].forEach((v,i) => { if (this.viewInputs[i]) this.viewInputs[i]!.value = String(Math.round(v*100)/100); }); }
  private paint(event: PointerEvent) {
    const rect = this.canvas.getBoundingClientRect();
    const x = this.viewX + ((event.clientX-rect.left)/rect.width-0.5)*this.span, z = this.viewZ + ((event.clientY-rect.top)/rect.height-0.5)*this.span;
    this.hover={x,z};
    this.readout.textContent = `X ${x.toFixed(1)} · Z ${z.toFixed(1)} · altura ${terrainSurface(this.previewField,null,x,z).height.toFixed(2)} m`;
    const regions=this.previewField.regions(x,z);
    if(regions)this.readout.textContent+=' · '+regions.map(r=>r.profile.landscapeName+' '+Math.round(r.weight*100)+'%').join(' / ');
    if(this.pending)this.paintPoint(x,z);else this.draw(true);
  }
  private beginStroke(){this.refresh();this.pending=structuredClone(this.settings);this.lastPoint=null;this.rectangleStart=null;}
  private endStroke(){const result=this.pending;this.pending=null;this.rectangleStart=null;if(result&&result.strokes.length>this.settings.strokes.length)this.commit(result);else this.draw();}
  private paintPoint(x:number,z:number,y?:number){
    if(!this.pending)return;
    const bounds = terrainBounds(this.settings,this.game.environmentConfig);
    if (bounds && (x<bounds.minX || x>bounds.maxX || z<bounds.minZ || z>bounds.maxZ)) return;
    this.hover={x,z};
    if(this.tool==='dig'){
      const radius=this.brushRadius;
      const h=y??terrainSurface(this.previewField,bounds,x,z).height;
      const a=this.lastPoint??{x,z,y:h};
      const distance=Math.hypot(x-a.x,z-a.z,h-a.y!);
      if(this.lastPoint&&distance<radius*0.4)return;
      const steps=Math.max(1,Math.ceil(distance/(radius*0.5)));
      for(let i=1;i<=steps;i++){
        const t=i/steps;
        this.pending.strokes.push({tool:'dig',x:a.x+(x-a.x)*t,z:a.z+(z-a.z)*t,height:a.y!+(h-a.y!)*t,radius,strength:1});
      }
      this.lastPoint={x,z,y:h};this.draw();return;
    }
    if(this.tool==='rect_flatten'||this.tool==='ramp'){
      this.rectangleStart??={x,z};
      x=Math.max(this.rectangleStart.x-2000,Math.min(this.rectangleStart.x+2000,x));
      z=Math.max(this.rectangleStart.z-2000,Math.min(this.rectangleStart.z+2000,z));
      this.hover={x,z};
      this.pending.strokes=this.settings.strokes.concat([{tool:this.tool,...this.rectangleStart,x2:x,z2:z,radius:1,strength:10,height:this.target,blend:this.blend,endHeight:this.endHeight}]);this.draw();return;
    }
    if(this.tool==='biome'&&!this.pending.world.enabled)return;
    if(this.tool==='lake'){this.pending.waterEnabled=true;if(!this.settings.waterEnabled)this.pending.waterMode='painted';}
    const distance = this.lastPoint ? Math.hypot(x-this.lastPoint.x,z-this.lastPoint.z) : 0;
    if (this.lastPoint && distance < this.radius*0.25) return;
    const origin = this.lastPoint || {x,z}, steps = Math.max(1,Math.ceil(distance/(this.radius*0.3)));
    for(let i=1;i<=steps;i++) this.pending!.strokes.push({tool:this.tool,...(this.tool==='biome'?{landscape:this.world.brush.value}:{}),x:origin.x+(x-origin.x)*i/steps,z:origin.z+(z-origin.z)*i/steps,radius:this.radius,strength:this.strength,height:this.tool==='lake'?this.settings.waterLevel:this.target});
    this.lastPoint = {x,z}; this.draw();
  }
  private draw(overlayOnly=false) {
    if(!overlayOnly)this.previewDirty = true;
    if (this.frame) return;
    this.frame = requestAnimationFrame(() => {
      this.frame = 0;
      if (!this.canvas.isConnected || !this.canvas.getClientRects().length) return;
      if(overlayOnly&&!this.previewDirty&&this.previewImage){const ctx=this.canvas.getContext('2d')!;ctx.putImageData(this.previewImage,0,0);this.drawOverlay(ctx,this.canvas.width);return;}
      this.previewDirty = false;
      const s = this.pending || this.settings, field = this.pending?new TerrainField(s):this.previewField, bounds = terrainBounds(s,this.game.environmentConfig);
      const ctx = this.canvas.getContext('2d')!; const size = this.canvas.width, pixels = ctx.createImageData(size,size);
      const rgb = (color: string) => [1,3,5].map(start => parseInt(color.slice(start,start+2),16));
      const palette = TERRAIN_LAYERS.map(layer=>rgb(s[`${layer}Color`]));
      const paletteRegions=Object.fromEntries(Object.keys(s.world.weights).map(k=>[k,rgb(regionColor(k))]));
      const grassA=rgb(s.grassColorA),water=rgb(s.waterColor);
      const step = this.span / size;
      const heights=new Float32Array(size*size);let low=Infinity,high=-Infinity;
      for(let j=0;j<size;j++)for(let i=0;i<size;i++){const x=this.viewX+(i/size-0.5)*this.span,z=this.viewZ+(j/size-0.5)*this.span;
        const h=field.cutsAt(x,z).some(c=>Math.hypot(c.x-x,c.z-z)<c.radius+field.spacing) ? terrainSurface(field,null,x,z).height : field.height(x,z);heights[j*size+i]=h;low=Math.min(low,h);high=Math.max(high,h);}
      for (let j=0;j<size;j++) for(let i=0;i<size;i++) {
        const x=this.viewX+(i/size-0.5)*this.span,z=this.viewZ+(j/size-0.5)*this.span,k=(j*size+i)*4;
        let color=[23,33,30];
        if (!bounds || (x>=bounds.minX&&x<=bounds.maxX&&z>=bounds.minZ&&z<=bounds.maxZ)) {
          const p=field.sample(x,z), h = heights[j*size+i]!;
          const slope = Math.hypot(heights[j*size+Math.min(size-1,i+1)]!-h,heights[Math.min(size-1,j+1)*size+i]!-h)/step;
          const weights=field.weights(x,h,z,slope,p,h<p.height-0.05?1:0);
          p.height=h;
          color=[0,1,2].map(c=>weights.reduce((v,w,i)=>v+w*palette[i]![c]!,0));
          const mix=(c:number[],a:number)=>{color=color.map((v,n)=>v+(c[n]!-v)*a);};
          if(p.regions&&this.mapMode==='biome')color=[0,1,2].map(c=>p.regions!.reduce((v,r)=>v+r.weight*paletteRegions[r.profile.landscapeName]![c]!,0));
          if(s.waterEnabled&&p.water>0.05&&h<s.waterLevel) mix(water,p.water);
          if (s.grassEnabled && !p.regions && ((i + j) & 1) === 0) {
            const gd = field.grassDensity(x, z, slope, bounds, p);
            if (gd > 0.05) mix(grassA, gd * 0.55);
          }
        }
        if(!bounds||(x>=bounds.minX&&x<=bounds.maxX&&z>=bounds.minZ&&z<=bounds.maxZ)){
          const h=heights[j*size+i]!;
          const dx=(heights[j*size+Math.min(size-1,i+1)]!-heights[j*size+Math.max(0,i-1)]!)/(2*step);
          const dz=(heights[Math.min(size-1,j+1)*size+i]!-heights[Math.max(0,j-1)*size+i]!)/(2*step);
          if(this.mapMode==='height'){const t=(h-low)/Math.max(1,high-low);color=[40+200*t,130+70*Math.sin(t*Math.PI),130-80*t];}
          if(this.mapMode!=='biome'){const shade=0.45+0.7*Math.max(0,(1+dx*0.6+dz*0.7)/Math.hypot(dx,1,dz)/1.35);color=color.map(v=>v*shade);}
          if(this.contours&&Math.abs(h/5-Math.round(h/5))*5<Math.max(0.06,Math.hypot(dx,dz)*step*0.4))color=color.map(v=>v*0.55);
        }
        pixels.data.set([...color,255],k);
      }
      ctx.putImageData(pixels,0,0);
      this.previewImage=pixels;
      this.drawOverlay(ctx,size);
    });
  }
  private drawOverlay(ctx:CanvasRenderingContext2D,size:number){
      const pixel=(x:number,z:number)=>[(x-this.viewX)/this.span*size+size/2,(z-this.viewZ)/this.span*size+size/2];
      ctx.strokeStyle='#ffdf77';ctx.lineWidth=2;
      if(this.hover){const [x,z]=pixel(this.hover.x,this.hover.z);ctx.beginPath();
        if(this.rectangleStart){const [sx,sz]=pixel(this.rectangleStart.x,this.rectangleStart.z);ctx.rect(sx,sz,x-sx,z-sz);ctx.stroke();ctx.setLineDash([4,4]);const b=this.blend/this.span*size;ctx.strokeRect(Math.min(sx,x)-b,Math.min(sz,z)-b,Math.abs(x-sx)+2*b,Math.abs(z-sz)+2*b);ctx.setLineDash([]);}
        else{ctx.arc(x,z,this.brushRadius/this.span*size,0,Math.PI*2);ctx.stroke();}
      }
      const player=this.game.character?.getPosition();if(player){const [x,z]=pixel(player.x,player.z);ctx.fillStyle='#ffb34d';ctx.beginPath();ctx.arc(x,z,4,0,Math.PI*2);ctx.fill();}
      ctx.strokeStyle='#ffffff66'; ctx.beginPath(); ctx.moveTo(size/2-5,size/2);ctx.lineTo(size/2+5,size/2);ctx.moveTo(size/2,size/2-5);ctx.lineTo(size/2,size/2+5);ctx.stroke();
  }
  dispose() { this.worldEditor?.dispose(); cancelAnimationFrame(this.frame); this.element.remove(); }
}
