import { test, expect } from '@playwright/test';
import { mkdir, readFile, writeFile } from 'node:fs/promises';

const html = `<!doctype html><html><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"></head><body style="margin:0;background:#090b0e"><div id="studio" style="height:100vh"></div>
<script type="module">
import { DeathScreenEditor } from '/src/client/ui/DeathScreenEditor.ts';
import { createDefaultExperienceModes } from '/src/client/types/experienceMode.types.ts';
import { playMotionTracks } from '/src/client/ui/studio/MotionTimeline.ts';
import { validateMotionJson } from '/src/client/ui/studio/ViperMotion.ts';
const mode = createDefaultExperienceModes().modes[0];
mode.deathScreen.elements = [{ id:'reactor-ring', name:'Reactor Ring', type:'vector', x:50, y:50, width:70, height:70, style:{} }];
const stored=localStorage.getItem('geometry-lab-mode');
mode.deathScreen.motion = stored ? JSON.parse(stored).motion : { schemaVersion:2, name:'Geometry Lab QA', compatibleTypes:['death'], durationMs:4000, layers:[{ id:'reactor-ring', type:'vector', x:50, y:50, width:70, height:70, viewBox:[0,0,100,100], shapes:[{ id:'tooth', kind:'rect', x:45, y:3, width:10, height:14, fill:'#38e8ff' }] }], timeline:[] };
window.editor = new DeathScreenEditor({ mode, onSync:()=>{}, onPersist:async()=>{localStorage.setItem('geometry-lab-mode',JSON.stringify({motion:mode.deathScreen.motion})); return {version:2};} });
window.playMotionTracks = playMotionTracks;
window.validateMotionJson = validateMotionJson;
window.editor.render(document.querySelector('#studio'));
window.editor.selectElement('reactor-ring');
window.ready = true;
</script></body></html>`;

