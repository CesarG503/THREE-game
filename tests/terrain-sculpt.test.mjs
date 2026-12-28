import test from 'node:test';
import assert from 'node:assert/strict';
import { createServer } from 'vite';

test('terrain sculpt preserves plateaus, smooth edges, ramps and lakes through serialization', async () => {
  const server = await createServer({ server: { middlewareMode: true }, appType: 'custom', logLevel: 'error' });
  try {
    const { normalizeTerrain } = await server.ssrLoadModule('/src/client/terrain/TerrainSettings.ts');
    const { TerrainField } = await server.ssrLoadModule('/src/client/terrain/TerrainField.ts');
    const field = (tool, extra = {}) => new TerrainField(normalizeTerrain(JSON.parse(JSON.stringify({
      height: 0, baseHeight: 20, spawnPlateau: 0, waterMode: 'painted',
      strokes: [{ tool, x: -10, z: -10, x2: 10, z2: 10, height: 5, endHeight: 15, radius: 10, strength: 4, blend: 8, ...extra }]
    }))));
    const extreme = normalizeTerrain({strokes:[{tool:'rect_flatten',x:1e30,z:-1e30,x2:1e30,z2:-1e30,height:5,radius:1,strength:1}]}).strokes[0];
    assert.equal(extreme.x2, extreme.x);
    assert.equal(extreme.z2, extreme.z);
    const rectangle = field('rect_flatten');
    for (const [x, z] of [[0, 0], [-10, -10], [10, 10], [10, -10]]) assert.equal(rectangle.height(x, z), 5);
    assert.equal(rectangle.height(18, 0), 20);
    assert.equal(rectangle.height(14, 0), 12.5);
    assert.ok(Math.abs(rectangle.height(10.001, 0) - 5) < 0.001);
    assert.equal(field('rect_flatten', { x: 10, z: 10, x2: -10, z2: -10 }).height(0, 0), 5);
    const ramp = field('ramp');
    assert.equal(ramp.height(-10, -10), 5);
    assert.equal(ramp.height(0, 0), 10);
    assert.equal(ramp.height(10, 10), 15);
    const lake = field('lake', { x: 0, z: 0, height: 0 });
    assert.equal(lake.sample(0, 0).height, -4);
    assert.equal(lake.sample(0, 0).water, 1);
    assert.equal(lake.sample(12, 0).water, 0);
    const mountain = field('mountain', { x: 0, z: 0 });
    assert.equal(mountain.height(0, 0), 24);
    assert.equal(mountain.height(10, 0), 20);
  } finally {
    await server.close();
  }
});

const terrainTest = (title, run) => test(title, async () => {
  const server = await createServer({ server: { middlewareMode: true }, appType: 'custom', logLevel: 'error' });
  try {
    const api = {};
    for (const name of ['WorldBiomes','../weather/Tumbleweeds','../platform/CelestialSettings','TerrainSettings','TerrainField','TerrainVolume','GrassTileData','GrassStreaming','ProceduralTerrain','TerrainMaterial','NaturalElements','BiomeProfiles','TerrainWater','ProceduralRock','../weather/BiomeManager','../weather/DynamicWeather','../weather/WindManager']) {
      Object.assign(api, await server.ssrLoadModule('/src/client/terrain/' + name + '.ts'));
    }
    await run(api);
  } finally {
    await server.close();
  }
});

const flat = { enabled:true, height:0, baseHeight:3, spawnPlateau:0, chunkSize:16, resolution:32, waterEnabled:false };
const dig = (x,z,height,radius=1.25) => ({ tool:'dig',x,z,height,radius,strength:1 });
function finish(job) {
  let result;
  do { result=job.next(); } while (!result.done);
  return result.value;
}

