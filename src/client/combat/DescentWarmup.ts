import * as T from 'three';
import { fireLook } from '../../../server/shared/vortexFire';
import type { Vortex } from '../../../server/shared/vortex';
import type { Art } from './VortexVisual';
import { HybridFire } from '../effects/HybridFire';
import { uploadRubble } from '../magic/RiftSurface';

type Program = NonNullable<T.WebGLRenderer['info']['programs']>[number] & { isReady?: () => boolean };

// Three links programs on compile, but uniform and attribute reflection is
// lazy. Spread that first-use work over the shot, never render a preview.
export class DescentWarmup {
  private fire?: HybridFire;
  private work?: Generator<void>;
  constructor(game: any, v: Vortex, burst: () => T.Group, blast: () => T.Group, effects: T.Group) {
    this.work = this.prepare(game, v, burst, blast, effects);
  }
  private pending = new Set<Program>();
  private collect(renderer: T.WebGLRenderer, materials: Iterable<T.Material>) {
    for (const material of materials) {
      const program = (renderer.properties.get(material) as { currentProgram?: Program }).currentProgram;
      if (program) this.pending.add(program);
    }
  }
  overlay(fx: ReturnType<Art[3]['default']>, game: any) {
    const renderer = game.sceneManager.renderer;
    this.collect(renderer, fx.prewarmOverlay(renderer));
    this.collect(renderer, game.impacts?.prewarm?.(renderer) ?? []);
  }
  step() {
    try {
      if (this.work) {
        if (this.work.next().done) this.work = undefined;
        return;
      }
      for (const program of this.pending) {
        if (!program.program) {
          this.pending.delete(program);
          continue;
        }
        if (program.isReady?.() === false) continue;
        this.pending.delete(program);
        program.getUniforms();
        break;
      }
    } catch (e) {
      this.work = undefined;
      this.pending.clear();
      console.warn('Se cargarán los efectos de la espada al usarlos', e);
    }
  }
  dispose() {
    this.work?.return(undefined);
    this.fire?.dispose();
  }
  private *prepare(game: any, v: Vortex, burst: () => T.Group, blast: () => T.Group, effects: T.Group) {
    const { renderer, camera, scene }: { renderer: T.WebGLRenderer; camera: T.Camera; scene: T.Scene } =
      game.sceneManager;
    const compile = (root: T.Object3D, target = scene) =>
      this.collect(renderer, renderer.compile(root, camera, target));
    compile(burst());
    yield;
    compile(blast());
    yield;
    if (v.options.fire > 0) {
      this.fire = new HybridFire({
        cells: [{ x: 0, y: 0, z: 0, at: 0 }],
        start: 0,
        end: v.options.fire * 1000,
        size: 1,
        look: fireLook(v.options),
      });
      compile(this.fire);
      yield;
    }
    // The sword already belongs to the live scene. Avoid counting its
    // point light twice when compiling the hidden meshes.
    const meshes = new T.Group();
    meshes.children = effects.children.filter((child) => !(child instanceof T.Light));
    compile(meshes);
    yield;
    const channel = game.rifts.preparedChannel?.(v.id);
    if (channel) compile(channel);
    yield;
    yield* uploadRubble(renderer);
    if (this.fire) {
      HybridFire.upload(renderer);
      yield;
    }

    // Ash introduces linear fog in maps with clear skies. Build its variants
    // against a separate scene with the same lighting. No visible mist is
    // switched on and the live scene keeps its current weather.
    if (v.options.impactClimate?.profile.enabled && !(scene.fog instanceof T.Fog)) {
      const target = new T.Scene();
      target.fog = new T.Fog(0, 1, 2);
      target.environment = scene.environment;
      const group = new T.Group(),
        seen = new Set<Program>();
      function collect(o: T.Object3D) {
        if (o instanceof T.Light) {
          if (o.visible) target.children.push(o);
          return;
        }
        const material = (o as T.Mesh).material;
        if (!material || Array.isArray(material) || !('fog' in material) || !material.fog || seen.size >= 48)
          return;
        const key = (renderer.properties.get(material) as { currentProgram?: Program }).currentProgram;
        if (!key || seen.has(key)) return;
        seen.add(key);
        // Compile a leaf with the same instancing, skin and geometry flags,
        // without reparenting the object or traversing whole prefab trees.
        const leaf = Object.create(o);
        leaf.children = [];
        group.children.push(leaf);
      }
      scene.traverseVisible(collect);
      effects.traverse((o) => {
        if (!(o instanceof T.Light)) collect(o);
      });
      channel?.traverse(collect);
      const leaves = group.children;
      for (let i = 0; i < leaves.length; i += 4) {
        group.children = leaves.slice(i, i + 4);
        compile(group, target);
        yield;
      }
    }
  }
}
