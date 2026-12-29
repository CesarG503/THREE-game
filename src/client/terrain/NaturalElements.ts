import { activeMix, mixtureFor, plants } from '../weather/BiomeManager';
import { WindManager, windMaterial } from '../weather/WindManager';
import { proceduralRock } from './ProceduralRock';
import * as THREE from 'three';
import { grassHash } from './GrassTileData';
import { terrainSurface } from './TerrainVolume';
import { chooseRegion, oasisRadius } from './WorldBiomes';
import { plot } from './BiomeProfiles';
import { valleyInstances } from './ValleyFoliage';
import { natureShape } from './NatureShapes';
import { ezPrototype, leafTexture } from './TreePrototypes';
import type { Species } from './TreePrototypes';
import type { Instance } from './ValleyFoliage';
import type { Shape } from './NatureShapes';
import type { TerrainField } from './TerrainField';
import type { TerrainBounds, TerrainSettings } from './TerrainSettings';

const treeKinds = new Set<Shape>(['fir', 'acacia', 'tree', 'cypress', 'autumn']);
const foliageColors: Record<Species, number> = {
  tree: 0x88bb41,
  fir: 0x408359,
  cypress: 0x4f784c,
  acacia: 0x9ab543,
  autumn: 0xf39230,
};
const inBounds = (b: TerrainBounds, x: number, z: number) => x >= b.minX && x < b.maxX && z >= b.minZ && z < b.maxZ;
const tau = Math.PI * 2;