terrainTest('Marching Cubes gives underground cuts a floor and a ceiling and welds sector boundaries', ({
  TerrainField, normalizeTerrain, buildTerrainVolume, terrainSurface, inspectCell
}) => {
  const settings = normalizeTerrain(JSON.parse(JSON.stringify({...flat, strokes:[dig(0,0,0)]})));
  const field = new TerrainField(settings);
  assert.ok(field.density(0,0,0)<0);
  assert.ok(field.density(0,2,0)>0);
  assert.equal(terrainSurface(field,null,0,0).height,3);
  const cell = inspectCell(field,null,0,3,0);
  assert.equal(cell.points.length,8);
  assert.equal(cell.mask,204);
  assert.equal(cell.count,2);
  const seam = (minX,maxX) => {
    const mesh = finish(buildTerrainVolume(field,{minX,maxX,minZ:-2,maxZ:2}));
    assert.ok(mesh.indices.every(i => i < mesh.positions.length/3));
    const points = [];
    for (let i=0; i<mesh.positions.length; i+=3) {
      if (mesh.positions[i]===0) points.push([...mesh.positions.slice(i,i+3),...mesh.normals.slice(i,i+3)]);
    }
    assert.equal(new Set(points.map(p=>p.slice(0,3).join(','))).size,points.length);
    return points.sort((a,b)=>a[2]-b[2]||a[1]-b[1]);
  };
  const points = seam(-2,0);
  assert.deepEqual(points,seam(0,2));
  assert.deepEqual(points.filter(p=>p[2]===0).map(p=>[p[1],p[4]]),[[-1.25,1],[1.25,-1],[3,1]]);
});

terrainTest('all eight paint layers override normalized splats and removed turf stays clear', ({
  TerrainField,normalizeTerrain,TERRAIN_LAYERS,grassTileData,grassLOD
}) => {
  assert.equal(TERRAIN_LAYERS.length,8);
  for (const [i,tool] of TERRAIN_LAYERS.entries()) {
    const stroke={tool,x:0,z:0,height:0,radius:4,strength:10};
    const field = new TerrainField(normalizeTerrain({...flat,strokes:[stroke]}));
    const w = field.weights(0,3,0,0);
    assert.equal(w[i],1);
    assert.equal(w.reduce((a,b)=>a+b),1);
    assert.equal(field.grassDensity(0,0,0,null), ['grass','vegetation'].includes(tool)?1:0);
  }
  const field = new TerrainField(normalizeTerrain({...flat,strokes:[dig(4,4,3)]}));
  const tile = finish(grassTileData(field,null,0,0));
  assert.ok(tile.roots.length>0);
  for (let i=0;i<tile.roots.length;i+=4) {
    assert.ok(Math.hypot(tile.roots[i]-4,tile.roots[i+2]-4)>1.25);
  }
  assert.equal(grassLOD(1,40,60).count,540);
  assert.equal(grassLOD(20,40,60).count,15);
  assert.equal(grassLOD(40,40,60).count,0);
});

terrainTest('a shovel stroke updates the mesh and Rapier locally, then regeneration restores the surface', async ({
  ProceduralTerrain,normalizeTerrain
}) => {
  const THREE = await import('three');
  const {default:RAPIER} = await import('@dimforge/rapier3d-compat');
  await RAPIER.init();
  const world = new RAPIER.World({x:0,y:-9.81,z:0});
  const terrain = new ProceduralTerrain(new THREE.Scene(),world);
  const focus = new THREE.Vector3();
  const configure = strokes => {
    terrain.configure(normalizeTerrain({...flat,grassEnabled:false,strokes}),{mapSizeX:42,mapSizeZ:42});
    let count = 0;
    terrain.update(focus);
    world.step();
    for (const x of [-0.25,0.25]) for (const z of [-0.25,0.25]) {
      assert.ok(world.castRay(new RAPIER.Ray({x,y:10,z},{x:0,y:-1,z:0}),20,true));
    }
    do {terrain.update(focus);assert.ok(++count<1000);} while(terrain.stats.pendingSectors);
    world.step();
  };
  try {
    configure([]);
    const distant = terrain.chunks.get('1,1').mesh;
    const previous = terrain.chunks.get('0,0').collider;
    const cuts = [dig(0,0,3),dig(0,0,1.75)];
    configure(cuts);
    assert.equal(terrain.chunks.get('1,1').mesh,distant);
    assert.equal(terrain.chunks.get('0,0').collider,previous);
    assert.equal(terrain.surfaceHeight(0,0),0.5);
    assert.equal(terrain.surfaceHeight(23,0),null);
    const ray = new THREE.Raycaster();
    const meshes = [...terrain.chunks.values()].map(c=>c.mesh);
    for(const x of [-0.8,-0.125,0.15,0.62,1.5,20.9]) for(const z of [-0.1,0.39]) {
      ray.set(new THREE.Vector3(x,10,z),new THREE.Vector3(0,-1,0));
      const hit = ray.intersectObjects(meshes,false)[0];
      const physics = world.castRay(new RAPIER.Ray({x,y:10,z},{x:0,y:-1,z:0}),20,true);
      assert.ok(hit && physics);
      assert.ok(Math.abs(hit.point.y-terrain.surfaceHeight(x,z))<1e-5);
      assert.ok(Math.abs(hit.distance-physics.timeOfImpact)<1e-4);
    }
    configure([]);
    assert.equal(terrain.surfaceHeight(0,0),3);
    assert.equal(terrain.chunks.get('1,1').mesh,distant);
    assert.equal(world.colliders.len(),terrain.chunks.size);
  } finally {
    terrain.dispose();
    assert.equal(world.colliders.len(),0);
    world.free();
  }
});

