import assert from 'node:assert/strict';
import { after, test } from 'node:test';
import { createServer } from 'vite';

const server = await createServer({server:{middlewareMode:true,hmr:false},appType:'custom',logLevel:'error', optimizeDeps:{noDiscovery:true,include:[]}});
after(()=>server.close());
const {normalizeRim,playerRim,rimGroup,viewerAllowed} = await server.ssrLoadModule('/src/client/fx/RimSettings.ts');
const {rimMaterial,styleRim} = await server.ssrLoadModule('/src/client/fx/RimMaterial.ts');
import * as THREE from 'three';

test('Rim defaults do not reveal players and map data is bounded',()=>{
  const cfg=normalizeRim();
  assert.equal(cfg.enabled,false);
  assert.equal(playerRim(cfg.groups,'a','b'),undefined);
  assert.equal(playerRim(cfg.groups,'a','a'),undefined);
  const g=rimGroup('target','Targets',{radius:999,opacity:2,thickness:0,fresnel:-1});
  const next=normalizeRim({duration:100,cooldown:-1,groups:[g,g,null]});
  assert.equal(next.groups.length,1);
  assert.equal("duration" in next || "cooldown" in next || "auto" in next,false);
  assert.deepEqual([next.groups[0].radius,next.groups[0].opacity,next.groups[0].thickness,next.groups[0].fresnel],[100,1,2,2]);
  assert.ok(cfg.groups.every(g=>g.opacity===1 && !g.pulse && !g.neon && !g.occludedOnly));
  for(const opacity of [0.33,0.45,0.22]){
    const legacy={...g,opacity};
    delete legacy.pulse;
    assert.equal(normalizeRim({groups:[legacy]}).groups[0].opacity,opacity===0.22?0.22:1);
    assert.equal(normalizeRim({groups:[{...g,opacity}]}).groups[0].opacity,opacity);
  }
});

test('Rim role rules separate viewers from targets and resolve priorities',()=>{
  const groups=[
    rimGroup('team','Team',{players:'same'}),
    rimGroup('special','Special',{players:'selected',roles:['a'],viewers:['a'],priority:15}),
    rimGroup('rivals','Rivals',{players:'other'}),
    rimGroup('any','Any',{players:'all',priority:1})];
  assert.equal(playerRim(groups,'a','a').id,'special');
  assert.equal(playerRim(groups,'b','a').id,'rivals');
  assert.equal(playerRim(groups,'b','b').id,'team');
  assert.equal(playerRim(groups,'b',null),undefined);
  assert.equal(playerRim(groups,null,'b').id,'any');
  assert.equal(viewerAllowed(groups[1],null),false);
  groups[1].viewers=[];
  assert.equal(playerRim(groups,'a','a').id,'team');
  groups[0].enabled=false;
  assert.equal(playerRim(groups,'a','a').id,'any');
});

test('Rim pulse changes only group brightness and neon feeds HDR colour into Bloom',()=>{
  const mat=rimMaterial(new THREE.DepthTexture(1,1));
  const group=rimGroup('a','A',{color:'#00ffff',frequency:1,amplitude:0.4});
  function sample(time) {
    styleRim(mat,group,new THREE.Vector3(),time);
    assert.equal(mat.uniforms.uOpacity.value,1);
    assert.equal(mat.depthWrite,false);
    return mat.uniforms.tint.value.g;
  }
  assert.equal(sample(0),1);
  assert.equal(sample(100.5),1);
  assert.equal(mat.depthFunc,THREE.AlwaysDepth);
  group.pulse=true;
  assert.equal(sample(0),0.6);
  assert.equal(sample(0.5),1);
  group.neon=group.occludedOnly=true;
  assert.equal(sample(0.5),group.emission);
  assert.equal(mat.depthFunc,THREE.GreaterDepth);
  mat.dispose();
});
