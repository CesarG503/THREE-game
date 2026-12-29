import { Box3, BufferGeometry, LineBasicMaterial, LineSegments, Matrix3, Matrix4, Mesh, Object3D, Quaternion, Raycaster, Triangle, Vector3 } from "three"
import { PlacementState, type Bounds, type Placement, type Pose } from "../../../server/shared/randomPlacement"

export const RANDOM_AREA = "random_placement_area"
export const AREA_TITLE = "Área de posicionamiento aleatorio"
export const areaDefaults = {
  name: AREA_TITLE, placementSignal: "", surface: "any", spawnRadius: 0, clearance: 0.05,
  alignSurface: true, preventOverlap: true, visibleOnly: true, reveal: true, showArea: false, isTraversable: true
}

const up = new Vector3(0,1,0)
const unit = new Vector3(1,1,1)
const eps = 0.0001
const bounds = (b: Box3): Bounds => [b.min.x,b.min.y,b.min.z,b.max.x,b.max.y,b.max.z]
const settings = (o: Object3D) => ({...areaDefaults,...o.userData.logicProperties})
const areas = (scene: Object3D) => scene.children.filter(o => o.userData.mapObjectType === RANDOM_AREA)
export const hasRandomAreas = (scene?: Object3D) => !!scene?.children.some(o =>
  o.userData.mapObjectType === RANDOM_AREA && o.userData.logicProperties?.placementSignal)

function volume(o: Object3D) {
  o.updateWorldMatrix(true,false)
  const inverse = o.matrixWorld.clone().invert()
  const d = o.userData.originalScale
  const half = new Vector3(d.x,d.y,d.z).multiplyScalar(.5)
  const sphere = d.shapeType === "sphere"
  const inside = (p: Vector3) => sphere ? p.length() <= half.x + eps :
    Math.abs(p.x) <= half.x+eps && Math.abs(p.y) <= half.y+eps && Math.abs(p.z) <= half.z+eps
  const box = new Box3(half.clone().negate(),half.clone()).applyMatrix4(o.matrixWorld)
  return { inverse, half, inside, box }
}

// Draw the intersection of the requested radius and the local footprint.
export function radiusGuide(area: Object3D) {
  const existing = area.children.find(c=>c.userData.radiusGuide) as LineSegments<BufferGeometry,LineBasicMaterial> | undefined
  if (existing) {
    existing.removeFromParent()
    existing.geometry.dispose()
    existing.material.dispose()
  }
  const radius = Number(area.userData.logicProperties?.spawnRadius)
  if (!(radius > 0)) return
  const d = area.userData.originalScale
  const sphere = d.shapeType === "sphere"
  const h = sphere ? 0 : d.y/2
  const points:Vector3[] = []
  const sample = (i:number,y:number) => {
    const a = Math.PI*2*i/96
    const x = Math.sin(a), z = Math.cos(a)
    const r = sphere ? Math.min(radius,d.x/2) : Math.min(radius,d.x/2/Math.abs(x),d.z/2/Math.abs(z))
    return new Vector3(x*r,y,z*r)
  }
  for (let i=0;i<96;i++) {
    points.push(sample(i,-h+.01),sample(i+1,-h+.01))
    if (h && i%2 === 0) points.push(sample(i,h),sample(i+1,h))
    if (h && i%12 === 0) points.push(sample(i,h),sample(i,-h))
  }
  const guide = new LineSegments(new BufferGeometry().setFromPoints(points),
    new LineBasicMaterial({color:0xffdc8a,transparent:true,opacity:.9,depthWrite:false}))
  guide.userData = {radiusGuide:true,ignoreRaycast:true}
  guide.raycast = () => {}
  area.add(guide)
}

export function containingAreas(scene: Object3D, obj: Object3D) {
  const d = obj.userData
  if (!d.isEditableMapObject || !d.uuid || d.mapObjectType === RANDOM_AREA || d.isEditorGroupPivot) return []
  const p = obj.getWorldPosition(new Vector3())
  return areas(scene).filter(area => {
    const v = volume(area)
    return v.inside(p.clone().applyMatrix4(v.inverse))
  })
}

// Prefer an enclosed object over the transparent area face on right-click.
export function editableHit(hits: {object:Object3D}[]) {
  let area
  for (const hit of hits) {
    let target: Object3D | null = hit.object
    while (target && !target.userData.isEditableMapObject) target = target.parent
    if (!target) continue
    if (target.userData.mapObjectType === RANDOM_AREA) {
      area ??= target
      continue
    }
    if (area) {
      const v = volume(area)
      if (!v.inside(target.getWorldPosition(new Vector3()).applyMatrix4(v.inverse)) ||
        target.userData.mapObjectType?.startsWith("environment_")) break
    }
    return {target,hitPart:hit.object}
  }
  return area ? {target:area,hitPart:area} : null
}

