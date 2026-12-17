#!/usr/bin/env node
import { readFile, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const DIR = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(DIR, '../..');
const M = await import('../../server/shared/viperMotionContract.ts');
const families = ['layers','tracks','spatial','particles','audio','css','data','limits'];
const arg = process.argv.slice(2);
const jsonOut = arg.includes('--json');
const readJson = async p => JSON.parse(await readFile(path.resolve(p), 'utf8'));
const safe = v => JSON.stringify(v, (_, x) => x);
const fail = e => { console.error(`Error: ${e.message ?? e}`); process.exitCode = 1; };

function validate(input, context) { return M.validateMotionComposition(input, { ...(context ? { context } : {}) }); }
function budgetLine(b = {}) { return `Presupuesto: capas ${b.layers ?? 0}/${M.MOTION_LIMITS.layers}, pistas ${b.tracks ?? 0}/${M.MOTION_LIMITS.tracks}, visibles ${b.peakVisibleLayers ?? 0}/${M.MOTION_LIMITS.visibleLayers}, activas ${b.peakActiveTracks ?? 0}/${M.MOTION_LIMITS.activeTracks}, segmentos ${b.segments ?? 0}/${M.MOTION_LIMITS.segments}, figuras ${b.shapes ?? 0}/${M.MOTION_LIMITS.shapes}`; }
function showCheck(v) {
  if (jsonOut) { console.log(JSON.stringify(v, null, 2)); return; }
  if (v.errors.length) { console.log(`ERROR (${v.errors.length})`); v.errors.slice(0,8).forEach(x=>console.log(`- ${x}`)); if(v.errors.length>8) console.log(`y ${v.errors.length-8} más`); }
  else console.log('OK');
  (v.notes ?? []).slice(0,5).forEach(x=>console.log(`Nota: ${x}`));
  if(v.budget) console.log(budgetLine(v.budget));
}
function schemaProps(name) { const s=M.buildMotionSchema(); return s.properties ?? s; }
function familyData() {
  const s=M.buildMotionSchema(), p=s.properties ?? {}, layer=p.layers?.items?.properties ?? {}, track=p.timeline?.items?.properties ?? {};
  const spatial=layer.spatial?.properties ?? {};
  return {
    layers: [`Tipos: ${M.MOTION_LAYER_TYPES.join(', ')}`, `Campos schema: ${Object.keys(layer).join(', ')}`],
    tracks: [`Propiedades: ${Object.keys(M.MOTION_PROPERTIES).join(', ')}`, `Easing: ${M.MOTION_EASE_NAMES.join(', ')}`, `Stagger schema: ${JSON.stringify(track.stagger ?? {})}`],
    spatial: [`Primitivas: ${spatial.primitive?.enum?.join(', ') ?? 'ver schema'}`, `Instancias/distribuciones/paleta/path/extrude/model/cámara/luces: ${Object.keys(spatial).join(', ') || 'ver schema'}`],
    particles: [`Shapes: ${M.MOTION_PARTICLE_SHAPES.join(', ')}`, `Orígenes: ${M.MOTION_PARTICLE_ORIGINS.join(', ')}`, `Campos: ${Object.keys(layer.particles?.properties ?? {}).join(', ')}`],
    audio: [`Campos de cada pista de audio: ${Object.keys(p.audio?.items?.properties ?? p.audio?.properties ?? {}).join(', ')}`, `Fases: enter, ambient, exit · volumen 0–1 · assetId de un sonido de la biblioteca`],
    css: [`CSS: máximo ${M.MOTION_LIMITS.cssBytes} bytes; validar con el contrato`, `Estilos seguros, propiedades: ${Object.keys(M.MOTION_PROPERTIES).join(', ')}`],
    data: [`Variables por contexto: ${Object.entries(M.MOTION_CONTEXT_VARIABLES).map(([k,v])=>`${k}=${[...v].join('|')}`).join('; ')}`, `Claves autorizadas: ${M.MOTION_AUTHORIZED_DATA_KEYS.join(', ')}`, `Eventos: ${M.MOTION_INTERACTIVE_EVENTS.join(', ')}`, `Bindings: ${M.MOTION_BINDING_PROPERTIES.join(', ')}`, `Máquina de estados (stateMachine): ${Object.keys(p.stateMachine?.properties ?? {}).join(', ')}`],
    limits: Object.entries(M.MOTION_LIMITS).map(([k,v])=>`${k}: ${v}`),
  };
}
function summarize(c, b) {
  const lines=[`${c.name} · ${c.durationMs} ms`, `Contextos: ${(c.compatibleTypes??[]).join(', ')}`, `Params: ${Object.keys(c.params??{}).join(', ')||'—'} · Labels: ${Object.keys(c.labels??{}).join(', ')||'—'}`];
  for(const l of c.layers??[]) {
    const tracks=(c.timeline??[]).filter(t=>t.target===l.id||(t.targets??[]).includes(l.id)||t.group&&t.group===l.group).length;
    const life=l.life?`life ${l.life.start??0}–${l.life.end??c.durationMs}`:'';
    let kind=''; if(l.spatial) kind=`3D ${l.spatial.primitive}×${l.spatial.instances?.count??1}`; else if(l.particles) kind='particles'; else if(l.trackMatte) kind=`matte→${l.trackMatte.layerId??l.trackMatte.target??'?'}`; else if(l.mask) kind='mask';
    lines.push(`${l.id} ${l.type}${life?` [${life}]`:''}${kind?` (${kind})`:''} · ${tracks} pistas`);
  }
  lines.push(budgetLine(b)); return lines.length > 40 ? [...lines.slice(0,38), `… ${lines.length-39} capas/líneas omitidas`, lines.at(-1)] : lines;
}
function pointerParts(p) { if(!p.startsWith('/') && p!=='') throw Error(`JSON pointer inválido: ${p}`); const parts=p===''?[]:p.slice(1).split('/').map(x=>x.replace(/~1/g,'/').replace(/~0/g,'~')); for(const k of parts) if(['__proto__','constructor','prototype'].includes(k)) throw Error(`Clave prohibida: ${k}`); return parts; }
function safeKeys(value) { if(Array.isArray(value)) return value.forEach(safeKeys); if(value&&typeof value==='object') for(const [k,v] of Object.entries(value)){if(['__proto__','constructor','prototype'].includes(k)) throw Error(`Clave prohibida: ${k}`); safeKeys(v);} }
function parentAt(root, parts) { let x=root; for(const k of parts.slice(0,-1)) {if(x==null||typeof x!=='object'||!(k in x)) throw Error(`Ruta inexistente: /${parts.join('/')}`); x=x[k];} return [x,parts.at(-1)]; }
function applyPatch(doc, ops) {
  for(const op of ops) { safeKeys(op); if(op.op==='layer') {const l=doc.layers?.find(x=>x.id===op.id); if(!l) throw Error(`Capa inexistente: ${op.id}`); Object.assign(l,op.set); continue;}
    if(op.op==='track') {const l=doc.layers?.find(x=>x.id===op.layer), t=(doc.timeline??[]).filter(x=>x.target===op.layer)[op.index]; if(!l||!t) throw Error(`Pista inexistente: ${op.layer}[${op.index}]`); Object.assign(t,op.set); continue;}
    if(!['add','replace','remove'].includes(op.op)) throw Error(`Operación no permitida: ${op.op}`);
    const parts=pointerParts(op.path); if(!parts.length) throw Error('No se puede reemplazar la raíz'); const [p,k]=parentAt(doc,parts);
    if(p==null||typeof p!=='object') throw Error(`Ruta inválida: ${op.path}`);
    if(Array.isArray(p)){const i=k==='-'?p.length:Number(k); if(!Number.isInteger(i)||i<0||i>(op.op==='add'?p.length:p.length-1)) throw Error(`Índice inválido: ${k}`); if(op.op==='add') p.splice(i,0,op.value); else if(op.op==='remove') p.splice(i,1); else p[i]=op.value;}
    else {if(op.op!=='add'&&!(k in p)) throw Error(`Clave inexistente: ${k}`); if(op.op==='remove') delete p[k]; else p[k]=op.value;}
  } return doc;
}
function diff(a,b) {
  const out=[], am=new Map((a.layers??[]).map(x=>[x.id,x])), bm=new Map((b.layers??[]).map(x=>[x.id,x]));
  for(const [id,l] of am) if(!bm.has(id)) out.push(`Capa − ${id}`); else {const n=bm.get(id), keys=[...new Set([...Object.keys(l),...Object.keys(n)])].filter(k=>safe(l[k])!==safe(n[k])); if(keys.length) out.push(`Capa ~ ${id}: ${keys.join(', ')}`); const x=(a.timeline??[]).filter(t=>t.target===id), y=(b.timeline??[]).filter(t=>t.target===id); const xs=x.map(safe),ys=y.map(safe); const removed=xs.filter(v=>!ys.includes(v)).length, added=ys.filter(v=>!xs.includes(v)).length;if(removed||added) out.push(`Pistas ${id}: +${added} −${removed}`);}
  for(const id of bm.keys()) if(!am.has(id)) out.push(`Capa + ${id}`);
  for(const k of ['params','labels','durationMs']) if(safe(a[k]??{})!==safe(b[k]??{})) out.push(`${k}: ${JSON.stringify(a[k]??null)} → ${JSON.stringify(b[k]??null)}`);
  return out.length?out:['Sin cambios'];
}
async function recipes(name, verify) {
  const dir=path.join(DIR,'recipes'); const base=await readJson(path.join(dir,'_base.json')); const files=(await import('node:fs/promises')).readdir;
  const names=(await files(dir)).filter(x=>x.endsWith('.json')&&!x.startsWith('_'));
  if(verify) {let bad=0; for(const f of names){const r=await readJson(path.join(dir,f)), c=structuredClone(base); for(const [k,v] of Object.entries(r)){ if(k==='description') continue; if(k==='layers'||k==='timeline') c[k].push(...v); else if(v&&typeof v==='object'&&!Array.isArray(v)) c[k]={...(c[k]??{}),...v}; else c[k]=v; } const v=validate(c); if(v.errors.length){bad++;console.log(`ERROR ${f}: ${v.errors[0]}`);} else console.log(`OK ${f}`);} if(bad) process.exitCode=1; return;}
  const selected=name?names.filter(f=>f===`${name}.json`):names;
  if(!selected.length) throw Error(name?`Receta no encontrada: ${name}`:'No hay recetas');
  for(const f of selected){const r=await readJson(path.join(dir,f)); console.log(name?JSON.stringify(r,null,2):`${f.slice(0,-5)} — ${r.description}`);}
}
async function main() {
  const [cmd,...args]=arg.filter(x=>x!=='--json');
  if(!cmd||!['check','summary','ref','patch','diff','recipes'].includes(cmd)) throw Error('Uso: node scripts/motion/motion.mjs <check|summary|ref|patch|diff|recipes> ...');
  if(cmd==='check'||cmd==='summary'){const file=args[0];if(!file)throw Error('Falta <file>');const doc=await readJson(file);const ci=args.indexOf('--context');let context=ci>=0?args[ci+1]:undefined;if(cmd==='check'&&!context) context=doc.compatibleTypes?.[0]??'loading';const v=validate(doc,cmd==='check'?context:undefined);if(cmd==='check'){showCheck(v);if(v.errors.length)process.exitCode=1;}else if(v.errors.length){showCheck(v);process.exitCode=1;}else if(jsonOut) console.log(JSON.stringify({composition:v.composition,budget:v.budget},null,2)); else summarize(v.composition,v.budget).forEach(line=>console.log(line));return;}
  if(cmd==='ref'){const family=args.find(x=>!x.startsWith('--'));const data=familyData();if(args.includes('--write')){const text='# Referencia Viper Motion\n\n'+families.map(f=>`## ${f}\n\n${data[f].map(x=>`- ${x}`).join('\n')}`).join('\n\n')+'\n';await writeFile(path.join(ROOT,'docs/viper-motion/REFERENCIA.md'),text);console.log(`Escrito: docs/viper-motion/REFERENCIA.md (${text.split('\n').length-1} líneas)`);return;}if(family){if(!data[family])throw Error(`Familia inválida. Usa: ${families.join(', ')}`);console.log(data[family].join('\n'));}else console.log(families.map(f=>`${f}: ${data[f][0]}`).join('\n'));return;}
  if(cmd==='patch'){const [file,opsFile]=args;if(!file||!opsFile)throw Error('Uso: patch <file> <ops.json> [--out file] [--dry]');const doc=await readJson(file), ops=await readJson(opsFile);applyPatch(doc,ops);const v=validate(doc);showCheck(v);if(v.errors.length){process.exitCode=1;return;}if(args.includes('--dry'))return;const oi=args.indexOf('--out'), dest=oi>=0?args[oi+1]:file;await writeFile(path.resolve(dest),JSON.stringify(v.composition,null,2)+'\n');console.log(`Escrito: ${dest}`);return;}
  if(cmd==='diff'){const [af,bf]=args;if(!af||!bf)throw Error('Uso: diff <a> <b>');const [a,b]=await Promise.all([readJson(af),readJson(bf)]);diff(a,b).forEach(console.log);return;}
  if(cmd==='recipes'){await recipes(args.find(x=>!x.startsWith('--')),args.includes('--verify'));}
}
main().catch(fail);
