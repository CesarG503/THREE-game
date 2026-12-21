import assert from 'node:assert/strict';
import { after, test } from 'node:test';
import { createServer } from 'vite';

const server = await createServer({server:{middlewareMode:true,hmr:false},appType:'custom',logLevel:'error', optimizeDeps:{noDiscovery:true,include:[]}});
after(()=>server.close());
const {normalizeRim,playerRim,rimGroup,viewerAllowed} = await server.ssrLoadModule('/src/client/fx/RimSettings.ts');
const {RimPulse} = await server.ssrLoadModule('/src/client/fx/RimSystem.ts');

test('Rim defaults do not reveal players and map data is bounded',()=>{
  const cfg=normalizeRim();
  assert.equal(cfg.enabled,false);
  assert.equal(playerRim(cfg.groups,'a','b'),undefined);
  assert.equal(playerRim(cfg.groups,'a','a'),undefined);
  const g=rimGroup('target','Targets',{radius:999,opacity:2,thickness:0,fresnel:-1});
  const next=normalizeRim({duration:100,cooldown:-1,groups:[g,g,null]});
  assert.equal(next.groups.length,1);
  assert.deepEqual([next.duration,next.cooldown,next.groups[0].radius,next.groups[0].opacity,next.groups[0].thickness,next.groups[0].fresnel],[8,2,100,0.45,2,2]);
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

test('Rim pulses fade, expire and respect cooldown in manual and automatic modes',()=>{
  const pulse=new RimPulse(), c=normalizeRim({enabled:true,duration:2,cooldown:3});
  assert.equal(pulse.value(c,10),0);
  assert.equal(pulse.trigger(c,10),true);
  assert.ok(pulse.value(c,10.1)>0 && pulse.value(c,10.1)<1);
  assert.equal(pulse.value(c,11),1);
  assert.equal(pulse.value(c,12),0);
  assert.equal(pulse.trigger(c,13),false);
  c.auto=true;
  assert.equal(pulse.value(c,14),0);
  assert.equal(pulse.value(c,15),0);
  assert.equal(pulse.value(c,16),1);
  assert.equal(pulse.value(c,17),0);
  c.enabled=false;
  assert.equal(pulse.trigger(c,25),false);
});