function meshBox(mesh: Mesh) {
  if (!mesh.geometry.boundingBox) mesh.geometry.computeBoundingBox()
  if (!mesh.geometry.boundingSphere) mesh.geometry.computeBoundingSphere()
  return mesh.geometry.boundingBox!.clone()
}

function localBounds(obj: Object3D) {
  // Include child offsets (the plate of a button starts at y=0), but never
  // the editor handles, border strokes or the temporary button press offset.
  if (obj.userData.mapObjectType === "interaction_button")
    return new Box3(new Vector3(-.35,0,-.35),new Vector3(.35,.1,.35))
  const inverse = obj.matrixWorld.clone().invert()
  const box = new Box3()
  obj.traverse(child => {
    if (!(child instanceof Mesh) || child.userData.isMapBorder || child.userData.ignoreRaycast) return
    box.union(meshBox(child).applyMatrix4(new Matrix4().multiplyMatrices(inverse,child.matrixWorld)))
  })
  if (box.isEmpty()) {
    const d = obj.userData.originalScale ?? unit
    box.setFromCenterAndSize(new Vector3(),new Vector3(d.x,d.y,d.z))
  }
  return box.applyMatrix4(new Matrix4().makeScale(obj.scale.x,obj.scale.y,obj.scale.z))
}

interface Surface { mesh: Mesh; box: Box3; support: boolean; visible: boolean }
function surfaces(scene: Object3D, excluded: Set<Object3D>) {
  const result: Surface[] = []
  scene.traverse(child => {
    if (!(child instanceof Mesh) || child.userData.isMapBorder || child.userData.ignoreRaycast || !child.geometry.attributes.position) return
    let root: Object3D | null = child
    let visible = true
    while (root) {
      if (excluded.has(root) || root.userData.ignorePlacementRaycast) return
      visible &&= root.visible && !root.userData.invisible
      if (root.userData.isEditableMapObject || root.userData.isGround || root.userData.isMapObject) break
      root = root.parent
    }
    if (!root || root.userData.mapObjectType === RANDOM_AREA) return
    const mats = Array.isArray(child.material) ? child.material : [child.material]
    visible &&= mats.some(m => m.visible && m.opacity > 0)
    const p = root.userData.logicProperties
    if (p?.isTraversable || root.userData.mapObjectType === "checkpoint_collision") return
    result.push({mesh:child,box:meshBox(child).applyMatrix4(child.matrixWorld),visible,
      support: !p?.sequences?.length && !p?.waypoints?.length && !root.userData.vehicleDriver})
  })
  return result
}

// Narrow phase in candidate coordinates. A wall, inclined ramp or the support
// itself can intersect an axis-aligned world box without penetrating the item.
function penetrates(mesh: Mesh, inverse: Matrix4, inner: Box3) {
  const local = new Matrix4().multiplyMatrices(inverse,mesh.matrixWorld)
  const geo = mesh.geometry
  const middle = inner.getCenter(new Vector3()).applyMatrix4(local.clone().invert())
  if (geo.type === "BoxGeometry" && geo.boundingBox!.containsPoint(middle)) return true
  if (geo.type === "SphereGeometry" && geo.boundingSphere?.containsPoint(middle)) return true
  if (geo.type === "CylinderGeometry" && geo.boundingBox!.containsPoint(middle) &&
    Math.hypot(middle.x,middle.z) <= geo.boundingBox!.max.x) return true
  const index = geo.index, vertices = geo.attributes.position!
  const tri = new Triangle()
  const vertex = (v:Vector3, i:number) => v.fromBufferAttribute(vertices,index ? index.getX(i) : i).applyMatrix4(local)
  const count = index?.count ?? vertices.count
  for (let i=0; i+2<count; i+=3) {
    vertex(tri.a,i)
    vertex(tri.b,i+1)
    vertex(tri.c,i+2)
    if (inner.intersectsTriangle(tri)) return true
  }
  return false
}

const directions = [new Vector3(0,-1,0),new Vector3(1,0,0),new Vector3(-1,0,0),
  new Vector3(0,0,1),new Vector3(0,0,-1),new Vector3(0,1,0)]
const corners = [0,1,2,3,4,5,6,7].map(i => new Vector3(i&1 ? 1:-1,i&2 ? 1:-1,i&4 ? 1:-1))