terrainTest('legacy landscapes keep their defaults and each added biome is deterministic, paintable and excavable', async ({
  TERRAIN_PRESETS, BIOMES, normalizeTerrain, TerrainField, terrainMaps, terrainSurface
})=>{
  const {readFile}=await import('node:fs/promises');
  const presets=Object.values(TERRAIN_PRESETS);
  assert.equal(presets.length,16);
  const names=new Set(), maps=new Set();
  for(const recipe of presets.filter(v=>!v.biome)){
    const s=normalizeTerrain(recipe);
    assert.equal(s.biome,'classic');
    assert.equal(s.treeStyle,'polygon');
    assert.equal(s.water2,false);
  }
  assert.equal(normalizeTerrain({biome:'other',treeStyle:'other'}).biome,'classic');
  for(const recipe of presets.filter(v=>v.biome)){
    const settings=normalizeTerrain({...recipe,enabled:true});
    const f=new TerrainField(settings);
    const other=new TerrainField(normalizeTerrain({...settings,seed:8428}));
    const clone=new TerrainField(normalizeTerrain(JSON.parse(JSON.stringify(settings))));
    const heights=[];
    for(let z=-36;z<36;z+=3) for(let x=-36;x<36;x+=3) {
      const p=f.sample(x,z), w=f.weights(x,p.height,z,Math.abs(Math.sin(x)));
      assert.equal(p.height,clone.height(x,z));
      assert.ok(w.every(v=>Number.isFinite(v)&&v>=-1e-7));
      assert.ok(Math.abs(w.reduce((a,b)=>a+b,0)-1)<1e-6);
      heights.push(p.height);
    }
    assert.ok(Math.max(...heights)-Math.min(...heights)>2);
    names.add(heights.join('/'));
    assert.notEqual(f.height(19,-10),other.height(19,-10));
    const cut=new TerrainField(normalizeTerrain({...settings,strokes:[dig(0,0,settings.spawnHeight)]}));
    assert.ok(terrainSurface(cut,null,0,0).height<settings.spawnHeight-1);
    const paint=new TerrainField(normalizeTerrain({...settings,strokes:[{tool:'sand',x:0,z:0,radius:4,strength:12,height:0}]}));
    assert.equal(paint.weights(0,1,0,0)[3],1);
    terrainMaps(settings).forEach(m=>maps.add(m));
  }
  assert.equal(names.size,BIOMES.length-1);
  assert.equal(maps.size,13);
  for (const name of maps) for(const type of ['color-ao','normal-roughness']) {
    const data=await readFile('public/assets/textures/terrain/'+name+'-'+type+'.webp');
    assert.equal(data.toString('ascii',8,12),'WEBP');
  }
});

terrainTest('caverns have a connected walkable mouth, solid roof, underground channel and matching sector boundaries', ({
  TERRAIN_PRESETS, normalizeTerrain, TerrainField, caveSection, terrainSurface, riverX, buildTerrainVolume
})=>{
  const settings=normalizeTerrain(TERRAIN_PRESETS['Cuevas y cavernas']);
  const field=new TerrainField(settings);
  for(let z=0;z>=-32;z-=0.5){
    const x=riverX(settings,z)-3.75;
    const section=caveSection(settings,x,z);
    assert.ok(section);
    const y=terrainSurface(field,null,x,z,section.floor+1.5).height;
    assert.ok(y>settings.waterLevel && field.density(x,y+1.65,z)<0);
  }
  const seam=(minX,maxX)=>{
    const mesh=finish(buildTerrainVolume(field,{minX,maxX,minZ:-26,maxZ:-12}));
    const list=[];
    for(let i=0;i<mesh.positions.length;i+=3) if(mesh.positions[i]===0) {
      list.push([...mesh.positions.subarray(i,i+3),...mesh.normals.subarray(i,i+3)]);
    }
    return list.sort((a,b)=>a[2]-b[2]||a[1]-b[1]);
  };
  const points=seam(-4,0);
  assert.deepEqual(points,seam(0,4));
  assert.ok(points.some(p=>p[4]<-0.5));
  const z=-23, x=Math.round(riverX(settings,z)*2)/2;
  const {floor,roof}=caveSection(settings,x,z);
  assert.ok(floor<0 && roof>4);
  assert.ok(field.density(x,roof+0.35,z)>0);
  const mesh=finish(buildTerrainVolume(field,{minX:x-1,maxX:x+1,minZ:z-1,maxZ:z+1}));
  assert.ok(mesh.waterInfo[24]<0 && mesh.waterIndices.length);
  assert.ok(terrainSurface(field,null,x,z).height>roof);
  assert.ok(Math.abs(terrainSurface(field,null,x,z,2).height-floor)<1e-6);
  const dug=new TerrainField(normalizeTerrain({...settings,strokes:[dig(x,z,roof)]}));
  assert.ok(dug.density(x,roof+0.35,z)<0);
  assert.equal(terrainSurface(dug,null,x,z,2).height,terrainSurface(field,null,x,z,2).height);
});