test('Geometry Lab en Studio: distribución enlazada persiste, refleja cambios del maestro y admite undo', async ({ page }) => {
  const errors: string[] = [];
  // The editor shell keeps polling the absent game WebSocket in this isolated Studio fixture.
  page.on('console', msg => { if (msg.type() === 'error' && !/WebSocket connection|\[vite\] failed to connect to websocket|Failed to send error to Vite server/.test(msg.text())) errors.push(msg.text()); });
  page.on('pageerror', e => errors.push(e.message));
  await page.route('**/geometry-lab-e2e', route => route.fulfill({ contentType:'text/html', body:html }));
  await page.goto('/geometry-lab-e2e');
  await page.waitForFunction(() => (window as any).ready);
  await page.evaluate(() => (window as any).editor.openRepeatLayerPopover(document.querySelector('#studio')!, 'reactor-ring'));
  await page.getByLabel('Disposición').selectOption('radial-generator');
  await page.getByLabel('Copias').fill('12');
  await page.getByLabel('Radio (unidades SVG)').fill('30');
  await page.getByLabel('Ángulo inicial').fill('-90');
  await page.getByLabel('Extensión angular').fill('360');
  await page.getByLabel('Escala inicial').fill('0.8');
  await page.getByLabel('Escala progresiva final').fill('0.65');
  await page.getByLabel('Rotación progresiva final').fill('40');
  await page.getByLabel('Desfase colectivo (°)').fill('15');
  await page.getByLabel('Orientación de instancias').selectOption('tangent');
  await page.getByRole('button', { name:'Crear estructura' }).scrollIntoViewIfNeeded();
  await page.getByRole('button', { name:'Crear estructura' }).click();
  await expect.poll(() => page.evaluate(() => (window as any).editor.getV2Motion().layers[0].geometry?.count)).toBe(12);
  await expect.poll(() => page.evaluate(() => (window as any).editor.getV2Motion().layers[0].geometry?.phase)).toBe(15);
  await expect.poll(() => page.evaluate(() => (window as any).editor.getV2Motion().layers[0].geometry?.orientation)).toBe('tangent');
  await expect.poll(() => page.locator('#studio svg[data-vm-vector] use[data-vm-instance]').count()).toBe(12);
  const linked = await page.evaluate(() => {
    const ed=(window as any).editor, layer=ed.getV2Motion().layers[0];
    layer.shapes[0].width=24; ed.render(document.querySelector('#studio'));
    return { count:document.querySelectorAll('#studio svg[data-vm-vector] use[data-vm-instance]').length,
      masterWidth:document.querySelector('#studio svg[data-vm-vector] [data-vm-shape="tooth"]')?.getAttribute('width'),
      instanceCount:layer.geometry.count };
  });
  expect(linked).toMatchObject({ count:12, masterWidth:'24', instanceCount:12 });
  const transformBeforeTimeline = await page.locator('#studio svg[data-vm-vector] use[data-vm-instance]').first().getAttribute('transform');
  await page.evaluate(() => {
    const ed=(window as any).editor;
    const root=document.querySelector('[data-element-id="reactor-ring"]')!;
    (window as any).playMotionTracks((id:string)=>id==='reactor-ring'?root:undefined,
      [{ target:'reactor-ring', at:0, duration:800, properties:{ radialRadius:[30,60] } }],
      { composition:ed.getV2Motion() });
  });
  await expect.poll(() => page.locator('#studio svg[data-vm-vector] use[data-vm-instance]').first().getAttribute('transform')).not.toBe(transformBeforeTimeline);

  await page.evaluate(() => { const ed=(window as any).editor; ed.isAdvancedMode=true; ed.selectElement('reactor-ring'); });
  await page.getByRole('button', { name:'Crear geometría 3D' }).click();
  await page.getByLabel('Primitiva').selectOption('sphere');
  await page.getByRole('spinbutton', { name:'Cantidad' }).fill('18');
  await page.getByRole('spinbutton', { name:'Cantidad' }).press('Tab');
  await expect.poll(() => page.evaluate(() => (window as any).editor.getV2Motion().layers[0].spatial?.instances.count)).toBe(18);
  await expect.poll(() => page.evaluate(() => (window as any).editor.getV2Motion().layers[0].spatial?.primitive)).toBe('sphere');
  await mkdir('work/viper-motion-1.1',{recursive:true});
  await page.screenshot({ path: 'work/viper-motion-1.1/geometry-lab-studio.png', fullPage: true });
  await page.getByRole('button', { name:'Previsualizar 3D' }).scrollIntoViewIfNeeded();
  await page.screenshot({ path: 'work/viper-motion-1.1/spatial-studio-editor.png', fullPage: true });
  await page.getByRole('button', { name:'Previsualizar 3D' }).click();
  const spatialDialog=page.getByRole('dialog', { name:'Vista previa espacial de Viper Motion' });
  await expect(spatialDialog).toBeVisible();
  await expect(spatialDialog.locator('canvas')).toHaveCount(1);
  await page.screenshot({ path: 'work/viper-motion-1.1/spatial-studio-preview.png', fullPage: true });
  await spatialDialog.getByRole('button', { name:'Reiniciar' }).click();
  await spatialDialog.getByRole('button', { name:'Cerrar' }).click();
  await expect(spatialDialog).toHaveCount(0);
  await page.evaluate(() => (window as any).editor.saveToMap());
  await expect.poll(() => page.evaluate(() => JSON.parse(localStorage.getItem('geometry-lab-mode')||'{}').motion?.layers?.[0]?.spatial?.instances?.count)).toBe(18);
  await page.reload();
  await page.waitForFunction(() => (window as any).ready);
  await expect.poll(() => page.evaluate(() => (window as any).editor.getV2Motion().layers[0].spatial?.instances?.count)).toBe(18);

  await mkdir('work/viper-motion-1.1',{recursive:true});
  await page.screenshot({ path: 'work/viper-motion-1.1/geometry-lab-studio.png', fullPage: true });
  await page.evaluate(() => (window as any).editor.openRepeatLayerPopover(document.querySelector('#studio')!, 'reactor-ring'));
  await page.getByLabel('Disposición').selectOption('radial-generator');
  await page.getByLabel('Copias').fill('10');
  await page.getByRole('button', { name:/Crear estructura|Actualizar estructura/ }).scrollIntoViewIfNeeded();
  await page.getByRole('button', { name:/Crear estructura|Actualizar estructura/ }).click();
  await page.getByRole('button', { name:'Deshacer' }).click();
  await expect.poll(() => page.evaluate(() => (window as any).editor.getV2Motion().layers[0].geometry?.count)).toBe(12);
  await page.evaluate(() => {
    const ed=(window as any).editor, motion=ed.getV2Motion(); ed.isAdvancedMode=true;
    motion.timeline=[{target:'reactor-ring',at:0,duration:900,properties:{radialInstanceRotation:[0,120]},stagger:{each:24,from:'center',pattern:'wave',wave:{amplitude:180,frequency:1}}}];
    ed.selectMotionTrack(0);
  });
  expect(errors).toEqual([]);
});

