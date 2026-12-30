import * as THREE from 'three';
import { blockType, horizontal, shortId, type State } from './Catalog';
import { axisBlock } from './Families';
import { structureCellAt } from './StructureMesh';

const up = new THREE.Vector3(0, 1, 0);
export function automaticKey(id: string) {
  if (id.endsWith('_stairs')) return 'shape';
  if (id.endsWith('_slab')) return 'type';
  if (id.endsWith('_trapdoor')) return 'half';
  if (id.endsWith('_door')) return 'hinge';
  if (axisBlock(id) || id === 'chain') return 'axis';
  if (id === 'lantern' || id === 'soul_lantern') return 'hanging';
  if (id.endsWith('_button') || id === 'lever' || id === 'grindstone') return 'face';
  if (id === 'lightning_rod' || id === 'end_rod' || id === 'amethyst_cluster' || id.endsWith('_amethyst_bud'))
    return 'facing';
  if (id === 'pointed_dripstone') return 'vertical_direction';
  if (id.endsWith('_sign') && !id.endsWith('_hanging_sign')) return 'mount';
  return '';
}

// Resolve once from the face under the cursor. The preview and the saved instance use the
// same state. Never write the inferred shape into the hotbar item.
export function placementState(
  id: string,
  configured: State = {},
  hit: THREE.Intersection,
  turn: number,
): State {
  id = shortId(id);
  const key = automaticKey(id);
  if (!key || configured[key] !== undefined || !hit.face) return configured;
  const normal = hit.face.normal.clone().transformDirection(hit.object.matrixWorld);
  const target =
    hit.object.userData.mapObjectType === blockType
      ? {
          id: hit.object.userData.logicProperties.blockId,
          state: hit.object.userData.logicProperties.blockState || {},
          center: hit.object.position,
        }
      : structureCellAt(hit.object.parent, hit.point, normal);
  // Work in the new block's coordinate system even after R or a rotated resource-pack variant.
  const yaw =
    ((turn + Math.max(0, horizontal.indexOf(configured.facing as (typeof horizontal)[number]))) * Math.PI) /
    2;
  const localNormal = normal.applyAxisAngle(up, yaw);
  const local = target ? hit.point.clone().sub(target.center).applyAxisAngle(up, yaw) : null;
  const wall = Math.abs(localNormal.y) < 0.5;
  const surface = wall ? 'wall' : localNormal.y < 0 ? 'ceiling' : 'floor';
  const high = surface === 'ceiling' || (wall && !!local && local.y > 0);
  const state = { ...configured };
  switch (key) {
    case 'shape': {
      state.shape = 'straight';
      if (target?.id.endsWith('_stairs') && local) {
        // On a side face the new high quarter must touch the stair we clicked.
        const side = (Math.abs(localNormal.x) > 0.5 ? -localNormal.x : local.x) < 0 ? 'left' : 'right';
        // The low tread continues into an inside turn. The high tread ends in an outside turn.
        const upper = target.state.half === 'top';
        const low = upper ? local.y > -0.001 : local.y < 0.001;
        state.shape = (low ? 'inner_' : 'outer_') + side;
      }
      break;
    }
    case 'hinge':
      state.hinge = target?.id.endsWith('_door') && target.state.hinge !== 'right' ? 'right' : 'left';
      break;
    case 'type':
    case 'half':
      state[key] = high ? 'top' : 'bottom';
      break;
    case 'axis':
      state.axis = wall ? (Math.abs(localNormal.x) > Math.abs(localNormal.z) ? 'x' : 'z') : 'y';
      break;
    case 'hanging':
      state.hanging = String(surface === 'ceiling');
      break;
    case 'vertical_direction':
      state[key] = surface === 'ceiling' ? 'down' : 'up';
      break;
    case 'face':
    case 'mount':
    case 'facing': {
      if (key !== 'facing') state[key] = key === 'mount' && !wall ? 'floor' : surface;
      if (wall)
        state.facing =
          Math.abs(localNormal.x) > Math.abs(localNormal.z)
            ? localNormal.x > 0
              ? 'east'
              : 'west'
            : localNormal.z > 0
              ? 'south'
              : 'north';
      else if (key === 'facing') state.facing = surface === 'floor' ? 'up' : 'down';
      break;
    }
  }
  return state;
}