terrainTest('natural elements use reproducible instanced trees, crops and roots with independent LOD', async ({
  TERRAIN_PRESETS, normalizeTerrain, TerrainField, NaturalElements
})=>{
  const THREE=await import('three');
  const stone=new THREE.MeshStandardMaterial();
  const nature=new NaturalElements(stone);
  const bounds={minX:-21,maxX:21,minZ:-21,maxZ:21};
  const build=(name,options={})=>finish(nature.build(new TerrainField(normalizeTerrain({...TERRAIN_PRESETS[name],...options})),bounds));
  const names=['Pantano y humedales','Sabana','Campo y praderas','Costa y acantilados','Cuevas y cavernas','Mesetas y altiplanos','Bosque templado','Terreno volcánico'];
  const expected=[['roots','reeds','lily'],['acacia'],['wheat'],['stone'],['crystals','stalactite'],['bush'],['litter','moss'],['basalt']];
  for(const [i,name] of names.entries()){
    const meshes=build(name);
    assert.ok(expected[i].every(k=>meshes.some(m=>m.name===k)),name);
    for(const mesh of meshes) {
      assert.ok(mesh.isInstancedMesh && mesh.count>0);
      assert.ok(mesh.geometry.attributes.position.array.every(Number.isFinite));
      mesh.dispose();
    }
  }
  for(const style of ['polygon','mixed','ez']){
    const cfg=normalizeTerrain({...TERRAIN_PRESETS['Valle de montaña'],treeStyle:style});
    const group=build('Valle de montaña',{treeStyle:style});
    const ez=group.find(m=>m.name.endsWith('-leaves'));
    assert.equal(Boolean(ez),style!=='polygon');
    assert.equal(group.some(m=>['tree','fir'].includes(m.name)),style!=='ez');
    if(ez){
      const near=ez.geometry;
      nature.update(ez,38,cfg);
      assert.ok(ez.visible && ez.geometry.index.count<near.index.count);
      nature.update(ez,120,cfg);
      assert.ok(!ez.visible);
      nature.update(ez,0,cfg);
      assert.equal(ez.geometry,near);
    }
    group.forEach(m=>m.dispose());
  }
  assert.deepEqual(build('Bosque templado',{foliage:false}),[]);
  nature.dispose();
  stone.dispose();
});

