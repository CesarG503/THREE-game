import * as THREE from "three";

// A cell owns whole triangles. Its actual bounds include all three vertices,
// even on long diagonals, at tile seams and on the underside of a loop.
const CELL = 48;
/** Every cell in view is one draw. A road network as large as a city leaves a handful of faces in each, so its cells grow until they hold about this many. */
const CELL_FACES = 256, LARGEST_CELL = 384;
export const MIN_ROAD_FACES = 2048;

type Cell = { indices: number[]; box: THREE.Box3 };
const BLOCK_SIZE = 128 * 3; // index entries in a leaf of the picking hierarchy

export function roadCells(position: THREE.BufferAttribute | THREE.InterleavedBufferAttribute,
    index?: ArrayLike<number> | null, blocks?: THREE.Box3[], size = CELL) {
    const cells = new Map<number, Cell>();
    const a = new THREE.Vector3(), b = new THREE.Vector3(), c = new THREE.Vector3();
    const count = index?.length ?? position.count;
    for (let i = 0; i < count; i += 3) {
        const ia = index ? index[i]! : i, ib = index ? index[i + 1]! : i + 1, ic = index ? index[i + 2]! : i + 2;
        a.fromBufferAttribute(position, ia);
        b.fromBufferAttribute(position, ib);
        c.fromBufferAttribute(position, ic);
        if (blocks) {
            if (i % BLOCK_SIZE === 0) blocks.push(new THREE.Box3());
            blocks[blocks.length - 1]!.expandByPoint(a).expandByPoint(b).expandByPoint(c);
        }
        const x = Math.round((a.x + b.x + c.x) / (3 * size));
        const y = Math.round((a.y + b.y + c.y) / (3 * size));
        const z = Math.round((a.z + b.z + c.z) / (3 * size));
        const key = (x * 65536 + y) * 65536 + z;
        let cell = cells.get(key);
        if (!cell) {
            cell = { indices: [], box: new THREE.Box3() };
            cells.set(key, cell);
        }
        cell.box.expandByPoint(a).expandByPoint(b).expandByPoint(c);
        cell.indices.push(ia, ib, ic);
    }
    return cells;
}

/** Keep one authoritative mesh for the editor, checkpoints and Rapier.
 * The renderer culls the views independently for each camera and shadow pass.
 * They share the exact vertex attributes, lighting normals, material and UVs. */
export function partitionRoad(mesh: THREE.Mesh) {
    const source = mesh.geometry;
    const position = source.getAttribute("position");
    if (!position || (source.index?.count ?? position.count) < MIN_ROAD_FACES * 3) return;
    const blocks: THREE.Box3[] = [];
    let cells = roadCells(position, source.index?.array, blocks);
    const faces = (source.index?.count ?? position.count) / 3 / cells.size;
    if (cells.size > 64 && faces < CELL_FACES) cells = roadCells(position, source.index?.array, undefined, Math.min(LARGEST_CELL, CELL * Math.sqrt(CELL_FACES / faces)));
    const ranges = [];
    for (let i = 0; i < blocks.length; i += 16) {
        const box = new THREE.Box3(), end = Math.min(i + 16, blocks.length);
        for (let j = i; j < end; j++) box.union(blocks[j]!);
        ranges.push({ box, start: i, end });
    }

    const views = cells.size < 2 ? [] : Array.from(cells.values(), ({ indices, box }) => {
        const geometry = new THREE.BufferGeometry();
        for (const [name, attr] of Object.entries(source.attributes)) geometry.setAttribute(name, attr);
        geometry.setIndex(indices);
        geometry.boundingBox = box;
        geometry.boundingSphere = box.getBoundingSphere(new THREE.Sphere());
        const view = new THREE.Mesh(geometry, mesh.material);
        view.name = "Road sector";
        view.userData.ignoreRaycast = true;
        view.userData.isRoadSector = true;
        view.layers = mesh.layers;
        view.raycast = () => {};
        view.matrixAutoUpdate = false;
        view.castShadow = mesh.castShadow;
        view.receiveShadow = mesh.receiveShadow;
        view.renderOrder = mesh.renderOrder;
        mesh.add(view);
        return view;
    });
    if (views.length) source.setDrawRange(0, 0);

    // Raycast the source in face order, not the render copies. This preserves
    // faceIndex, tie-breaking on seams and non-recursive editor/camera queries.
    const original = mesh.raycast;
    const inverse = new THREE.Matrix4(), ray = new THREE.Ray(), endPoint = new THREE.Vector3();
    const raycast: THREE.Mesh["raycast"] = (raycaster, hits) => {
        inverse.copy(mesh.matrixWorld).invert();
        ray.copy(raycaster.ray).recast(raycaster.near).applyMatrix4(inverse);
        const far = Number.isFinite(raycaster.far)
            ? raycaster.ray.at(raycaster.far, endPoint).applyMatrix4(inverse).distanceTo(ray.origin)
            : Infinity;
        const { start, count } = source.drawRange;
        try {
            for (const range of ranges) {
                if (!ray.intersectsBox(range.box) || range.box.distanceToPoint(ray.origin) > far) continue;
                for (let i = range.start; i < range.end; i++) {
                    const box = blocks[i]!;
                    if (!ray.intersectsBox(box) || box.distanceToPoint(ray.origin) > far) continue;
                    source.setDrawRange(i * BLOCK_SIZE, BLOCK_SIZE);
                    original.call(mesh, raycaster, hits);
                }
            }
        } finally {
            source.setDrawRange(start, count);
        }
    };
    mesh.raycast = raycast;
    source.addEventListener("dispose", function release() {
        source.removeEventListener("dispose", release);
        if (mesh.raycast === raycast) mesh.raycast = original;
        for (const view of views) {
            view.removeFromParent();
            view.geometry.dispose();
        }
    });
}
