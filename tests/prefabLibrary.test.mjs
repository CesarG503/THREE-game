import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import ts from 'typescript';
const source = await readFile(new URL('../src/client/editor/explorer/PrefabLibrary.ts', import.meta.url), 'utf8');
let js = ts.transpileModule(source, { compilerOptions: { module: ts.ModuleKind.ESNext, target: ts.ScriptTarget.ES2022 } }).outputText;
js = js.replace(/import \{ payloadBounds \}[^;]+;/, 'const payloadBounds = () => ({min:{x:0,z:0},max:{x:1,z:1}});').replace(/import \{ openRowMenu \}[^;]+;/, 'const openRowMenu = () => {};');
const { PrefabLibrary, categoryOf, normalize, readRecents } = await import(`data:text/javascript;base64,${Buffer.from(js).toString('base64')}`);
class El { constructor(){this.children=[];this.style={};this.dataset={};this.value='';this._text='';} set textContent(v){this._text=v;this.children=[]} get textContent(){return this._text+this.children.map(c=>c.textContent).join('')} append(...xs){this.children.push(...xs)} appendChild(x){this.children.push(x);return x} replaceChildren(...xs){this.children=xs} setAttribute(){} }
globalThis.document={createElement:()=>new El()};
const callbacks={place(){},export(){},delete(){},saveVersion(){},reroll(){},refresh(){},sync(){},load:async p=>p,canReroll:()=>false,isBuiltIn:()=>false};
const prefab=(name, category='edificios')=>({id:name,name,category,version:1,data:{objects:[]}});
test('malicious names remain text',()=>{const host=new El(); const lib=new PrefabLibrary(host,callbacks); lib.setPrefabs([prefab('<img src=x onerror=alert(1)>')]); const card=host.children[2].children[0]; assert.equal(card.children[1].textContent,'<img src=x onerror=alert(1)>'); assert.equal(card.children[1].children.length,0)});
test('category mapping keeps unknown categories',()=>{assert.equal(categoryOf('naturaleza'),'Vegetación'); assert.equal(categoryOf('desconocida'),'Otros'); const host=new El(); const lib=new PrefabLibrary(host,callbacks);lib.setPrefabs([prefab('uno'),prefab('dos','extraña')]);assert.equal(host.children[2].children.length,2); assert.match(host.children[1].textContent,/Otros \(1\)/)});
test('search ignores accents and case',()=>{assert.equal(normalize('ÁrBoL'),'arbol');const host=new El(); const lib=new PrefabLibrary(host,callbacks);lib.setPrefabs([prefab('Árbol'),prefab('Casa')]);const input=host.children[0].children[0];input.value='arbol';input.oninput();assert.equal(host.children[2].children.length,1);assert.equal(host.children[2].children[0].children[1].textContent,'Árbol')});
test('broken storage is tolerated',()=>{assert.deepEqual(readRecents({getItem(){throw Error()}}),[]);assert.deepEqual(readRecents({getItem(){return '{'}}),[])});
test('unchanged refresh keeps cards',()=>{const host=new El();const lib=new PrefabLibrary(host,callbacks);const list=[prefab('Casa')];lib.setPrefabs(list);const card=host.children[2].children[0];lib.setPrefabs(structuredClone(list));assert.equal(host.children[2].children[0],card)});