terrainTest('one Water2 capture pair serves all wet sectors and foam follows the spline and water mask',async ({
  TERRAIN_PRESETS,normalizeTerrain,TerrainField,TerrainWater,riverX,buildTerrainVolume,RIVER_PERIOD
})=>{
  const THREE=await import('three');
  for(const name of ['Campo y praderas','Cuevas y cavernas','Selva tropical']) {
    const s=normalizeTerrain({...TERRAIN_PRESETS[name],enabled:true});
    const field=new TerrainField(s), parent=new THREE.Group(), water=new TerrainWater(parent);
    water.configure(field,null);
    const patches=[-25,-15].map(minZ=>{
      const m=finish(buildTerrainVolume(field,{minX:-15,maxX:20,minZ,maxZ:minZ+10}));
      const geo=new THREE.BufferGeometry();
      geo.setAttribute('position',new THREE.Float32BufferAttribute(m.waterPos,3));
      geo.setAttribute('terrainWater',new THREE.Float32BufferAttribute(m.waterInfo,2));
      geo.setIndex(m.waterIndices);
      return water.sector(geo,null);
    });
    assert.equal(patches[0].material,patches[1].material);
    assert.ok(patches.every(m=>m.visible&&m.geometry.hasAttribute('uv')));
    const mat=patches[0].material;
    assert.ok(mat.uniforms.tFlowMap.value.isDataTexture);
    assert.ok(mat.uniforms.tReflectionMap.value.renderTarget);
    assert.ok(mat.uniforms.tRefractionMap.value.renderTarget);
    assert.ok(mat.fragmentShader.includes('shore.y < 0.05'));
    assert.equal(riverX(s,1),riverX(s,RIVER_PERIOD+1));
    water.update(0.05,{x:0,z:0},()=>true);
    const camera=new THREE.PerspectiveCamera(60,1,0.05,300);
    camera.position.set(0,8,3);
    camera.lookAt(0,0,-10);
    camera.updateMatrixWorld();parent.updateMatrixWorld();
    let calls=0;
    const renderer={
      xr:{enabled:false},shadowMap:{autoUpdate:true},state:{buffers:{depth:{setMask(){}}}},
      getRenderTarget(){return null;},setRenderTarget(){},
      render(_scene,virtualCamera){
        calls++;
        assert.equal(water.group.visible,false);
        assert.ok(virtualCamera.projectionMatrix.elements.every(Number.isFinite));
      }
    };
    for(const patch of patches) patch.onBeforeRender(renderer,parent,camera);
    assert.equal(calls,2);
    assert.equal(water.group.visible,true);
    assert.ok(mat.fragmentShader.includes('vec3 submerged'));
    const foam=water.group.getObjectByName('Espuma de corriente');
    assert.ok(foam.geometry.drawRange.count>44);
    assert.ok(water.group.getObjectByName('Cascada').visible);
    water.configure(new TerrainField(normalizeTerrain({...s,strokes:[{tool:'dry',x:0,z:0,height:0,radius:500,strength:10}]})),null);
    assert.equal(water.group.getObjectByName('Cascada'),undefined);
    water.update(0.05,{x:0,z:0},()=>false);
    assert.equal(foam.geometry.drawRange.count,0);
    patches.forEach(m=>m.geometry.dispose());
    water.dispose();
    assert.equal(parent.children.length,0);
  }
});

terrainTest('switching vegetation keeps collider identity, saves choices and restores them per landscape', async ({
  applyLandscape,ProceduralTerrain,normalizeTerrain
})=>{
  const THREE=await import('three');
  const {default:RAPIER}=await import('@dimforge/rapier3d-compat');
  await RAPIER.init();
  const world=new RAPIER.World({x:0,y:-9.81,z:0});
  const terrain=new ProceduralTerrain(new THREE.Scene(),world);
  const focus=new THREE.Vector3();
  const drain=settings=>{
    const changed=terrain.configure(settings,{mapSizeX:40,mapSizeZ:40});
    let ticks=0;
    do {
      terrain.update(focus,focus,1/60);
      assert.ok(++ticks<1500);
    }while(terrain.stats.pendingSectors||terrain.stats.pendingNature);
    world.step();
    return changed;
  };
  try {
    const name='Bosque templado';
    const s=applyLandscape(normalizeTerrain(),name);
    s.grassEnabled=false;
    assert.ok(drain(s));
    const old=[...terrain.chunks.values()].map(c=>[c.mesh,c.collider]);
    const oldNature=[...terrain.chunks.values()].map(c=>c.foliage);
    const updated=structuredClone(s);
    updated.climates[name].mode='storm';
    assert.equal(drain(updated),false);
    [...terrain.chunks.values()].forEach((c,i)=>assert.equal(c.foliage,oldNature[i]));
    assert.equal(drain({...s,grassEnabled:true}),false);
    assert.equal(drain(s),false);
    const choice={treeStyle:'ez',ezRatio:0.74,natureDensity:0.7};
    const next={...s,...choice,natureByLandscape:{[name]:choice}};
    assert.equal(drain(next),false);
    const list=[...terrain.chunks.values()];
    assert.ok(list.some(chunk=>chunk.foliage.some(m=>m.name.startsWith('ez-'))));
    list.forEach((c,i)=>{assert.equal(c.mesh,old[i][0]);assert.equal(c.collider,old[i][1]);});
    const savanna=applyLandscape(normalizeTerrain(JSON.parse(JSON.stringify(next))),'Sabana');
    assert.equal(savanna.treeStyle,'polygon');
    const forest=applyLandscape(savanna,name);
    assert.equal(forest.treeStyle,'ez');
    assert.equal(forest.natureDensity,0.7);
    assert.equal(forest.ezRatio,0.74);
    drain({...next,foliage:false});
    assert.ok(list.every(c=>c.foliage.length===0));
  } finally {terrain.dispose();world.free();}
});