function sampler(area: Object3D, objects: Surface[]) {
  const v = volume(area), p = settings(area)
  const radius = Math.max(0,Number(p.spawnRadius)||0)
  const gap = Math.min(50,Math.max(0,Number(p.clearance)||0))
  const search = v.box.clone().expandByScalar(gap+eps)
  const nearby = objects.filter(s => search.intersectsBox(s.box))
  const supports = nearby.filter(s => s.support && (s.visible || !p.visibleOnly)).map(s=>s.mesh)
  const ray = new Raycaster()
  const span = v.box.getSize(new Vector3()).length()+1
  const random = () => 2*Math.random()-1
  const mode = p.surface
  const dirs = mode === "floor" ? [directions[0]!] : mode === "wall" ? directions.slice(1,5) :
    mode === "ceiling" ? [directions[5]!] : directions
  const inRadius = (point:Vector3) => !radius || Math.hypot(point.x,point.z) <= radius+eps

  function sample() {
    const point = new Vector3(random(),random(),random()).multiply(v.half)
    if (radius) {
      const a = Math.random()*Math.PI*2, r = Math.sqrt(Math.random())*Math.min(radius,Math.hypot(v.half.x,v.half.z))
      point.x = r*Math.cos(a)
      point.z = r*Math.sin(a)
    }
    point.applyMatrix4(area.matrixWorld)
    if (mode === "air") return {point}
    const direction = dirs[Math.floor(Math.random()*dirs.length)]!
    ray.set(point.addScaledVector(direction,-span),direction)
    ray.far = span*2
    for (const hit of ray.intersectObjects(supports,false)) {
      if (!hit.face) continue
      const local = hit.point.clone().applyMatrix4(v.inverse)
      if (!v.inside(local) || !inRadius(local)) continue
      const normal = hit.face.normal.clone().applyNormalMatrix(new Matrix3().getNormalMatrix(hit.object.matrixWorld))
      if (normal.dot(direction) >= -eps || mode === "wall" && Math.abs(normal.y) > .35 ||
        mode === "floor" && normal.y < .35 || mode === "ceiling" && normal.y > -.35) continue
      return {point:hit.point,normal,support:hit.object}
    }
  }

  return (obj: Object3D, limit: number): Placement => {
    const base = localBounds(obj), half = base.getSize(new Vector3()).multiplyScalar(.5)
    const center = base.getCenter(new Vector3())
    const choices: Placement["choices"] = []
    const button = obj.userData.mapObjectType === "interaction_button"
    const align = button || p.alignSurface
    const rotation = obj.quaternion.clone()
    const yAxis = up.clone().applyQuaternion(rotation)
    const original = base.clone().applyMatrix4(new Matrix4().compose(obj.position,rotation,unit))
    const result = {object:obj.userData.uuid,signal:p.placementSignal,original:bounds(original),gap,reveal:p.reveal,overlap:!p.preventOverlap,choices}
    if (mode !== "air" && !supports.length) return result
    for (let i=0; i<limit*8 && choices.length<limit; i++) {
      const hit = sample()
      if (!hit) continue
      const {normal,point,support} = hit
      const q = normal && align ? new Quaternion().setFromUnitVectors(yAxis,normal).multiply(rotation).normalize() : rotation
      const pos = point.clone().sub(center.clone().applyQuaternion(q))
      if (normal) {
        const n = normal.clone().applyQuaternion(q.clone().invert())
        pos.addScaledVector(normal,Math.abs(n.x)*half.x+Math.abs(n.y)*half.y+Math.abs(n.z)*half.z)
      }
      const pose = new Matrix4().compose(pos,q,unit)
      const toArea = new Matrix4().multiplyMatrices(v.inverse,pose)
      if (!inRadius(center.clone().applyMatrix4(toArea)) || !inRadius(pos.clone().applyMatrix4(v.inverse)) ||
        !corners.every(c=>v.inside(c.clone().multiply(half).add(center).applyMatrix4(toArea)))) continue
      if (normal && align) {
        // Check the footprint too, so the plate cannot balance on a thin ledge.
        ray.far = .024
        if (![0,1,2,3].every(k => {
          const a = k*Math.PI/2 + (button ? 0 : Math.PI/4)
          const extent = button ? .97 : 1.37
          const offset = new Vector3(Math.cos(a)*half.x*extent,0,Math.sin(a)*half.z*extent).applyQuaternion(q)
          ray.set(offset.add(point).addScaledVector(normal,.012),normal.clone().negate())
          return ray.intersectObjects(supports,false).length > 0
        })) continue
      }
      const box = base.clone().applyMatrix4(pose)
      if (p.preventOverlap) {
        const expanded = box.clone().expandByScalar(gap)
        const inverse = pose.clone().invert()
        const inside = base.clone().expandByScalar(-eps)
        const clearance = base.clone().expandByScalar(gap-eps)
        if (nearby.some(s => expanded.intersectsBox(s.box) &&
          penetrates(s.mesh,inverse,s.mesh === support ? inside : clearance))) continue
      }
      choices.push({pose:[pos.x,pos.y,pos.z,q.x,q.y,q.z,q.w],bounds:bounds(box)})
    }
    return result
  }
}

