import * as THREE from "three";
import { GLTFLoader, type GLTF, type GLTFParser } from "three/addons/loaders/GLTFLoader.js";
import { GLTFExporter } from "three/addons/exporters/GLTFExporter.js";

const originalTextures = new WeakMap<THREE.Texture, { bytes: Blob; mime: string; image: unknown; version: number }>();
const legacy = "KHR_materials_pbrSpecularGlossiness";
const known = new Set([legacy, "KHR_materials_unlit", "KHR_materials_clearcoat", "KHR_materials_dispersion", "KHR_materials_ior", "KHR_materials_sheen", "KHR_materials_specular", "KHR_materials_transmission", "KHR_materials_iridescence", "KHR_materials_anisotropy", "KHR_materials_volume", "KHR_materials_emissive_strength", "KHR_materials_bump", "KHR_texture_transform", "KHR_mesh_quantization", "KHR_lights_punctual", "EXT_mesh_gpu_instancing"]);
function jsonOf(data: ArrayBuffer): any { const v = new DataView(data); return JSON.parse(new TextDecoder().decode(v.getUint32(0, true) === 0x46546c67 ? new Uint8Array(data, 20, v.getUint32(12, true)) : new Uint8Array(data))); }
function roughMap(texture: THREE.Texture, gloss: number): THREE.Texture | undefined {
 try {
  const image = texture.image as CanvasImageSource & { width: number; height: number }, w = image.width, h = image.height;
  const canvas = typeof OffscreenCanvas !== "undefined" ? new OffscreenCanvas(w, h) : typeof document !== "undefined" ? Object.assign(document.createElement("canvas"), { width: w, height: h }) : null;
  const ctx = canvas?.getContext("2d") as CanvasRenderingContext2D | OffscreenCanvasRenderingContext2D | null; if (!canvas || !ctx) return;
  ctx.drawImage(image, 0, 0); const pixels = ctx.getImageData(0, 0, w, h);
  for (let i = 0; i < pixels.data.length; i += 4) { pixels.data[i] = 255; pixels.data[i + 1] = 255 - Math.round(gloss * pixels.data[i + 3]); pixels.data[i + 2] = 255; pixels.data[i + 3] = 255; }
  ctx.putImageData(pixels, 0, 0); const map = texture.clone(); map.image = canvas; map.colorSpace = THREE.NoColorSpace; map.needsUpdate = true; return map;
 } catch { return; }
}
export async function loadVehicleGltf(data: ArrayBuffer): Promise<{ gltf: GLTF; unsupportedMaterials?: string[] }> {
 const json = jsonOf(data), unsupported = (json.extensionsRequired ?? []).filter((name: string) => !known.has(name));
 if (unsupported.length) throw new Error(`El modelo necesita extensiones que no puedo leer: ${unsupported.join(", ")}.`);
 const manager = new THREE.LoadingManager(); manager.setURLModifier((url) => { if (/^(blob:|data:)/.test(url)) return url; throw new Error("El modelo pide un archivo de fuera."); });
 const loader = new GLTFLoader(manager);
 loader.register((parser: GLTFParser) => ({ name: legacy,
  getMaterialType(index: number) { return parser.json.materials[index].extensions?.[legacy] ? THREE.MeshPhysicalMaterial : null; },
  async extendMaterialParams(index: number, params: any) {
   const ext = parser.json.materials[index].extensions?.[legacy]; if (!ext) return;
   const diffuse = ext.diffuseFactor ?? [1, 1, 1, 1], specular = ext.specularFactor ?? [1, 1, 1];
   params.color = new THREE.Color().setRGB(diffuse[0], diffuse[1], diffuse[2], THREE.LinearSRGBColorSpace); params.opacity = diffuse[3]; params.metalness = 0; params.roughness = 1 - (ext.glossinessFactor ?? 1); params.ior = 1000; params.specularColor = new THREE.Color().setRGB(specular[0], specular[1], specular[2], THREE.LinearSRGBColorSpace);
   delete params.map; delete params.metalnessMap; delete params.roughnessMap;
   if (ext.diffuseTexture) await parser.assignTexture(params, "map", ext.diffuseTexture, THREE.SRGBColorSpace);
   if (ext.specularGlossinessTexture) { await parser.assignTexture(params, "specularColorMap", ext.specularGlossinessTexture, THREE.SRGBColorSpace); const map = roughMap(params.specularColorMap, ext.glossinessFactor ?? 1); if (map) { params.roughnessMap = map; params.roughness = 1; } }
  }
 }));
 const gltf = await loader.parseAsync(data, "");
 // Anonymous animation targets need stable names across skeleton clones.
 const names = new Set<string>(), animated = new WeakMap<THREE.Object3D, string>(); gltf.scene.traverse((node) => { if (node.name) names.add(node.name); });
 for (const clip of gltf.animations) for (const track of clip.tracks) { const binding = THREE.PropertyBinding.parseTrackName(track.name), target = THREE.PropertyBinding.findNode(gltf.scene, binding.nodeName) as THREE.Object3D | null; if (target && binding.nodeName === target.uuid) { let name = animated.get(target); if (!name) { name = "viper_animated_" + target.uuid.replace(/-/g, ""); while (names.has(name)) name += "_"; names.add(name); animated.set(target, name); target.name = name; } track.name = name + track.name.slice(binding.nodeName.length); } }
 if (new DataView(data).getUint32(0, true) === 0x46546c67) {
  // As a blob, outside the memory of the page: a garage keeps dozens of these for an export that rarely comes.
  const source = chunks(data), blobs = new Map<number, Blob>(), held = (at: number, view: any) => { let blob = blobs.get(at); if (!blob) blobs.set(at, blob = new Blob([source.bin.slice(view.byteOffset ?? 0, (view.byteOffset ?? 0) + view.byteLength)])); return blob; };
  for (const [object, ref] of gltf.parser.associations) if ((object as THREE.Texture).isTexture && ref?.textures !== undefined) {
   const tex = object as THREE.Texture, image = source.json.images?.[source.json.textures?.[ref.textures]?.source], view = source.json.bufferViews?.[image?.bufferView];
   if (view && image.mimeType) originalTextures.set(tex, { bytes: held(image.bufferView, view), mime: image.mimeType, image: tex.image, version: tex.version });
  }
 }
 const missing = (json.extensionsUsed ?? []).filter((name: string) => /^(KHR|EXT|.+)_materials_/.test(name) && !known.has(name));
 return { gltf, ...(missing.length ? { unsupportedMaterials: missing } : {}) };
}
function chunks(data: ArrayBuffer) { const v = new DataView(data), jsonLength = v.getUint32(12, true), offset = 20 + jsonLength; return { json: jsonOf(data), bin: offset + 8 <= data.byteLength ? new Uint8Array(data, offset + 8, v.getUint32(offset, true)) : new Uint8Array() }; }
/** Export geometry while retaining unchanged embedded images. */
export async function exportWithOriginalImages(scene: THREE.Object3D, animations: THREE.AnimationClip[], _original?: ArrayBuffer, _parser?: GLTFParser, onlyVisible = false): Promise<ArrayBuffer> {
 const originals: { bytes: Blob; mime: string }[] = [], exporter = new GLTFExporter();
 exporter.register(() => ({ name: "originalImages", writeTexture(map: THREE.Texture, def: any) { const entry = originalTextures.get(map); if (entry && entry.image === map.image && entry.version === map.version) { def.extras = { ...def.extras, viperOriginalTexture: originals.length }; originals.push(entry); } } }));
 const out = chunks(await exporter.parseAsync(scene, { binary: true, onlyVisible, animations }) as ArrayBuffer), json = out.json;
 const imageViews = new Map<number, { bytes: Blob; mime: string }>();
 for (const tex of json.textures ?? []) { const index = tex.extras?.viperOriginalTexture; if (index === undefined) continue; delete tex.extras.viperOriginalTexture; if (!Object.keys(tex.extras).length) delete tex.extras; const target = json.images[tex.source], original = originals[index]; target.mimeType = original.mime; imageViews.set(target.bufferView, original); }
 const parts: Uint8Array[] = []; let length = 0;
 for (let i = 0; i < (json.bufferViews ?? []).length; i++) { const view = json.bufferViews[i], original = imageViews.get(i), bytes = original ? new Uint8Array(await original.bytes.arrayBuffer()) : out.bin.slice(view.byteOffset ?? 0, (view.byteOffset ?? 0) + view.byteLength); view.buffer = 0; view.byteOffset = length; view.byteLength = bytes.length; parts.push(bytes); length += (bytes.length + 3) & ~3; }
 const bin = new Uint8Array(length); let at = 0; for (const part of parts) { bin.set(part, at); at += (part.length + 3) & ~3; } json.buffers[0].byteLength = length;
 const encoded = new TextEncoder().encode(JSON.stringify(json)), size = (encoded.length + 3) & ~3, result = new ArrayBuffer(20 + size + 8 + length), view = new DataView(result), bytes = new Uint8Array(result); view.setUint32(0, 0x46546c67, true); view.setUint32(4, 2, true); view.setUint32(8, result.byteLength, true); view.setUint32(12, size, true); view.setUint32(16, 0x4e4f534a, true); bytes.fill(32, 20, 20 + size); bytes.set(encoded, 20); view.setUint32(20 + size, length, true); view.setUint32(24 + size, 0x004e4942, true); bytes.set(bin, 28 + size); return result;
}
