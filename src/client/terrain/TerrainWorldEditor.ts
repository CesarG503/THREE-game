import * as THREE from 'three';
import type { TerrainTool } from './TerrainSettings';
interface Brush { tool:TerrainTool;radius:number;strength:number;height:number;blend:number;endHeight:number }
interface Actions {
  tools:[TerrainTool,string][];get:()=>Brush;set:(values:Partial<Brush>)=>void;
  begin:()=>void;point:(x:number,z:number)=>void;end:()=>void;cancel:()=>void;undo:()=>void;redo:()=>void;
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
  private ring=new THREE.Line(new THREE.BufferGeometry(),new THREE.LineBasicMaterial({color:0xffd65c,depthTest:false,transparent:true,opacity:0.95}));
  private readout=document.createElement('span');
  constructor(private game:any,private actions:Actions){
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
    this.game.sceneManager.scene.add(this.ring);this.ring.visible=false;
    this.game.inputManager?.clearActions?.();
    if(this.game.inputManager?.keys){this.game.inputManager.keys.attack=false;this.game.inputManager.keys.aim=false;}
    const bar=document.createElement('div');this.toolbar=bar;bar.id='terrain-world-tools';
    bar.style.cssText='position:fixed;top:12px;left:50%;transform:translateX(-50%);width:min(880px,94vw);z-index:10000;background:#10251eee;color:#e5f5eb;padding:12px;border:1px solid #669784;border-radius:10px;display:flex;gap:9px;flex-wrap:wrap;font:13px sans-serif;box-shadow:0 5px 25px #0008';
    const controlStyle='background:#203d32;color:#f2fff7;border:1px solid #69927e;border-radius:5px;padding:5px 7px;font:inherit;';
    const help=document.createElement('div');help.style.width='100%';help.textContent='Editar terreno 3D · Muévete con WASD · Clic y arrastre para editar · Suelta para aplicar · Esc para salir';bar.append(help);
    if(rectangle)help.textContent="Área de pintura · Arrastra dos esquinas en el suelo · Mínimo 25 cm · Esc para cancelar";
    const select=document.createElement('select');select.style.cssText=controlStyle;select.setAttribute('aria-label','Herramienta 3D');for(const[v,l]of this.actions.tools)select.add(new Option(l,v));select.value=this.actions.get().tool;
    select.onchange=()=>{this.cancel();this.actions.set({tool:select.value as TerrainTool});select.blur();};bar.append(select);
    for(const [key,label,min,max]of [['radius','Radio',1,500],['strength','Fuerza / profundidad',0.1,100],['height','Altura inicial',-2000,2000],['endHeight','Altura final',-2000,2000],['blend','Borde suave',0.1,200]] as const){
      const wrap=document.createElement('label');wrap.textContent=label+' ';const input=document.createElement('input');input.type='number';input.style.cssText=controlStyle+'width:65px;';input.setAttribute('aria-label',label+' 3D');input.value=String(this.actions.get()[key]);input.min=String(min);input.max=String(max);input.step='0.5';input.onchange=()=>{const v=Number(input.value);if(Number.isFinite(v)){this.cancel();this.actions.set({[key]:Math.max(min,Math.min(max,v))});}};wrap.append(input);bar.append(wrap);
    }
    const button=(label:string,action:()=>void)=>{const b=document.createElement('button');b.style.cssText=controlStyle+'cursor:pointer;';b.textContent=label;b.onclick=action;bar.append(b);};
    button('Deshacer',()=>{this.cancel();this.actions.undo();});button('Rehacer',()=>{this.cancel();this.actions.redo();});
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
      this.down=true;this.startPoint=this.hit.clone();if(!rectangle)this.actions.point(this.hit.x,this.hit.z);
    },opts);
    window.addEventListener('mouseup',event=>{if(!this.down||event.button!==0)return;event.preventDefault();event.stopImmediatePropagation();this.down=false;
      if(rectangle){
        locate(event);this.update();
        const a=this.startPoint,b=this.hit;
        this.startPoint=null;
        if(!a||!b||Math.abs(a.x-b.x)<.25||Math.abs(a.z-b.z)<.25)return;
        this.stop();rectangle(a,b);
      }else {this.actions.end();this.startPoint=null;}},opts);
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
    if(!hit){this.readout.textContent='Apunta al terreno cargado para editarlo.';return;}
    const p=hit.point,b=this.actions.get();this.readout.textContent=`X ${p.x.toFixed(1)} · Z ${p.z.toFixed(1)} · altura ${p.y.toFixed(2)} m`;
    if(this.down && !this.rectangle)this.actions.point(p.x,p.z);
    if(this.down && this.rectangle && this.startPoint)this.readout.textContent+=" · "+Math.abs(this.startPoint.x-p.x).toFixed(2)+" × "+Math.abs(this.startPoint.z-p.z).toFixed(2)+" m";
    const attr=this.ring.geometry.getAttribute('position') as THREE.BufferAttribute;
    const rectangle=this.startPoint&&(this.rectangle||b.tool==='rect_flatten'||b.tool==='ramp');
    for(let i=0;i<=128;i++){
      let x:number,z:number;
      if(rectangle){const a=this.startPoint!,t=i/128*4,side=Math.min(3,Math.floor(t)),u=t-side;const corners=[[a.x,a.z],[p.x,a.z],[p.x,p.z],[a.x,p.z],[a.x,a.z]];x=THREE.MathUtils.lerp(corners[side]![0]!,corners[side+1]![0]!,u);z=THREE.MathUtils.lerp(corners[side]![1]!,corners[side+1]![1]!,u);}
      else{x=p.x+Math.cos(i/128*Math.PI*2)*b.radius;z=p.z+Math.sin(i/128*Math.PI*2)*b.radius;}
      attr.setXYZ(i,x,(this.game.environmentConfig?.proceduralTerrain?.enabled?(terrain.surfaceHeight(x,z)??p.y):p.y)+0.12,z);
    }
    attr.needsUpdate=true;
  }
  private cancel(){if(this.down && !this.rectangle)this.actions.cancel();this.down=false;this.startPoint=null;}
  stop(){this.cancel();this.rectangle=undefined;this.active=false;this.events?.abort();this.events=null;this.toolbar?.remove();this.toolbar=null;this.ring.removeFromParent();this.game.interaction?.sync();if(document.pointerLockElement)document.exitPointerLock();}
  dispose(){this.stop();this.ring.geometry.dispose();this.ring.material.dispose();}
}