export function placementPlan(scene: Object3D, onlySignal?: string) {
  if (!hasRandomAreas(scene)) return []
  scene.updateMatrixWorld(true)
  const groups = new Map<Object3D,Object3D[]>()
  const movers = new Set<Object3D>()
  for (const area of areas(scene)) {
    const p = settings(area)
    if (!p.placementSignal || onlySignal && p.placementSignal !== onlySignal) continue
    const v = volume(area)
    const items = scene.children.filter(o => o.userData.isEditableMapObject && o.userData.uuid &&
      o.userData.mapObjectType !== RANDOM_AREA && o.userData.logicProperties?.randomAreaId === area.userData.uuid &&
      v.inside(o.position.clone().applyMatrix4(v.inverse)))
    if (!items.length) continue
    groups.set(area,items)
    for (const item of items) movers.add(item)
  }
  if (!movers.size) return []
  const obstacles = surfaces(scene,movers)
  const plan: Placement[] = []
  const limit = Math.min(32,Math.floor(7000/movers.size))
  for (const [area,items] of groups) {
    const choose = sampler(area,obstacles)
    for (const obj of items) plan.push(choose(obj,limit))
  }
  return plan
}

export function moveTo(obj: Object3D, pose: Pose) {
  obj.position.fromArray(pose)
  obj.quaternion.fromArray(pose,3)
  obj.updateMatrixWorld(true)
  const body = obj.userData.rigidBody
  if (body?.isValid()) {
    body.setTranslation(obj.position,true)
    body.setRotation(obj.quaternion,true)
    if (body.isKinematic()) {
      body.setNextKinematicTranslation(obj.position)
      body.setNextKinematicRotation(obj.quaternion)
    }
  }
  const road = obj as Object3D & {syncTransformFromMesh?:()=>void}
  road.syncTransformFromMesh?.()
  if (obj.userData.needsBoundsUpdate) (obj as any).bounds?.setFromObject(obj)
}

export function placeInEditor(game: any, signal: string) {
  const scene = game.sceneManager?.scene
  if (!scene || !signal || !scene.children.some((o:Object3D)=>o.userData.mapObjectType === RANDOM_AREA && o.userData.logicProperties?.placementSignal === signal)) return
  const plan = placementPlan(scene,signal)
  const state = new PlacementState(plan)
  state.pulse(signal,()=>game.character?.getPosition ? [{position:game.character.getPosition()}] : [])
  for (const [i,k] of state.snapshot() ?? []) {
    const item = plan[i]!
    const obj = scene.children.find((o:Object3D)=>o.userData.uuid === item.object)
    if (!obj) continue
    if (item.reveal) { obj.visible = true; obj.userData.invisible = false }
    moveTo(obj,item.choices[k]!.pose)
    game.broadcastObjectUpdate?.(obj)
  }
}

// Saving a running map or sending it to a late joiner must preserve its
// authored transforms. The room snapshot supplies the transient poses.
const authored = new WeakMap<Object3D,{position:Vector3; rotation:Object3D["rotation"]}>()
export function placedByArea(obj: Object3D) { return authored.has(obj) }
export function mapTransform(obj: Object3D) { return authored.get(obj) ?? obj }

export class ActivePlacements {
  private moved = new Set<Object3D>()
  private visibility = new Map<Object3D,boolean>()
  private picks = new Map<number,number>()

  install(scene?: Object3D) {
    if (!scene) return
    for (const area of areas(scene)) {
      if (!this.visibility.has(area)) this.visibility.set(area,area.visible)
      area.visible = !!this.visibility.get(area) && !!area.userData.logicProperties?.showArea
    }
  }

  apply(items:Placement[], picks:[number,number][], objects:Map<string,Object3D>) {
    for (const [i,k] of picks) {
      const item = items[i], choice = item?.choices[k]
      const obj = item && objects.get(item.object)
      if (!choice || !obj) continue
      if (!this.moved.has(obj)) {
        authored.set(obj,{position:obj.position.clone(),rotation:obj.rotation.clone()})
        this.moved.add(obj)
      } else if (this.picks.get(i) === k) continue
      this.picks.set(i,k)
      if (item.reveal) {
        if (!this.visibility.has(obj)) this.visibility.set(obj,obj.visible)
        obj.visible = true
      }
      moveTo(obj,choice.pose)
    }
  }

  reset() {
    for (const obj of this.moved) {
      const original = authored.get(obj)
      if (original && obj.parent) {
        const {x,y,z} = original.position
        const q = new Quaternion().setFromEuler(original.rotation)
        moveTo(obj,[x,y,z,q.x,q.y,q.z,q.w])
      }
      authored.delete(obj)
    }
    for (const [obj,visible] of this.visibility) obj.visible = visible
    this.moved.clear()
    this.visibility.clear()
    this.picks.clear()
  }
}