terrainTest('Rapier detects both cavern surfaces and follows a cut to the ceiling without losing the floor',async ({
  applyLandscape,ProceduralTerrain,normalizeTerrain
})=>{
  const THREE=await import('three');
  const {default:RAPIER}=await import('@dimforge/rapier3d-compat');
  await RAPIER.init();
  const world=new RAPIER.World({x:0,y:-9.81,z:0});
  const terrain=new ProceduralTerrain(new THREE.Scene(),world);
  const s=applyLandscape(normalizeTerrain(),'Cuevas y cavernas');
  const p=new THREE.Vector3(0.17,3.5,-15.2);
  const probe=strokes=>{
    terrain.configure({...s,strokes},{mapSizeX:32,mapSizeZ:40});
    let ticks=0;
    do {terrain.update(p,p,1/60);assert.ok(++ticks<1200);} while(terrain.stats.pendingSectors||terrain.stats.pendingNature);
    world.step();
    const meshes=[...terrain.chunks.values()].map(c=>c.mesh);
    return [-1,1].map(direction=>{
      const dir=new THREE.Vector3(0,direction,0);
      const physics=world.castRay(new RAPIER.Ray(p,dir),30,true);
      const hit=new THREE.Raycaster(p,dir).intersectObjects(meshes,false)[0];
      assert.ok(physics && hit);
      assert.ok(Math.abs(physics.timeOfImpact-hit.distance)<0.0001);
      return hit.point.y;
    });
  };
  try {
    const [floor,ceiling]=probe([]);
    assert.ok(ceiling-floor>4);
    const [bottom,top]=probe([dig(p.x,p.z,ceiling,1.5)]);
    assert.ok(top-ceiling>1.1);
    assert.equal(floor,bottom);
    assert.deepEqual(probe([]),[floor,ceiling]);
  } finally {terrain.dispose();world.free();}
});

terrainTest('climate, vegetation and rock controls stay local to each landscape after serialization', async ({
  normalizeTerrain,applyLandscape,activeClimate,activeMix,climateFor,mixtureFor
})=>{
  const legacy=normalizeTerrain({enabled:true,valley:true,treeStyle:'polygon'});
  assert.equal(activeClimate(legacy).enabled,false);
  assert.equal(activeMix(legacy).enabled,false);
  const first=applyLandscape(legacy,'Selva tropical');
  assert.ok(activeClimate(first).humidity>90);
  assert.ok(activeMix(first).bamboo>0);
  activeClimate(first).wind=18;
  activeClimate(first).mode='storm';
  activeMix(first).rock.faces=320;
  const dry=applyLandscape(first,'Desierto');
  assert.ok(activeClimate(dry).humidity<20);
  assert.ok(activeClimate(dry).probabilities.sand>0);
  assert.equal(activeMix(dry).bamboo,0);
  const back=applyLandscape(normalizeTerrain(JSON.parse(JSON.stringify(dry))),'Selva tropical');
  assert.equal(activeClimate(back).wind,18);
  assert.equal(activeClimate(back).mode,'storm');
  assert.equal(activeMix(back).rock.faces,320);
  const p=climateFor('Desierto',{mode:'constructor',wind:NaN,period:0,humidity:200,probabilities:{rain:-1}});
  assert.equal(p.mode,'auto');
  assert.equal(p.period,10);
  assert.equal(p.humidity,100);
  assert.equal(p.probabilities.rain,0);
  assert.ok(Number.isFinite(p.wind));
  assert.equal(mixtureFor('custom',{rock:{faces:1e9}}).rock.faces,80);
});