function* scatter(field: TerrainField, b: TerrainBounds): Generator<void, Map<Shape, Instance[]>> {
  const s = field.settings,
    biome = s.biome;
  const batches = new Map<Shape, Instance[]>();
  const mix = activeMix(s);
  const options = Object.keys(plants) as (keyof typeof plants)[];
  const weights = options.map((k) => mix?.[k] ?? 0);
  const total = Math.max(
    100,
    weights.reduce((a, b) => a + b, 0),
  );
  if (!s.world.enabled && !mix?.enabled && biome === 'classic' && s.valley)
    return new Map<Shape, Instance[]>(valleyInstances(field, b));
  if (
    !s.world.enabled &&
    !mix?.enabled &&
    biome === 'classic' &&
    ((s.treeStyle === 'polygon' && !s.natureByLandscape[s.landscapeName]) || !s.grassEnabled)
  )
    return batches;
  const add = (type: Shape, item: Instance) => {
    if (!batches.has(type)) batches.set(type, []);
    batches.get(type)!.push(item);
  };
  const gap =
    Math.max(
      s.chunkSize / 32,
      s.world.enabled ? 2.24 : biome === 'temperate' ? 1.98 : biome === 'savanna' ? 3.05 : 2.24,
    ) / Math.sqrt(s.natureDensity);
  for (let j = Math.floor(b.minZ / gap); j * gap < b.maxZ; j++) {
    yield;
    for (let i = Math.floor(b.minX / gap); i * gap < b.maxX; i++) {
      const rng = (n: number) => grassHash(i, j, field.settings.seed + n);
      const x = (i + 0.1 + 0.8 * rng(7)) * gap,
        z = (j + 0.1 + 0.8 * rng(13)) * gap;
      if (!inBounds(b, x, z) || Math.hypot(x, z) < 2.5) continue;
      const p = field.sample(x, z),
        s = p.regions ? chooseRegion(p.regions, rng(201)) : field.settings,
        biome = s.biome,
        mix = activeMix(s),
        cavity = field.cavity(x, z, p.regions),
        t = rng(1),
        a = rng(2);
      if(p.fracture>0)continue;
      if (p.path > 0.06 || p.grassMask === 0 || p.sand + p.rock + p.gravel + p.dirt > 0.6) continue;
      const {
        height: y,
        dx,
        dz,
      } = terrainSurface(field, b, x, z, cavity ? (cavity.floor + cavity.roof) * 0.5 : Infinity);
      const slope = Math.hypot(dx, dz);
      const wet = s.waterEnabled && p.water > 0.1 ? s.waterLevel - y : -Infinity;
      const cutAt = (h: number) =>
        field.cutsAt(x, z).some((c) => Math.hypot(x - c.x, h - c.height, z - c.z) < c.radius + 0.7);
      const put = (kind: Shape, size: number, at = y, tint = 0xffffff) => {
        add(kind, {
          x,
          y: at,
          z,
          angle: tau * rng(5),
          size,
          tint: new THREE.Color(tint).multiplyScalar(0.81 + 0.38 * rng(9)),
        });
      };
      if (
        biome === 'caves' &&
        cavity &&
        cavity.roof < p.height - 0.35 &&
        cavity.roof - cavity.floor > 4 &&
        !cutAt(cavity.roof) &&
        rng(18) < 0.62
      )
        put('stalactite', Math.min(0.46 + 1.37 * rng(17), (cavity.roof - cavity.floor - 2.35) / 2), cavity.roof + 0.2);
      if (cutAt(y) || (s.snowEnabled && y > s.snowLine + s.snowBlend)) continue;
      if (biome === 'wetlands' && wet > 0) {
        if (wet < 0.75 && t < 0.66) put('reeds', 0.8 + a * 0.65);
        else if (wet > 0.15 && t > 0.71) put('lily', 0.64 + a, s.waterLevel + 0.035);
        continue;
      }
      if (wet > 0.02) continue;
      // Use a separate random stream for the mixture so changing one slider
      // never changes the scatter grid or the terrain underneath it.
      if (biome === 'desert') {
        const basin = oasisRadius(s, x, z);
        if (basin < 1.45 && slope < 0.83 && t < Math.min(0.85, s.world.flora * 0.015)) {
          put(rng(413) < 0.36 ? 'palm' : 'agave', 0.74 + 0.57 * a);
          continue;
        }
        if (slope < 0.71 && t < s.world.flora * 0.0027) {
          const u = rng(412);
          put(u < 0.075 ? 'acacia' : u < 0.38 ? 'saguaro' : u < 0.65 ? 'prickly' : 'agave', 0.51 + 0.79 * a);
          continue;
        }
        if (!mix?.enabled) continue;
      }
      if (mix?.enabled) {
        const local = p.regions ? options.map((k) => mix[k]) : weights;
        let pick =
          rng(405) *
          (p.regions
            ? Math.max(
                100,
                local.reduce((a, b) => a + b, 0),
              )
            : total);
        const choice = options[local.findIndex((w) => (pick -= w) < 0)];
        if (choice === 'rocks') put('stone', 0.37 + 1.08 * a);
        else if (choice === 'pebbles') put('pebble', 0.075 + 0.18 * a);
        else if (slope < 0.92 && (biome !== 'fields' || plot(s, x, z) < 0.15)) {
          if (choice === 'trees') {
            const tree =
              biome === 'savanna' || biome === 'desert'
                ? 'acacia'
                : biome === 'wetlands'
                  ? 'cypress'
                  : s.landscapeName === 'Montañas alpinas'
                    ? 'fir'
                    : biome === 'jungle'
                      ? 'tree'
                      : rng(22) < 0.4
                        ? 'fir'
                        : biome === 'temperate'
                          ? 'autumn'
                          : 'tree';
            put(tree, 0.69 + 0.78 * a);
          } else if (choice === 'bamboo') put('bamboo', 0.64 + 0.65 * a);
          else if (choice === 'flowers')
            put('flowers', 0.58 + a * 0.77, y, t < 0.4 ? 0xffca83 : t < 0.6 ? 0xddaaff : 0xffffff);
          else if (choice === 'moss') put('moss', 0.49 + a * 0.96);
        }
        // Retain the defining formations of the biome.
        if (biome === 'volcanic' && !choice && t < 0.15) put('basalt', 0.45 + 2.1 * a);
        if (biome === 'caves' && cavity && !choice && t < 0.34) put('crystals', 0.46 + a);
        continue;
      }
      if (slope > 1.2) {
        if (t < 0.28 && biome !== 'caves') put('stone', 0.65 + a * 1.25);
        continue;
      }
      switch (biome) {
        case 'caves':
          if (cavity && t < 0.34 && slope < 0.68)
            put('crystals', 0.46 + a * 0.98, y, rng(4) < 0.55 ? 0x96ccff : 0xffa334);
          else if (t < 0.52) put('stone', 0.18 + a * 0.52);
          break;
        case 'wetlands':
          if (t < 0.24) {
            put('cypress', 0.8 + a * 0.76);
            put('roots', 0.8 + a * 0.76);
          } else if (t < 0.53) put('moss', 0.5 + a);
          else if (t < 0.67) put('reeds', 0.4 + a * 0.53);
          break;
        case 'savanna':
          if (t < 0.09 && slope < 0.5) put('acacia', 0.68 + a * 0.73);
          else if (t < 0.17) put('stone', 0.31 + a * 1.18);
          else if (t < 0.28) put('bush', 0.48 + a * 0.49, y, 0xfbd074);
          break;
        case 'fields':
          if (plot(s, x, z) > 0.15) break;
          if (t < 0.085 && wet < -0.5) put('tree', 0.72 + a * 0.47);
          else if (t < 0.19) put('bush', 0.61 + a * 0.85);
          else if (t < 0.41) put('flowers', 0.71 + a * 0.56);
          break;
        case 'coast':
          if (wet < -3.1 && t < 0.18) put(rng(3) < 0.67 ? 'fir' : 'tree', 0.75 + a * 0.52);
          else if (t < 0.22) put('stone', 0.15 + a * (slope > 0.6 ? 1.55 : 0.61));
          else if (wet < -2.9 && t < 0.36) put('bush', 0.48 + 0.62 * a);
          break;
        case 'mesas':
          if (t < 0.16) put('stone', 0.28 + a * 0.82);
          else if (t < 0.26) put('bush', 0.27 + a * 0.51, y, 0xffc577);
          else if (t < 0.276) put('acacia', 0.5 + a * 0.33);
          break;
        case 'temperate':
          if (t < 0.36 && slope < 0.8) {
            const conifer = rng(23) < 0.34;
            put(
              conifer ? 'fir' : 'autumn',
              0.85 + a * 0.65,
              y,
              conifer ? 0xffffff : rng(12) < 0.5 ? 0xffaa74 : 0xffffd8,
            );
            if (rng(17) < 0.35) put('roots', 0.48 + a * 0.34);
          } else if (t < 0.52) put('bush', 0.48 + 0.55 * a);
          else if (t < 0.8 && slope < 0.28) put('litter', 0.84 + a * 0.47);
          else if (t > 0.91) {
            put('stone', 0.65 + a * 0.5);
            put('moss', 0.55 + a * 0.52, y + 0.47 + 0.39 * a);
          }
          break;
        case 'volcanic':
          if (t < 0.145) put('basalt', 0.45 + 2.1 * a);
          else if (t < 0.46) put('stone', 0.19 + a * 0.58);
          break;
        default:
          if (t < 0.13 && field.grassDensity(x, z, slope, b, p) > 0.28) put(a > 0.5 ? 'fir' : 'tree', 0.82 + a * 0.53);
      }
    }
  }
  if (s.world.enabled ? s.world.weights['Campo y praderas'] : biome === 'fields') {
    const spacing = Math.max(0.78, s.chunkSize / 48) / Math.sqrt(s.natureDensity);
    for (let j = Math.floor(b.minZ / spacing); j * spacing < b.maxZ; j++) {
      yield;
      for (let i = Math.floor((b.minX + 0.18 * j * spacing) / spacing); (i - 0.18 * j) * spacing < b.maxX; i++) {
        const x = (i - 0.18 * j) * spacing,
          z = j * spacing;
        if (!inBounds(b, x, z) || plot(s, x, z) < 0.65) continue;
        const p = field.sample(x, z);
        if (p.regions && chooseRegion(p.regions, grassHash(i, j, s.seed + 125)).biome !== 'fields') continue;
        if (
          p.path > 0.08 ||
          p.grassMask !== null ||
          field.cutsAt(x, z).some((c) => Math.hypot(c.x - x, c.z - z) < c.radius + 0.3)
        )
          continue;
        if (s.waterEnabled && p.water > 0.1 && p.height <= s.waterLevel) continue;
        const { height: y, dx, dz } = terrainSurface(field, b, x, z);
        if (Math.hypot(dx, dz) < 0.64)
          add('wheat', {
            x,
            y,
            z,
            size: 0.82 + 0.4 * grassHash(i, j, s.seed),
            angle: i * 3.8,
            tint: new THREE.Color(0xffffe5),
          });
      }
    }
  }
  return batches;
}

