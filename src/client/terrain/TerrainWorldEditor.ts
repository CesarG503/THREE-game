import * as THREE from 'three';
import { inspectCell } from './TerrainVolume';
import { TerrainShovel } from './TerrainShovel';
import { minimumShovelRadius, type TerrainTool } from './TerrainSettings';
interface Brush { tool:TerrainTool;radius:number;strength:number;height:number;blend:number;endHeight:number }
interface Actions {
  biome:()=>HTMLSelectElement;tools:[TerrainTool,string][];get:()=>Brush;set:(values:Partial<Brush>)=>void;
  begin:()=>void;point:(x:number,z:number,y?:number)=>void;end:()=>void;cancel:()=>void;undo:()=>void;redo:()=>void;
}
export class TerrainWorldEditor {
  active=false;
  private toolbar:HTMLDivElement|null=null;
  private events:AbortController|null=null;
  private ray=new THREE.Raycaster();
  private pointer=new THREE.Vector2();
  private hit:THREE.Vector3|null=null;
  private down=false;
  private startPoint:THREE.Vector3|null=null;
  private shovel = new TerrainShovel();
  private inspect = false;
  private cell = new THREE.Box3Helper(new THREE.Box3(),0xd9fdff);
  private corners = new THREE.Points(new THREE.BufferGeometry(),new THREE.PointsMaterial({
    vertexColors:true,depthTest:false,size:7,sizeAttenuation:false,transparent:true,
  }));
  private ring=new THREE.Line(new THREE.BufferGeometry(),new THREE.LineBasicMaterial({color:0xffd65c,depthTest:false,transparent:true,opacity:0.95}));
  private readout=document.createElement('span');
  constructor(private game:any,private actions:Actions){
    for(const key of ['position','color']) this.corners.geometry.setAttribute(key,new THREE.Float32BufferAttribute(new Float32Array(24),3));
    for (const overlay of [this.cell,this.corners]) {
      overlay.renderOrder=1001;
      overlay.frustumCulled=false;
      overlay.userData.ignorePlacementRaycast=true;
      overlay.raycast=()=>{};
    }
    const wire = this.cell.material as THREE.LineBasicMaterial;
    wire.depthTest=false; wire.transparent=true; wire.opacity=0.9;
    this.ring.geometry.setAttribute('position',new THREE.BufferAttribute(new Float32Array(129*3),3));
    this.ring.frustumCulled=false;this.ring.renderOrder=1000;this.ring.userData.ignorePlacementRaycast=true;this.ring.raycast=()=>{};
  }
  private rectangle?: (a:THREE.Vector3,b:THREE.Vector3)=>void;
  start(rectangle?:(a:THREE.Vector3,b:THREE.Vector3)=>void){
    if(this.active||this.game.gameMode!=='editor')return;
    this.rectangle=rectangle;
    this.active=true;this.events=new AbortController();
    if(this.game.constructionMenu.isVisible)this.game.constructionMenu.toggle();
    this.game.interaction?.cancelGesture();
    if(this.game.objectInspector?.isVisible)this.game.objectInspector.hide();
    if(this.game.editorExplorer?.isVisible)this.game.editorExplorer.hide();
    this.game.interaction?.sync();
    this.game.sceneManager.scene.add(this.ring,this.shovel,this.cell,this.corners);
    this.cell.visible=this.corners.visible=this.ring.visible=this.shovel.visible=false;
    this.game.inputManager?.clearActions?.();
    if(this.game.inputManager?.keys){this.game.inputManager.keys.attack=false;this.game.inputManager.keys.aim=false;}
    const bar=document.createElement('div');this.toolbar=bar;bar.id='terrain-world-tools';
    bar.style.cssText='position:fixed;top:12px;left:50%;transform:translateX(-50%);width:min(880px,94vw);z-index:10000;background:#10251eee;color:#e5f5eb;padding:12px;border:1px solid #669784;border-radius:10px;display:flex;gap:9px;flex-wrap:wrap;font:13px sans-serif;box-shadow:0 5px 25px #0008';
    const controlStyle='background:#203d32;color:#f2fff7;border:1px solid #69927e;border-radius:5px;padding:5px 7px;font:inherit;';
    const help=document.createElement('div');help.style.width='100%';help.textContent='Editar terreno 3D · Muévete con WASD · Clic y arrastre para editar · Suelta para aplicar · Esc para salir';bar.append(help);
    if(rectangle)help.textContent="Área de pintura · Arrastra dos esquinas en el suelo · Mínimo 25 cm · Esc para cancelar";
    const generalHelp = help.textContent;
    const labels: HTMLLabelElement[] = [];
    const select=document.createElement('select');select.style.cssText=controlStyle;select.setAttribute('aria-label','Herramienta 3D');for(const[v,l]of this.actions.tools)select.add(new Option(l,v));select.value=this.actions.get().tool;
    const region=document.createElement('select');region.style.cssText=controlStyle;
    region.setAttribute('aria-label','Bioma 3D');
    region.onchange=()=>{this.cancel();const target=this.actions.biome();target.value=region.value;target.dispatchEvent(new Event('change'));region.blur();};
    const syncTool = () => {
      region.hidden=select.value!=='biome';
      if(!region.hidden){
        const target=this.actions.biome();
        region.replaceChildren(...Array.from(target.options,o=>new Option(o.text,o.value)));
        region.value=target.value;
      }
      const digging = select.value === 'dig';
      help.textContent = digging ? 'Pala · Clic para cavar · Arrastra para abrir una zanja · Esc para salir' : generalHelp;
      labels.forEach((label,i) => label.hidden = (digging && i > 0)||(!region.hidden&&i>1));
      const radius = labels[0]!.querySelector('input')!;
      radius.min = digging ? String(minimumShovelRadius(this.game.proceduralTerrain.settings)) : '1';
      radius.max = digging ? '64' : '500';
      radius.step = digging ? '0.05' : '0.5';
      radius.value = String(this.actions.get().radius);
    };
    select.onchange=()=>{this.cancel();this.actions.set({tool:select.value as TerrainTool});syncTool();select.blur();};bar.append(select,region);
    for(const [key,label,min,max]of [['radius','Radio',1,500],['strength','Fuerza / profundidad',0.1,100],['height','Altura inicial',-2000,2000],['endHeight','Altura final',-2000,2000],['blend','Borde suave',0.1,200]] as const){
      const wrap=document.createElement('label');wrap.textContent=label+' ';const input=document.createElement('input');input.type='number';input.style.cssText=controlStyle+'width:65px;';input.setAttribute('aria-label',label+' 3D');input.value=String(this.actions.get()[key]);input.min=String(min);input.max=String(max);input.step='0.5';input.onchange=()=>{const v=Number(input.value);if(Number.isFinite(v)){this.cancel();this.actions.set({[key]:Math.max(Number(input.min),Math.min(Number(input.max),v))});input.value=String(this.actions.get()[key]);}};wrap.append(input);labels.push(wrap);bar.append(wrap);
    }
    syncTool();
    const button=(label:string,action:()=>void)=>{const b=document.createElement('button');b.style.cssText=controlStyle+'cursor:pointer;';b.textContent=label;b.onclick=action;bar.append(b);};
    button('Deshacer',()=>{this.cancel();this.actions.undo();});button('Rehacer',()=>{this.cancel();this.actions.redo();});
    const checkbox=document.createElement('input'), grid=document.createElement('label');
    checkbox.type='checkbox';checkbox.checked=this.inspect;
    checkbox.onchange=()=>{this.inspect=checkbox.checked;};
    grid.append(checkbox,' Ver celda 3D');bar.append(grid);
    button('Apuntar con la mira',()=>this.game.sceneManager.renderer.domElement.requestPointerLock());
    button('Volver al panel',()=>{this.stop();if(!this.game.constructionMenu.isVisible)this.game.constructionMenu.toggle();});button('Terminar',()=>this.stop());
    if(rectangle){
      bar.replaceChildren(help);
      button("Cancelar",()=>this.stop());
      if(document.pointerLockElement)document.exitPointerLock();
    }
    this.readout.style.width='100%';bar.append(this.readout);document.body.append(bar);
    const opts={capture:true,signal:this.events.signal};
    const locate=(event:MouseEvent)=>{if(document.pointerLockElement)return;const r=this.game.sceneManager.renderer.domElement.getBoundingClientRect();this.pointer.set((event.clientX-r.left)/r.width*2-1,-(event.clientY-r.top)/r.height*2+1);};
    window.addEventListener('mousemove',locate,opts);
    window.addEventListener('mousedown',event=>{
      if(event.button!==0||bar.contains(event.target as Node)||(!document.pointerLockElement&&event.target!==this.game.sceneManager.renderer.domElement))return;
      event.preventDefault();event.stopImmediatePropagation();(document.activeElement as HTMLElement)?.blur();locate(event);this.update();if(!this.hit)return;
      if(!rectangle)this.actions.begin();
      this.down=true;this.startPoint=this.hit.clone();if(!rectangle){
        if(this.actions.get().tool==='dig')this.shovel.swing();
        this.actions.point(this.hit.x,this.hit.z,this.hit.y);
      }
    },opts);
    window.addEventListener('mouseup',event=>{if(!this.down||event.button!==0)return;event.preventDefault();event.stopImmediatePropagation();this.down=false;
      if(rectangle){
        locate(event);this.update();
        const a=this.startPoint,b=this.hit;
        this.startPoint=null;
        if(!a||!b||Math.abs(a.x-b.x)<.25||Math.abs(a.z-b.z)<.25)return;
        this.stop();rectangle(a,b);
      }else {
        locate(event);this.down=true;this.update();this.down=false;
        this.actions.end();this.startPoint=null;
      }},opts);
    window.addEventListener('blur',()=>this.cancel(),opts);
  }
  update(){
    if(!this.active)return;
    if((!this.rectangle&&!this.game.environmentConfig?.proceduralTerrain?.enabled)||this.game.constructionMenu.isVisible){this.stop();return;}
    if(this.game.placementManager?.placementGhost)this.game.placementManager.placementGhost.visible=false;
    const camera=this.game.sceneManager.camera;camera.updateMatrixWorld();
    this.ray.setFromCamera(document.pointerLockElement?new THREE.Vector2():this.pointer,camera);this.ray.far=300;
    const terrain=this.game.proceduralTerrain;
    const meshes=this.game.environmentConfig?.proceduralTerrain?.enabled?[...terrain.chunks.values()].map((chunk:any)=>chunk.mesh):this.game.groundGroup.children;
    const hit=this.ray.intersectObjects(meshes,false)[0];this.hit=hit?.point??null;this.ring.visible=!!hit;
    this.shovel.visible=!!hit&&!this.rectangle&&this.actions.get().tool==='dig';
    this.cell.visible=this.corners.visible=this.inspect&&!!hit&&!this.rectangle;
    if(!hit){this.readout.textContent='Apunta al terreno cargado para editarlo.';return;}
    const p=hit.point,b=this.actions.get();this.readout.textContent=`X ${p.x.toFixed(1)} · Z ${p.z.toFixed(1)} · altura ${p.y.toFixed(2)} m`;
    if(this.cell.visible){
      const {mask,count,points}=inspectCell(terrain.field,terrain.bounds,p.x,p.y,p.z);
      const pos=this.corners.geometry.getAttribute('position'), color=this.corners.geometry.getAttribute('color');
      this.cell.box.makeEmpty();
      points.forEach((v,i)=>{
        pos.setXYZ(i,v.x,v.y,v.z);
        color.setXYZ(i,v.inside?1:0.08,v.inside?0.49:0.93,v.inside?0.08:1);
        this.cell.box.expandByPoint(new THREE.Vector3(v.x,v.y,v.z));
      });
      pos.needsUpdate=color.needsUpdate=true;
      this.readout.textContent+=` · Caso ${mask} / 255 · ${count} triángulos · Naranja sólido · Celeste aire`;
    }
    if(this.shovel.visible) this.shovel.aim(p,camera,b.radius);
    if(this.down && !this.rectangle)this.actions.point(p.x,p.z,p.y);
    if(this.down && this.rectangle && this.startPoint)this.readout.textContent+=" · "+Math.abs(this.startPoint.x-p.x).toFixed(2)+" × "+Math.abs(this.startPoint.z-p.z).toFixed(2)+" m";
    const attr=this.ring.geometry.getAttribute('position') as THREE.BufferAttribute;
    const rectangle=this.startPoint&&(this.rectangle||b.tool==='rect_flatten'||b.tool==='ramp');
    const normal = hit.face?.normal ?? new THREE.Vector3(0,1,0);
    const tangent = new THREE.Vector3().crossVectors(normal,Math.abs(normal.y)>0.9 ? new THREE.Vector3(1,0,0) : new THREE.Vector3(0,1,0)).normalize();
    const across = new THREE.Vector3().crossVectors(normal,tangent);
    const cursor = new THREE.Vector3();
    for(let i=0;i<=128;i++){
      if(this.shovel.visible){
        const angle=i*Math.PI/64;
        cursor.copy(p).addScaledVector(tangent,b.radius*Math.cos(angle)).addScaledVector(across,b.radius*Math.sin(angle));
        attr.setXYZ(i,cursor.x,cursor.y,cursor.z);
        continue;
      }
      let x:number,z:number;
      if(rectangle){const a=this.startPoint!,t=i/128*4,side=Math.min(3,Math.floor(t)),u=t-side;const corners=[[a.x,a.z],[p.x,a.z],[p.x,p.z],[a.x,p.z],[a.x,a.z]];x=THREE.MathUtils.lerp(corners[side]![0]!,corners[side+1]![0]!,u);z=THREE.MathUtils.lerp(corners[side]![1]!,corners[side+1]![1]!,u);}
      else{x=p.x+Math.cos(i/128*Math.PI*2)*b.radius;z=p.z+Math.sin(i/128*Math.PI*2)*b.radius;}
      attr.setXYZ(i,x,(this.game.environmentConfig?.proceduralTerrain?.enabled?(terrain.surfaceHeight(x,z)??p.y):p.y)+0.12,z);
    }
    attr.needsUpdate=true;
  }
  private cancel(){if(this.down && !this.rectangle)this.actions.cancel();this.down=false;this.startPoint=null;}
  stop(){this.cancel();this.rectangle=undefined;this.active=false;this.events?.abort();this.events=null;this.toolbar?.remove();this.toolbar=null;this.ring.removeFromParent();this.shovel.removeFromParent();this.cell.removeFromParent();this.corners.removeFromParent();this.game.interaction?.sync();if(document.pointerLockElement)document.exitPointerLock();}
  dispose(){this.stop();this.shovel.dispose();this.cell.dispose();this.corners.geometry.dispose();this.corners.material.dispose();this.ring.geometry.dispose();this.ring.material.dispose();}
}