terrainTest('weather samples the absolute room clock, smoothly blends states and respects toggles', async ({
  sampleWeather,climateFor,WindManager,weatherRandom
})=>{
  const p=climateFor('Selva tropical',{period:20,transition:5});
  const sample=(t,h=0.9)=>sampleWeather(p,137,t,h);
  const late=sample(8712.42);
  for(let i=0;i<300;i++)sample(i);
  assert.deepEqual(late,sample(8712.42));
  assert.ok(sample(120,1).temperature>sample(120,-1).temperature);
  const channels=['rain','snow','sand','ash','cloudCover','speed','fog','temperature'];
  for(let i=1;i<20;i++){
    const a=sample(i*20-0.0001),b=sample(i*20);
    for(const channel of channels)assert.ok(Math.abs(a[channel]-b[channel])<1e-5);
  }
  for(const k of Object.keys(p.probabilities))p.probabilities[k]=0;
  assert.equal(sample(71).mode,'clear');
  p.probabilities.storm=1;
  const strike=p.lightningInterval*(.15+.66*weatherRandom(137+673,0));
  assert.ok(sample(strike+.01).flash>.5);
  assert.ok(sample(strike+.01).wet>0);
  p.lightning=p.wetSurfaces=false;
  assert.equal(sample(strike+.01).flash,0);
  assert.equal(sample(strike+.01).wet,0);
  const wind=new WindManager();
  wind.sample(90,6,0,5,137);
  assert.ok(Math.abs(wind.uniform.value.x)<1e-6);
  assert.equal(wind.uniform.value.y,6);
  wind.reset();
  assert.equal(wind.uniform.value.w,0);
});

terrainTest('mixed scatter is seeded, follows masks and generates controlled rock LODs',async ({
  normalizeTerrain,applyLandscape,activeMix,TerrainField,NaturalElements,proceduralRock,rockFaces
})=>{
  const THREE=await import('three');
  const material=new THREE.MeshStandardMaterial(), nature=new NaturalElements(material);
  const s=applyLandscape(normalizeTerrain(),'Selva tropical');
  const mix=activeMix(s);
  const bounds={minX:-19,maxX:19,minZ:-19,maxZ:19};
  s.treeStyle='polygon';
  const scatter=()=>finish(nature.build(new TerrainField(s),bounds));
  const a=scatter(),b=scatter();
  for(const key of ['bamboo','tree','stone','pebble','moss','flowers']){
    const mesh=a.find(m=>m.name===key);
    assert.ok(mesh,key);
    assert.deepEqual(mesh.instanceMatrix.array,b.find(m=>m.name===key).instanceMatrix.array);
  }
  mix.bamboo=0;
  const subset=scatter();
  assert.ok(!subset.some(m=>m.name==='bamboo'));
  const field=new TerrainField(s);
  mix.grass=0;
  assert.equal(field.grassDensity(5,5,0,bounds),0);
  for(const faces of rockFaces){
    const near=proceduralRock(456,{...mix.rock,faces},false,false);
    const mid=proceduralRock(456,{...mix.rock,faces},false,true);
    assert.equal(near.attributes.position.count,faces*3);
    assert.ok(mid.attributes.position.count<=faces*3);
    assert.ok(near.attributes.position.array.every(Number.isFinite));
    near.dispose();mid.dispose();
  }
  [...a,...b,...subset].forEach(m=>m.dispose());
  material.dispose();nature.dispose();
});

terrainTest('open world mixes only opted-in regions, preserves strokes and has continuous borders across negative tiles', ({
  normalizeTerrain,TerrainField,regionalWeather,terrainMaps
})=>{
  const weights={'Selva tropical':24,Desierto:76,invalid:40,'Sabana':0};
  const a=normalizeTerrain({
    enabled:true,world:{enabled:true,weights,scale:32,warp:45},seed:436,
    climates:{'Selva tropical':{mode:'storm',direction:350},Desierto:{mode:'sand',direction:10}},
    strokes:[{tool:'biome',landscape:'Selva tropical',x:-64,z:0,strength:10,radius:24,height:0},
      {tool:'biome',landscape:'invalid',x:-64,z:0,strength:10,radius:24,height:0}]
  });
  assert.equal(a.strokes.length,1);
  assert.deepEqual(a.world.weights,{Desierto:76,'Selva tropical':24});
  assert.equal(terrainMaps(a)[3],'dune');
  const field=new TerrainField(a);
  const b=normalizeTerrain(JSON.parse(JSON.stringify(a)));
  const copy=new TerrainField(b);
  assert.deepEqual(field.regions(-64,0).map(r=>[r.profile.landscapeName,r.weight]),[['Selva tropical',1]]);
  assert.ok(Math.abs(field.height(-64.00001,0)-field.height(-63.99999,0))<.001);
  let blends=0;
  for(let i=-240;i<=240;i++){
    const x=i*1.25,z=i*.52;
    assert.equal(field.height(x,z),copy.height(x,z));
    const p=field.sample(x,z);
    const weights=field.weights(x,p.height,z,.14,p);
    assert.ok(Math.abs(weights.reduce((a,b)=>a+b,0)-1)<1e-6);
    assert.ok(Math.abs(p.regions.reduce((v,r)=>v+r.weight,0)-1)<1e-8);
    if(p.regions.length<2)continue;
    const late=regionalWeather(copy.regions(x,z),b.climates,b.seed,5932.2,.12);
    const now=regionalWeather(p.regions,a.climates,a.seed,5932.2,.12);
    assert.deepEqual(now,late);
    assert.ok(now.w.sand>0&&now.w.storm>0);
    assert.ok(Math.abs(now.p.direction)<=10.01);
    blends++;
  }
  assert.ok(blends>10);
  const only=new TerrainField(normalizeTerrain({...a,world:{...a.world,weights:{Desierto:1}}}));
  assert.equal(only.regions(-64,0)[0].profile.landscapeName,'Desierto');
  assert.equal(only.grassDensity(-64,0,0,null),0);
  assert.equal(only.settings.strokes.length,1);
});