/** Instances own only transforms and colors. The pool owns shared materials and prototypes. */
export class NaturalElements {
  private shapes = new Map<string, THREE.BufferGeometry>();
  private ez = new Map<Species, ReturnType<typeof ezPrototype>>();
  private seed = -1;
  private solid = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.87, side: THREE.DoubleSide });
  private crystal = new THREE.MeshStandardMaterial({
    vertexColors: true,
    roughness: 0.21,
    metalness: 0.19,
    side: THREE.DoubleSide,
  });
  private bark = new THREE.MeshStandardMaterial({ color: 0x6d4733, roughness: 0.97 });
  private leaves = new THREE.MeshStandardMaterial({ side: THREE.DoubleSide, alphaTest: 0.39, roughness: 0.84 });
  private flexible = this.solid.clone();
  private shadowMaterials = new Map<THREE.Material, THREE.MeshDepthMaterial>();
  private rockKey = '';
  private rock = mixtureFor('custom').rock;
  constructor(
    private stone: THREE.Material,
    wind = new WindManager(),
  ) {
    for (const [plant, flutter] of [
      [this.flexible, 0.085],
      [this.bark, 0],
      [this.leaves, 0.11],
    ] as const) {
      const depth = new THREE.MeshDepthMaterial({ depthPacking: THREE.RGBADepthPacking });
      windMaterial(plant, wind, flutter);
      windMaterial(depth, wind, flutter);
      this.shadowMaterials.set(plant, depth);
    }
    this.crystal.onBeforeCompile = (shader) => {
      shader.fragmentShader = shader.fragmentShader.replace(
        '#include <emissivemap_fragment>',
        'totalEmissiveRadiance += diffuseColor.rgb*0.84;',
      );
    };
  }
  private clearTrees() {
    for (const pair of this.ez.values())
      for (const lod of [pair.near, pair.mid]) {
        lod.branches.dispose();
        lod.leaves.dispose();
      }
    this.ez.clear();
  }
  private geometry(kind: Shape, mid = false) {
    const key = kind + (mid ? '-mid' : '');
    if (!this.shapes.has(key))
      this.shapes.set(
        key,
        kind === 'stone' || kind === 'pebble'
          ? proceduralRock(this.seed, this.rock, kind === 'pebble', mid)
          : natureShape(kind, mid),
      );
    return this.shapes.get(key)!;
  }
  *build(field: TerrainField, bounds: TerrainBounds): Generator<void, THREE.InstancedMesh[]> {
    const s = field.settings;
    const out: THREE.InstancedMesh[] = [];
    if (!s.foliage || !s.natureDensity) return out;
    if (this.seed !== s.seed) {
      this.clearTrees();
      this.seed = s.seed;
    }
    const rock = activeMix(s)?.rock ?? this.rock;
    const key = JSON.stringify([s.seed, rock.faces, rock.irregularity, rock.erosion, rock.flatten]);
    if (key !== this.rockKey) {
      for (const [id, g] of this.shapes)
        if (id.startsWith('stone') || id.startsWith('pebble')) {
          g.dispose();
          this.shapes.delete(id);
        }
      this.rockKey = key;
    }
    this.rock = rock;
    const obj = new THREE.Object3D();
    const emit = (
      kind: string,
      items: Instance[],
      near: THREE.BufferGeometry,
      mid: THREE.BufferGeometry,
      mat: THREE.Material,
      range: number,
      tint = 0xffffff,
    ) => {
      const mesh = new THREE.InstancedMesh(near, mat, items.length);
      const color = new THREE.Color(tint);
      items.forEach((p, i) => {
        obj.position.set(p.x, p.y, p.z);
        obj.rotation.y = p.angle;
        obj.scale.setScalar(p.size);
        const mineral = kind === 'stone' || kind === 'pebble';
        if (mineral) {
          obj.scale.multiplyScalar(rock.size);
          obj.scale.x *= 0.83 + 0.34 * grassHash(Math.floor(p.x * 19), Math.floor(p.z * 19), s.seed + 4);
          obj.scale.z *= 0.8 + 0.4 * grassHash(Math.floor(p.x * 19), Math.floor(p.z * 19), s.seed + 6);
        }
        obj.updateMatrix();
        mesh.setMatrixAt(i, obj.matrix);
        const tint = mineral ? new THREE.Color() : p.tint.clone();
        if (mineral) {
          const v = ((grassHash(Math.floor(p.x * 17), Math.floor(p.z * 17), s.seed + 5) - 0.5) * rock.variation) / 100;
          tint.setRGB(1 + v * 1.25, 1 + v, 1 + 0.61 * v);
        }
        mesh.setColorAt(i, tint.multiply(color));
      });
      mesh.name = kind;
      mesh.userData = { ignorePlacementRaycast: true, range };
      mesh.raycast = () => {};
      mesh.castShadow = !['pebble', 'litter', 'lily', 'flowers', 'moss', 'wheat'].includes(kind);
      mesh.customDepthMaterial = this.shadowMaterials.get(mat);
      mesh.receiveShadow = true;
      this.lods.set(mesh, { near, mid });
      out.push(mesh);
    };
    const batches = yield* scatter(field, bounds);
    for (const [kind, all] of batches) {
      yield;
      let items = all;
      const isTree = treeKinds.has(kind);
      if (isTree && s.treeStyle !== 'polygon') {
        const species = kind as Species,
          selected: Instance[] = [];
        items = [];
        for (const item of all) {
          const ez =
            s.treeStyle === 'ez' ||
            grassHash(Math.floor(item.x * 17), Math.floor(item.z * 17), s.seed + 90) < s.ezRatio;
          (ez ? selected : items).push(item);
        }
        if (selected.length) {
          if (!this.leaves.map) this.leaves.map = leafTexture();
          if (!this.ez.has(species)) this.ez.set(species, ezPrototype(species, s.seed));
          const { near, mid } = this.ez.get(species)!;
          emit('ez-' + kind + '-branches', selected, near.branches, mid.branches, this.bark, 98);
          emit('ez-' + kind + '-leaves', selected, near.leaves, mid.leaves, this.leaves, 98, foliageColors[species]);
        }
      }
      if (!items.length) continue;
      const small = [
        'agave',
        'prickly',
        'pebble',
        'litter',
        'moss',
        'lily',
        'flowers',
        'wheat',
        'reeds',
        'roots',
      ].includes(kind);
      const flexible = isTree || ['palm', 'agave', 'bamboo', 'flowers', 'wheat', 'reeds', 'bush'].includes(kind);
      const material =
        kind === 'stone' || kind === 'pebble'
          ? this.stone
          : kind === 'crystals'
            ? this.crystal
            : flexible
              ? this.flexible
              : this.solid;
      emit(
        kind,
        items,
        this.geometry(kind),
        this.geometry(kind, true),
        material,
        kind === 'stone' ? Infinity : small ? s.grassMaxDistance : kind === 'bush' ? 54 : 95,
      );
    }
    return out;
  }
  private lods = new WeakMap<THREE.InstancedMesh, { near: THREE.BufferGeometry; mid: THREE.BufferGeometry }>();
  update(mesh: THREE.InstancedMesh, distance: number, s: TerrainSettings) {
    mesh.visible = distance < mesh.userData.range;
    const lod = this.lods.get(mesh)!;
    const next = distance < Math.min(24, s.grassMaxDistance * 0.54) ? lod.near : lod.mid;
    if (mesh.geometry !== next) {
      mesh.geometry = next;
      mesh.boundingSphere = null;
      mesh.boundingBox = null;
    }
  }
  dispose() {
    this.clearTrees();
    for (const shape of this.shapes.values()) shape.dispose();
    this.shapes.clear();
    this.solid.dispose();
    this.flexible.dispose();
    for (const material of this.shadowMaterials.values()) material.dispose();
    this.shadowMaterials.clear();
    this.crystal.dispose();
    this.bark.dispose();
    this.leaves.map?.dispose();
    this.leaves.dispose();
  }
}
