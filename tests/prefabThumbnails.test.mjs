import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { pathToFileURL } from 'node:url';
import { createRequire } from 'node:module';
import ts from 'typescript';
import * as THREE from 'three';
const require = createRequire(import.meta.url);
const source = await readFile(new URL('../src/client/editor/prefabs/PrefabThumbnails.ts', import.meta.url), 'utf8');
let js = ts.transpileModule(source, { compilerOptions: { module: ts.ModuleKind.ESNext, target: ts.ScriptTarget.ES2022 } }).outputText;
js = js.replace('from "three"', `from ${JSON.stringify(pathToFileURL(require.resolve('three')).href)}`).replace(/import \{ payloadBounds \}[^;]+;/, 'const payloadBounds = () => new THREE.Box3(new THREE.Vector3(-1,-1,-1), new THREE.Vector3(1,1,1));');
const { ThumbnailCache, drawThumbnail, PrefabThumbnails } = await import(`data:text/javascript;base64,${Buffer.from(js).toString('base64')}`);

test('cache evicts and revokes least recently used URLs', () => {
 const revoked = [], old = URL.revokeObjectURL; URL.revokeObjectURL = url => revoked.push(url);
 try { const cache = new ThumbnailCache(); for (let i=0; i<120; i++) cache.set(String(i), `blob:${i}`); cache.get('0'); cache.set('120','blob:120'); assert.deepEqual(revoked,['blob:1']); assert.equal(cache.get('1'),undefined); cache.clear(); assert.equal(revoked.length,121); } finally { URL.revokeObjectURL = old; }
});
function renderer(fail) {
 const state = { target: { name:'original' }, viewport: new THREE.Vector4(2,3,40,50), scissor: new THREE.Vector4(4,5,20,30), test:true, color:new THREE.Color(0x123456), alpha:.4 };
 return { state, autoClear:false, xr:{enabled:true}, shadowMap:{autoUpdate:true}, getRenderTarget(){return state.target}, getViewport(v){return v.copy(state.viewport)}, getScissor(v){return v.copy(state.scissor)}, getScissorTest(){return state.test}, getClearColor(c){return c.copy(state.color)}, getClearAlpha(){return state.alpha}, setRenderTarget(v){state.target=v}, setViewport(...v){state.viewport = v[0]?.isVector4 ? v[0].clone() : new THREE.Vector4(...v)}, setScissor(...v){state.scissor = v[0]?.isVector4 ? v[0].clone() : new THREE.Vector4(...v)}, setScissorTest(v){state.test=v}, setClearColor(c,a){state.color=new THREE.Color(c);state.alpha=a}, render(){if(fail) throw Error('render failed')}, readRenderTargetPixels(){} };
}
for (const fail of [false,true]) test(`renderer state restored ${fail ? 'after an error' : 'after rendering'}`, () => {
 const r=renderer(fail), expected={target:r.state.target, viewport:r.state.viewport.clone(), scissor:r.state.scissor.clone(), color:r.state.color.clone()};
 if(fail) assert.throws(()=>drawThumbnail(r,[],{}),/render failed/); else drawThumbnail(r,[],{});
 assert.equal(r.state.target,expected.target); assert.deepEqual(r.state.viewport.toArray(),expected.viewport.toArray()); assert.deepEqual(r.state.scissor.toArray(),expected.scissor.toArray()); assert.equal(r.state.test,true); assert.deepEqual(r.state.color.toArray(),expected.color.toArray()); assert.equal(r.state.alpha,.4); assert.equal(r.autoClear,false); assert.equal(r.xr.enabled,true); assert.equal(r.shadowMap.autoUpdate,true);
});
test('visible thumbnail is not rendered while placing', () => {
 const oldWindow=globalThis.window, oldObserver=globalThis.IntersectionObserver, oldIdle=globalThis.requestIdleCallback, oldTimeout=globalThis.setTimeout;
 let observer, idle; globalThis.window={addEventListener(){}}; globalThis.IntersectionObserver=class { constructor(cb){observer=cb} observe(){} disconnect(){} }; globalThis.requestIdleCallback=fn=>{idle=fn}; globalThis.setTimeout=()=>0;
 try { let busy=true, renders=0; const r=renderer(false); r.render=()=>renders++; const thumbs=new PrefabThumbnails(()=>r,()=>busy); const element={dataset:{},style:{}}; thumbs.observe(element,'one',[]); observer([{target:element,isIntersecting:true}]); idle(); assert.equal(renders,0); assert.equal(element.style.backgroundImage,undefined); } finally { globalThis.window=oldWindow; globalThis.IntersectionObserver=oldObserver; globalThis.requestIdleCallback=oldIdle; globalThis.setTimeout=oldTimeout; }
});