terrainTest('desert basins, cactus LOD, wind and lunar settings are deterministic and bounded',async ({
  normalizeTerrain,applyLandscape,TerrainField,terrainMaps,oasisRadius,celestialSettings,moonPhase,lunarPosition,NaturalElements,Tumbleweeds,toggleWorld
})=>{
  const s=applyLandscape(normalizeTerrain(),'Desierto');
  assert.equal(s.biome,'desert');
  const mixed=normalizeTerrain({...s,...toggleWorld(s,true)});
  assert.equal(mixed.grassEnabled,true);
  const solo=normalizeTerrain({...mixed,...toggleWorld(mixed,false)});
  assert.equal(solo.grassEnabled,s.grassEnabled);
  assert.equal(solo.waterEnabled,s.waterEnabled);
  assert.deepEqual(solo.world,s.world);
  assert.equal(terrainMaps(s)[3],'dune');
  s.world.oasis=100;
  const f=new TerrainField(s);
  let water=0;
  for(let x=0;x<66;x++)for(let z=0;z<66;z++)if(f.height(x,z)<s.waterLevel){
    assert.ok(oasisRadius(s,x,z)<1); water++;
  }
  assert.ok(water>20);
  s.world.oasis=0;
  assert.equal(oasisRadius(s,10,10),Infinity);
  s.world.flora=100;
  const THREE=await import('three');
  const rock=new THREE.MeshStandardMaterial();
  const nature=new NaturalElements(rock);
  const meshes=finish(nature.build(f,{minX:-32,minZ:-32,maxX:32,maxZ:32}));
  for(const name of ['saguaro','prickly','agave']){
    const m=meshes.find(o=>o.name===name);
    assert.ok(m?.count>0);
    const near=m.geometry.attributes.position.count;
    nature.update(m,30,s);
    assert.ok(m.geometry.attributes.position.count<near);
    nature.update(m,150,s);
    assert.equal(m.visible,false);
  }
  for(const m of meshes)m.dispose();
  nature.dispose();rock.dispose();
  const group=new THREE.Group(), pos=new THREE.Vector3();
  const weeds=new Tumbleweeds(group), mesh=group.children[0];
  const frame=(time,force)=>{
    weeds.update(pos,f,time,55,force,()=>1);
    return mesh.instanceMatrix.array.slice(0,mesh.count*16);
  };
  frame(100,0);
  assert.equal(mesh.visible,false);
  const snapshot=frame(100,1);
  assert.ok(snapshot.length>0);
  assert.notDeepEqual(frame(238,1),snapshot);
  assert.deepEqual(frame(100,1),snapshot);
  weeds.dispose();
  assert.equal(group.children.length,0);
  for(const phase of [0,.25,.5,.75]){
    const moon=lunarPosition(.6,.8,0,phase,1.2);
    assert.ok(Math.abs(Math.hypot(moon.x,moon.y,moon.z)-1)<1e-8);
    assert.ok(Math.abs(.6*moon.x+.8*moon.y-Math.cos(phase*2*Math.PI))<1e-8);
  }
  const fixed=celestialSettings({phase:25,autoPhase:false,period:0,sun:'bad',rayCount:800});
  assert.equal(fixed.sun,'realistic');
  assert.equal(fixed.rayCount,40);
  assert.equal(moonPhase(fixed,12,0),.25);
  const c=celestialSettings();
  assert.equal(moonPhase(c,0,0),.5);
  assert.ok(Math.abs(moonPhase(c,29,12.72)-.5)<1e-8);
  assert.equal(moonPhase(c,0,24),moonPhase(c,1,0));
});