test('Kinetic Reactor: JSON válido y renderer de runtime con sus anillos enlazados', async ({ page }) => {
  const composition = JSON.parse(await readFile(new URL('../../examples/viper-motion/kinetic-reactor.json', import.meta.url), 'utf8'));
  const html = `<!doctype html><html><head><meta charset="utf-8"></head><body style="margin:0;background:#02060b"><div id="stage" style="position:relative;width:100vw;height:100vh"></div>
  <script type="module">
  import { createMotionRenderer } from '/src/client/ui/studio/MotionCompositionRenderer.ts';
  import { getRadialInstances, setMotionRadialValues } from '/src/client/ui/studio/MotionVector.ts';
  window.startReactor = (composition) => { const renderer=createMotionRenderer(composition,{context:'death',mode:'preview',scopeId:'kinetic-reactor'}); document.querySelector('#stage').appendChild(renderer.element); renderer.start(); renderer.preview.seek(0); window.radialTransformAtZero=document.querySelector('#kinetic-reactor use[data-vm-instance]')?.getAttribute('transform'); renderer.preview.seek(2300); return renderer; };
  window.showReactorLive = (composition) => { const renderer=createMotionRenderer(composition,{context:'death',mode:'live',scopeId:'kinetic-reactor-live'}); document.querySelector('#stage').appendChild(renderer.element); renderer.start(); return renderer; };
  window.benchmarkRadialUpdates = () => {
    const original=document.querySelector('#kinetic-reactor [data-element-id="reactor-outer"]');
    const legacyRoot=original.cloneNode(true), optimizedRoot=original.cloneNode(true);
    const sandbox=document.createElement('div');sandbox.style.cssText='position:absolute;left:-10000px;top:0';sandbox.append(legacyRoot,optimizedRoot);document.body.appendChild(sandbox);
    const legacyGroup=legacyRoot.querySelector('g[data-vm-radial]');
    const updateLegacy=(property,value)=>{
      const svg=legacyGroup.closest('svg[data-vm-vector]');let base=JSON.parse(legacyGroup.dataset.vmRadialSpec||'null');
      const animated=JSON.parse(legacyGroup.dataset.vmRadialValues||'{}');animated[property]=value;legacyGroup.dataset.vmRadialValues=JSON.stringify(animated);
      const live={...base};if(animated.radialRadius!==undefined)live.radius=animated.radialRadius;if(animated.radialPhase!==undefined)live.phase=animated.radialPhase;
      const parts=(svg.getAttribute('viewBox')||'0 0 100 100').trim().split(/[ ,]+/).map(Number),vb=parts.length===4?parts:[0,0,100,100];
      const instances=getRadialInstances(live,vb),mix=animated.radialOrientation===undefined?0:animated.radialOrientation/360,cx=vb[0]+vb[2]/2,cy=vb[1]+vb[3]/2;
      for(const use of Array.from(legacyGroup.querySelectorAll('use[data-vm-instance]'))){const i=Number(use.dataset.vmInstance),v=instances[i];if(!v)continue;const turn=animated.radialOrientation===undefined?0:v.angle*mix,scale=v.scale*(animated.radialScale??1);use.setAttribute('transform','translate('+v.x+' '+v.y+') rotate('+(v.rotation+turn+(animated.radialRotation??0))+') scale('+scale+') translate('+(-cx)+' '+(-cy)+')')}
    };
    const frames=120, keys=['radialRadius','radialRotation','radialScale','radialPhase'];let t=performance.now();
    for(let i=0;i<frames;i++)for(const key of keys)updateLegacy(key,key==='radialRadius'?24+i%20:key==='radialRotation'?i*3:key==='radialScale'?0.8+(i%10)/50:i%360);
    const legacyMs=performance.now()-t,patch={radialRadius:24+(frames-1)%20,radialRotation:(frames-1)*3,radialScale:0.8+((frames-1)%10)/50,radialPhase:(frames-1)%360};
    t=performance.now();for(let i=0;i<frames;i++)setMotionRadialValues(optimizedRoot,{radialRadius:24+i%20,radialRotation:i*3,radialScale:0.8+(i%10)/50,radialPhase:i%360});
    const optimizedMs=performance.now()-t;
    const output={frames,instances:legacyGroup.querySelectorAll('use[data-vm-instance]').length,legacyMs:Number(legacyMs.toFixed(3)),optimizedMs:Number(optimizedMs.toFixed(3)),sameTransform:legacyRoot.querySelector('use[data-vm-instance]').getAttribute('transform')===optimizedRoot.querySelector('use[data-vm-instance]').getAttribute('transform'),patch};sandbox.remove();return output;
  };
  </script></body></html>`;
  const errors: string[] = [];
  page.on('pageerror', e => errors.push(e.message));
  await page.route('**/kinetic-reactor-e2e', route => route.fulfill({ contentType:'text/html', body:html }));
  await page.goto('/kinetic-reactor-e2e');
  await page.waitForFunction(() => Boolean((window as any).startReactor));
  const result = await page.evaluate((comp) => {
    (window as any).renderer=(window as any).startReactor(comp);
    return { radialLayers:document.querySelectorAll('#kinetic-reactor g[data-vm-radial]').length,
      repeatedParts:document.querySelectorAll('#kinetic-reactor use[data-vm-instance]').length,
      mastersInDefs:document.querySelectorAll('#kinetic-reactor defs [data-vm-shape]').length,
      radialTimelineApplied:Array.from(document.querySelectorAll<SVGGElement>('#kinetic-reactor g[data-vm-radial]')).every(group=>Boolean(group.querySelector('use[data-vm-instance]')?.getAttribute('transform'))),
      firstRadialTransform:document.querySelector('#kinetic-reactor use[data-vm-instance]')?.getAttribute('transform'),
      firstRadialTransformAtZero:(window as any).radialTransformAtZero,
      previewTime:(window as any).renderer.preview.time };
  }, composition);
  expect(result).toMatchObject({ radialLayers:3, repeatedParts:104, mastersInDefs:5, radialTimelineApplied:true, previewTime:2300 });
  expect(result.firstRadialTransform).toContain('translate(-50 -50)');
  expect(result.firstRadialTransform).not.toBe(result.firstRadialTransformAtZero);
  const benchmark=await page.evaluate(()=> (window as any).benchmarkRadialUpdates());
  await mkdir('work/viper-motion-1.1',{recursive:true});
  await writeFile(new URL('../../work/viper-motion-1.1/radial-update-benchmark.json',import.meta.url),JSON.stringify({capturedAt:'2026-12-12',browser:'Chromium headless + SwiftShader',...benchmark},null,2));
  expect(benchmark.sameTransform).toBe(true);
  console.log(`[radial benchmark] 120 frames × ${benchmark.instances} instances: before ${benchmark.legacyMs} ms; after ${benchmark.optimizedMs} ms`);
  await page.evaluate(comp=>{(window as any).renderer.element.style.visibility='hidden';(window as any).live=(window as any).showReactorLive(comp);},composition);
  await page.waitForTimeout(2300);
  await mkdir('work/viper-motion-1.1',{recursive:true});
  await page.screenshot({ path:'work/viper-motion-1.1/kinetic-reactor-runtime.png', fullPage:true });
  expect(errors).toEqual([]);
});

test('Coreografía radial: una sola pista crea una onda de rotación escalonada por instancia', async ({ page }) => {
  const composition = JSON.parse(await readFile(new URL('../../examples/viper-motion/kinetic-reactor.json', import.meta.url), 'utf8'));
  composition.durationMs = 3000;
  composition.timeline = [{ name:'Instance wave', target:'reactor-outer', at:0, duration:1000, ease:'linear',
    properties:{ radialInstanceRotation:[0,300] },
    stagger:{ each:30, from:'first', pattern:'wave', wave:{ amplitude:300, frequency:1 } } }];
  const html = `<!doctype html><html><head><meta charset="utf-8"></head><body><div id="stage"></div>
  <script type="module">import{createMotionRenderer}from'/src/client/ui/studio/MotionCompositionRenderer.ts';window.make=(composition)=>{const renderer=createMotionRenderer(composition,{context:'death',mode:'preview',scopeId:'instance-wave'});document.querySelector('#stage').appendChild(renderer.element);renderer.start();window.renderer=renderer;return renderer}</script></body></html>`;
  const errors: string[] = [];
  page.on('pageerror', error => errors.push(error.message));
  await page.route('**/instance-choreography-e2e', route => route.fulfill({ contentType:'text/html', body:html }));
  await page.goto('/instance-choreography-e2e');
  await page.waitForFunction(() => Boolean((window as any).make));
  const result = await page.evaluate(comp => {
    const renderer=(window as any).make(comp), uses=Array.from(document.querySelectorAll<SVGUseElement>('#instance-wave [data-element-id="reactor-outer"] use[data-vm-instance]'));
    const instanceUse=(index:number)=>uses.find(use=>Number(use.dataset.vmInstance)===index)!;
    const angle=(use:SVGUseElement)=>Number(/rotate\(([-\d.]+)/.exec(use.getAttribute('transform')||'')?.[1]||0);
    renderer.preview.seek(0); const zero=[angle(instanceUse(0)),angle(instanceUse(12))];
    renderer.preview.seek(500); const half=[angle(instanceUse(0)),angle(instanceUse(12))];
    return { zero, half, deltas:[half[0]!-zero[0]!,half[1]!-zero[1]!], count:new Set(uses.map(use=>use.dataset.vmInstance)).size };
  }, composition);
  expect(result.count).toBe(24);
  expect(Math.abs(result.deltas[0]!-result.deltas[1]!)).toBeGreaterThan(30);
  expect(errors).toEqual([]);
});

test('Spatial Motion: prototipo Three.js se enlaza al timeline común y libera sus recursos', async ({ page }) => {
  const composition = JSON.parse(await readFile(new URL('../../examples/viper-motion/spatial-studio-study.json', import.meta.url), 'utf8'));
  const html = `<!doctype html><html><head><meta charset="utf-8"><style>body{margin:0;background:#050a10}#spatial{position:absolute;left:50%;top:50%;transform:translate(-50%,-50%);width:640px;height:360px;border:1px solid #1a4858}</style></head><body><div id="stage"></div><div id="spatial"></div>
  <script type="module">
    import{createMotionRenderer}from'/src/client/ui/studio/MotionCompositionRenderer.ts';
    import{attachSpatialMotionPrototype}from'/src/client/ui/studio/SpatialMotionPrototype.ts';
    window.counters={renders:0,disposed:false,instanceCount:0};
    const extend=(timeline,composition,phases,createRenderer)=>{const layer=composition.layers.find(item=>item.spatial);return attachSpatialMotionPrototype(document.querySelector('#spatial'),timeline,{createRenderer,config:layer?.spatial,layerId:layer?.id,composition,tracks:composition.timeline.filter(track=>track.target===layer?.id),phases})};
    window.make=(composition)=>createMotionRenderer(composition,{context:'death',mode:'preview',scopeId:'spatial-prototype',previewTimelineExtension:(timeline,live,phases)=>extend(timeline,live,phases,()=>({setSize(){},render(scene){window.counters.renders++;scene.traverse(object=>{if(object.isInstancedMesh)window.counters.instanceCount=object.count})},dispose(){window.counters.disposed=true}}))});
    window.makeReal=(composition)=>createMotionRenderer(composition,{context:'death',mode:'preview',scopeId:'spatial-webgl',previewTimelineExtension:(timeline,live,phases)=>extend(timeline,live,phases)});
  </script></body></html>`;
  const errors: string[] = [];
  page.on('pageerror', error => errors.push(error.message));
  await page.route('**/spatial-motion-e2e', route => route.fulfill({ contentType:'text/html', body:html }));
  await page.goto('/spatial-motion-e2e');
  await page.waitForFunction(() => Boolean((window as any).make));
  const result=await page.evaluate(comp=>{
    const renderer=(window as any).make(comp);document.querySelector('#stage')!.appendChild(renderer.element);renderer.start();
    const before=(window as any).counters.renders;renderer.preview.pause();renderer.preview.seek(600);
    const afterSeek=(window as any).counters.renders;renderer.preview.restart();renderer.preview.pause();renderer.preview.seek(0);
    const time=renderer.preview.time;renderer.dispose();
    return {...(window as any).counters,renderDelta:afterSeek-before,time,hostChildren:document.querySelector('#spatial')!.childElementCount};
  },composition);
  expect(result.instanceCount).toBe(24);
  expect(result.renderDelta).toBeGreaterThan(0);
  expect(result.time).toBe(0);
  expect(result.disposed).toBe(true);
  expect(result.hostChildren).toBe(0);
  expect(errors).toEqual([]);
  const real=await page.evaluate(comp=>{
    const renderer=(window as any).makeReal(comp);(window as any).liveSpatial=renderer;document.querySelector('#stage')!.appendChild(renderer.element);renderer.start();renderer.element.style.visibility='hidden';renderer.preview.seek(500);
    const canvas=document.querySelector('#spatial canvas') as HTMLCanvasElement;
    const output={canvas:Boolean(canvas),width:canvas?.width||0,height:canvas?.height||0};
    return output;
  },composition);
  expect(real).toMatchObject({canvas:true,width:640,height:360});
  await mkdir('work/viper-motion-1.1',{recursive:true});
  for (const [name,time] of [['0ms',0],['2000ms',2000],['8000ms',8000]] as const) {
    await page.evaluate(value=>{(window as any).liveSpatial.preview.seek(value)},time);
    await page.screenshot({path:`work/viper-motion-1.1/spatial-studio-${name}.png`,fullPage:true});
  }
  const realDisposed=await page.evaluate(() => { (window as any).liveSpatial.dispose(); return document.querySelector('#spatial')!.childElementCount === 0; });
  expect(realDisposed).toBe(true);
});

test('Spatial Motion: parámetros en vivo conservan los targets del timeline y la cámara del juego aislada', async ({ page }) => {
  const composition = JSON.parse(await readFile(new URL('../../examples/viper-motion/kinetic-reactor.json', import.meta.url), 'utf8'));
  const html = `<!doctype html><html><body><div id="spatial" style="width:640px;height:360px"></div><script type="module">
    import {createMotionRenderer} from '/src/client/ui/studio/MotionCompositionRenderer.ts';
    import {attachSpatialMotionPrototype,DEFAULT_SPATIAL_MOTION_LAYER} from '/src/client/ui/studio/SpatialMotionPrototype.ts';
    window.result={};
    window.make=(source)=>{
      const comp=structuredClone(source), layer=comp.layers.find(item=>item.id==='reactor-outer');
      layer.spatial=structuredClone(DEFAULT_SPATIAL_MOTION_LAYER);
      comp.timeline.push({target:layer.id,at:0,duration:1000,phase:'ambient',properties:{spatialRotationY:[0,180],spatialRadius:[2.45,3.4],spatialInstanceOffset:[0,0.4]},stagger:{each:20,from:'center',seed:11}});
      return createMotionRenderer(comp,{context:'death',mode:'preview',previewTimelineExtension:(timeline,live,phases)=>{
        const ext=attachSpatialMotionPrototype(document.querySelector('#spatial'),timeline,{config:live.layers.find(item=>item.id==='reactor-outer').spatial,layerId:'reactor-outer',composition:live,tracks:live.timeline.filter(track=>track.target==='reactor-outer'),phases,
          createRenderer:()=>({setSize(){},render(scene,camera){const mesh=scene.children.flatMap(x=>x.children||[]).find(x=>x.isInstancedMesh);window.result.count=mesh?.count;window.result.geometry=mesh?.geometry.type;window.result.camera=camera.position.toArray()},dispose(){window.result.disposed=true}})});
        window.result.updateConfig=ext.updateConfig;window.result.updateCamera=ext.updateCamera;return ext;
      }});
    };
  </script></body></html>`;
  const errors: string[] = [];
  page.on('pageerror', error => errors.push(error.message));
  await page.route('**/spatial-update-e2e', route => route.fulfill({ contentType:'text/html', body:html }));
  await page.goto('/spatial-update-e2e');
  await page.waitForFunction(() => Boolean((window as any).make));
  const result = await page.evaluate(comp => {
    const renderer=(window as any).make(comp);renderer.start();renderer.preview.pause();renderer.preview.seek(300);
    (window as any).result.updateConfig({primitive:'sphere',dimensions:[0.8,0.8,0.8],position:[1,2,3],rotation:[0,0,0],scale:[1,1,1],instances:{count:64,radius:3,distribution:'helix',staggerMs:42,seed:19},material:'amber',lighting:'warm'});
    (window as any).result.updateCamera(90,22);renderer.preview.seek(700);renderer.dispose();
    return {...(window as any).result};
  }, composition);
  expect(result.count).toBe(64);
  expect(result.geometry).toBe('SphereGeometry');
  expect(result.camera[0]).toBeGreaterThan(0);
  expect(result.disposed).toBe(true);
  expect(errors).toEqual([]);
});

test('Referencias Viper Motion: captura histórica visual y temporal reproducible', async ({ page }) => {
  const names=['viper-core','digital-collapse','tactical-override'];
  const compositions=await Promise.all(names.map(async name=>JSON.parse(await readFile(new URL(`../../examples/viper-motion/${name}.json`,import.meta.url),'utf8'))));
  const html=`<!doctype html><html><head><meta charset="utf-8"></head><body style="margin:0;background:#02050a"><div id="baseline" style="position:relative;width:100vw;height:100vh;display:grid;grid-template-columns:repeat(3,1fr)"></div>
  <script type="module">import{createMotionRenderer}from'/src/client/ui/studio/MotionCompositionRenderer.ts';window.renderBaseline=(all)=>all.forEach((composition,index)=>{const cell=document.createElement('div');cell.style.cssText='position:relative;overflow:hidden;border-right:1px solid #263441';document.querySelector('#baseline').appendChild(cell);const renderer=createMotionRenderer(composition,{context:'death',mode:'poster',scopeId:'baseline-'+index});cell.appendChild(renderer.element);renderer.start()})</script></body></html>`;
  const errors:string[]=[];
  page.on('pageerror',e=>errors.push(e.message));
  await page.route('**/motion-baseline-e2e',route=>route.fulfill({contentType:'text/html',body:html}));
  await page.goto('/motion-baseline-e2e');
  await page.waitForFunction(()=>Boolean((window as any).renderBaseline));
  await page.evaluate(all=>(window as any).renderBaseline(all),compositions);
  const manifest=compositions.map((composition,i)=>({name:composition.name,file:`examples/viper-motion/${names[i]}.json`,durationMs:composition.durationMs,layers:composition.layers.length,tracks:composition.timeline.length,
    entranceMs:Math.max(0,...composition.timeline.filter((t:any)=>(t.phase??'enter')==='enter').map((t:any)=>typeof t.at==='number'?t.at+t.duration:0)),ambientTracks:composition.timeline.filter((t:any)=>t.phase==='ambient').length,exitTracks:composition.timeline.filter((t:any)=>t.phase==='exit').length}));
  await mkdir('work/viper-motion-1.1',{recursive:true});
  await page.screenshot({path:'work/viper-motion-1.1/historical-visual-baseline.png',fullPage:true});
  await writeFile(new URL('../../work/viper-motion-1.1/historical-visual-baseline.json',import.meta.url),JSON.stringify({capturedAt:'2026-12-12',viewport:{width:1280,height:800},mode:'poster (composición al final de entrada)',references:manifest},null,2));
  expect(await page.locator('.viper-motion-root').count()).toBe(3);
  expect(errors).toEqual([]);
});
