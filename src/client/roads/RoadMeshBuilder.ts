import { zoneResource } from "../map/MapVisualZones";
import { registerRoadDebug } from "./RoadColliderDebug";
import { registerLoopAssist } from "./LoopAssist";
import { jumpRings } from "./RoadJumps";
import { loopPath } from "./RoadLoops";
import { buildCityGeometry } from "./CityStreetGeometry";
import { distance } from "./CityStreetNetwork";
import { createRoadCurve, evaluateRoadHeight } from "./RoadPathPlanner";
import * as THREE from "three";
import RAPIER from "@dimforge/rapier3d-compat";
import { type RoadTrackSettings, calculatePointsCenter } from "./RoadTrackData";
import { normalizeTextureSettings } from "../utils/TextureMapping";

/**
 * Creates procedural high-resolution road texture with crisp white border stripes.
 * If customImage is provided, it tiles the custom texture on the road surface with the white lines on top.
 */
export function createAsphaltRoadTexture(settings: RoadTrackSettings, customImage: CanvasImageSource | null = null): THREE.CanvasTexture {
    const canvas = document.createElement("canvas");
    canvas.width = 1024;
    canvas.height = 1024;
    const ctx = canvas.getContext("2d");
    if (!ctx) {
        return new THREE.CanvasTexture(canvas);
    }

    const hasBaseColor = Boolean(settings.asphaltColor && settings.asphaltColor !== "none" && settings.asphaltColor.trim() !== "");

    if (customImage) {
        // Tile custom texture onto the road surface supporting all texture settings
        const texSettings = normalizeTextureSettings(settings.textureSettings);
        const repX = Math.max(0.05, Number(texSettings.repeatX) || 1);
        const repY = Math.max(0.05, Number(texSettings.repeatY) || 1);
        const rotDeg = Number(texSettings.rotation || 0) + Number(texSettings.globalRotation || 0);
        const offX = (Number(texSettings.offsetX) || 0) * 1024;
        const offY = (Number(texSettings.offsetY) || 0) * 1024;

        try {
            // Base background
            if (hasBaseColor) {
                ctx.fillStyle = settings.asphaltColor!;
                ctx.fillRect(0, 0, 1024, 1024);
            } else {
                ctx.fillStyle = "#1b1c20";
                ctx.fillRect(0, 0, 1024, 1024);
            }

            const pattern = ctx.createPattern(customImage as any, "repeat");
            if (pattern) {
                const matrix = new DOMMatrix();
                matrix.translateSelf(offX, offY);
                if (rotDeg !== 0) {
                    matrix.rotateSelf(rotDeg);
                }
                const imgW = (customImage as any).naturalWidth || (customImage as any).width || 256;
                const imgH = (customImage as any).naturalHeight || (customImage as any).height || 256;
                const scaleX = (1024 / repX) / imgW;
                const scaleY = (1024 / repY) / imgH;
                matrix.scaleSelf(scaleX, scaleY);
                if (typeof pattern.setTransform === "function") {
                    pattern.setTransform(matrix);
                }
                ctx.fillStyle = pattern;
                ctx.fillRect(0, 0, 1024, 1024);
            } else {
                ctx.drawImage(customImage, 0, 0, 1024, 1024);
            }

            // Tint custom texture only if a custom base color is explicitly selected
            if (hasBaseColor && settings.asphaltColor !== "#1b1c20" && settings.asphaltColor !== "#1c1d22" && settings.asphaltColor !== "#ffffff") {
                ctx.save();
                ctx.globalCompositeOperation = "multiply";
                ctx.fillStyle = settings.asphaltColor!;
                ctx.fillRect(0, 0, 1024, 1024);
                ctx.restore();
            }
        } catch (e) {
            ctx.drawImage(customImage, 0, 0, 1024, 1024);
        }
    } else {
        // 1. Base asphalt color (supports any user-defined color: hex, rgb, hsl, or default if none)
        const baseColor = hasBaseColor ? settings.asphaltColor! : "#1b1c20";
        ctx.fillStyle = baseColor;
        ctx.fillRect(0, 0, 1024, 1024);

        // 2. Realistic multi-frequency asphalt aggregate / noise grain
        const imgData = ctx.getImageData(0, 0, 1024, 1024);
        const data = imgData.data;
        const len = data.length;
        for (let i = 0; i < len; i += 4) {
            const noise = (Math.random() - 0.5) * 28;
            data[i] = Math.max(0, Math.min(255, data[i] + noise));
            data[i + 1] = Math.max(0, Math.min(255, data[i + 1] + noise));
            data[i + 2] = Math.max(0, Math.min(255, data[i + 2] + noise));
        }
        ctx.putImageData(imgData, 0, 0);

        // 3. Subtle tire track aggregate gradient
        const grad = ctx.createLinearGradient(0, 0, 1024, 0);
        grad.addColorStop(0.0, "rgba(0,0,0,0.22)");
        grad.addColorStop(0.2, "rgba(255,255,255,0.04)");
        grad.addColorStop(0.5, "rgba(0,0,0,0.10)");
        grad.addColorStop(0.8, "rgba(255,255,255,0.04)");
        grad.addColorStop(1.0, "rgba(0,0,0,0.22)");
        ctx.fillStyle = grad;
        ctx.fillRect(0, 0, 1024, 1024);
    }

    // 4. Solid crisp white outer and inner border lines (matching Image 3)
    const lineWidthPx = Math.max(18, Math.round(1024 * (settings.whiteLineWidth || 0.035)));
    const lineInsetPx = Math.max(24, Math.round(1024 * (settings.whiteLineInset || 0.07)));
    const lineColor = settings.whiteLineColor || "#f4f6fa";

    ctx.fillStyle = lineColor;

    // Left border line
    ctx.fillRect(lineInsetPx, 0, lineWidthPx, 1024);

    // Right border line
    ctx.fillRect(1024 - lineInsetPx - lineWidthPx, 0, lineWidthPx, 1024);

    // 5. Optional center line (dashed or continuous when gap is 0)
    if (settings.hasCenterLine) {
        const gapVal = settings.centerLineGapLength !== undefined ? Number(settings.centerLineGapLength) : 45;
        const dashVal = Math.max(8, Number(settings.centerLineDashLength ?? 60));
        const widthMultiplier = Math.max(0.05, Number(settings.centerLineWidth ?? 0.55));
        const centerDashW = Math.max(3, Math.round(lineWidthPx * widthMultiplier));
        const centerX = Math.round(512 - centerDashW / 2);
        const centerColor = settings.centerLineColor || "#f4f6fa";

        ctx.fillStyle = centerColor;

        if (gapVal <= 0) {
            // Gap is 0: Draw a complete, continuous solid center line
            ctx.fillRect(centerX, 0, centerDashW, 1024);
        } else {
            // Dashed line: Fit an integer number of cycles seamlessly across the 1024px repeat
            const targetCycle = Math.max(16, dashVal + gapVal);
            const numCycles = Math.max(1, Math.round(1024 / targetCycle));
            const cycleLen = 1024 / numCycles;
            const actualDashLen = Math.max(4, cycleLen * (dashVal / targetCycle));

            for (let c = 0; c < numCycles; c++) {
                ctx.fillRect(centerX, Math.round(c * cycleLen), centerDashW, Math.round(actualDashLen));
            }
        }
    }

    const texture = new THREE.CanvasTexture(canvas);
    texture.wrapS = THREE.ClampToEdgeWrapping;
    texture.wrapT = THREE.RepeatWrapping;
    texture.generateMipmaps = true;
    texture.minFilter = THREE.LinearMipmapLinearFilter;
    texture.magFilter = THREE.LinearFilter;
    texture.anisotropy = 8;
    texture.needsUpdate = true;

    return texture;
}

/**
 * Builds BufferGeometry for the road mesh (road surface + side curbs).
 * All vertices are generated in LOCAL space centered around (0,0,0) of the road object.
 *
 * Guarantees:
 * 1. True 3D tangent vectors that account for continuous slope and elevation changes.
 * 2. Perfect seam-free loop closure on closed circuits: texture, white lines and curbs align seamlessly.
 * 3. Curvature-adaptive inner edge width clamping: eliminates folding/bowtie self-intersections.
 */
export function buildRoadGeometry(
    settings: RoadTrackSettings,
    centerOffset: { x: number; y: number; z: number } = { x: 0, y: 0, z: 0 }
): { geometry: THREE.BufferGeometry; totalLength: number; center: { x: number; y: number; z: number } } {
    if (settings.city) {
        const city = settings.city;
        const totalLength = city.streets.reduce((sum, s) => sum + distance(s.a, s.b), 0)
            + city.roundabouts.reduce((sum, r) => sum + 2 * Math.PI * r.radius, 0);
        return { geometry: buildCityGeometry(city), totalLength, center: centerOffset };
    }
    const rawPoints = settings.points;
    if (!rawPoints || rawPoints.length < 2) {
        return {
            geometry: new THREE.BufferGeometry(),
            totalLength: 0,
            center: centerOffset
        };
    }

    const isClosed = Boolean(settings.closed && rawPoints.length >= 3);

    const curve2D = createRoadCurve(settings, centerOffset);
    const length2D = curve2D.getLength();

    const resolution = Math.max(0.25, Math.min(settings.pathVersion === 1 ? Math.min(1, settings.width / 6) : 5.0, settings.resolution || 1.5));
    const path = settings.loops?.length || settings.banks?.length ? loopPath(settings, centerOffset) : undefined;
    const travel = path?.length ?? length2D;
    const segmentCount = Math.max(24, Math.round(travel / (path || settings.jumps?.length ? Math.min(resolution, 0.4) : resolution)));
    const { gaps, stations } = jumpRings(settings.jumps, segmentCount, path?.travelU ?? (u=>u));

    const halfWidth = (settings.width || 12) / 2;
    const curbHeight = settings.curbHeight ?? 0.22;
    const texSettings = normalizeTextureSettings(settings.textureSettings);
    const fitMode = texSettings.fitMode;
    const tileSize = Math.max(0.2, Number(texSettings.tileSize) || 2.0);
    const textureRepeatDistance = fitMode === "stretch" ? travel : tileSize * 3.5;

    // Integer repeat count for closed loops guarantees 100% seamless white lines and center dashes
    const numRepeats = isClosed
        ? Math.max(1, Math.round(travel / textureRepeatDistance))
        : Math.max(1, travel / textureRepeatDistance);

    const positions: number[] = [];
    const uvs: number[] = [];
    const indices: number[] = [];

    // loopCount = segmentCount + 1: Ring N duplicates Ring 0 in 3D position and normal,
    // but carries UV v = numRepeats so the final quad interpolates smoothly without reverse seam
    const loopCount = segmentCount + 1;

    for (let i = 0; i < loopCount; i++) {
        const u = stations.get(i) ?? i / segmentCount;
        const uSample = isClosed ? (u % 1.0) : Math.min(1.0, u);

        let center3D: THREE.Vector3, B: THREE.Vector3, N: THREE.Vector3;
        let leftW = halfWidth, rightW = halfWidth;
        if (path) {
            ({ center3D, B, N } = path.frame(uSample));
        } else {
            const center2D = curve2D.getPointAt(uSample);
            const tangent2D = curve2D.getTangentAt(uSample).normalize();

            // 1. Evaluate elevation profile and continuous slope
            const { height, slope } = evaluateRoadHeight(uSample, settings, length2D);
            center3D = new THREE.Vector3(
                center2D.x,
                height - centerOffset.y,
                center2D.z
            );

            // 2. True 3D Tangent Vector incorporating slope
            const dy_ds = slope / Math.max(1.0, length2D);
            const T = new THREE.Vector3(tangent2D.x, dy_ds, tangent2D.z).normalize();

            // 3. Level transverse binormal (perpendicular to T in horizontal plane)
            const B0 = new THREE.Vector3(-tangent2D.z, 0, tangent2D.x).normalize();

            // 4. True surface normal perpendicular to B0 and T
            const N0 = new THREE.Vector3().crossVectors(B0, T).normalize();

            // 5. Apply Banking Angle (Peralte)
            const bankRad = (settings.banking || 0) * (Math.PI / 180);
            B = B0;
            N = N0;
            if (Math.abs(bankRad) > 0.001) {
                const cosB = Math.cos(bankRad);
                const sinB = Math.sin(bankRad);
                B = B0.clone().multiplyScalar(cosB).add(N0.clone().multiplyScalar(sinB)).normalize();
                N = B0.clone().multiplyScalar(-sinB).add(N0.clone().multiplyScalar(cosB)).normalize();
            }

            // 6. Curvature-adaptive inner curb clamping to prevent bowtie overlap
            const lookAheadU = isClosed ? ((uSample + 0.015) % 1.0) : Math.min(1.0, uSample + 0.015);
            const aheadT = curve2D.getTangentAt(lookAheadU).normalize();
            const crossTurnY = tangent2D.x * aheadT.z - tangent2D.z * aheadT.x;
            const sampleDist = 0.015 * length2D;
            const turnRate = Math.abs(crossTurnY) / Math.max(0.1, sampleDist);

            // If turn is sharp, clamp the inner side so consecutive inner vertices never cross backwards
            const safeInnerWidth = settings.pathVersion !== 1 && turnRate > 0.005
                ? Math.min(halfWidth, Math.max(halfWidth * 0.65, 0.85 / turnRate))
                : halfWidth;
            leftW = crossTurnY > 0 ? safeInnerWidth : halfWidth;
            rightW = crossTurnY < 0 ? safeInnerWidth : halfWidth;
        }

        // 7. Calculate 4 cross-section vertices:
        // Top Left, Top Right, Bottom Left, Bottom Right
        const leftTop = center3D.clone().sub(B.clone().multiplyScalar(leftW));
        const rightTop = center3D.clone().add(B.clone().multiplyScalar(rightW));
        const leftBottom = leftTop.clone().sub(N.clone().multiplyScalar(curbHeight));
        const rightBottom = rightTop.clone().sub(N.clone().multiplyScalar(curbHeight));

        const vCoord = u * numRepeats;

        // Vertex 0: Top Left (Road surface)
        positions.push(leftTop.x, leftTop.y, leftTop.z);
        uvs.push(0.0, vCoord);

        // Vertex 1: Top Right (Road surface)
        positions.push(rightTop.x, rightTop.y, rightTop.z);
        uvs.push(1.0, vCoord);

        // Vertex 2: Bottom Left (Curb skirt)
        positions.push(leftBottom.x, leftBottom.y, leftBottom.z);
        uvs.push(0.0, vCoord);

        // Vertex 3: Bottom Right (Curb skirt)
        positions.push(rightBottom.x, rightBottom.y, rightBottom.z);
        uvs.push(1.0, vCoord);
    }

    // A single diagonal across a twisting deck makes the tire hit alternating
    // ramps. Subdivide across the width as well, keeping the four edge samples
    // at the front of the buffer for checkpoints, terrain and recovery.
    const lanes = settings.banks?.length ? Math.min(16, Math.max(2, Math.ceil(settings.width))) : 1;
    const deckIndex = (ring: number, lane: number) => lane === 0 ? ring * 4 :
        lane === lanes ? ring * 4 + 1 : loopCount * 4 + ring * (lanes - 1) + lane - 1;
    if (lanes > 1) for (let i = 0; i < loopCount; i++) {
        for (let lane = 1; lane < lanes; lane++) {
            const fraction = lane / lanes;
            for (let axis = 0; axis < 3; axis++) {
                const k = i * 12 + axis;
                positions.push(THREE.MathUtils.lerp(positions[k]!, positions[k + 3]!, fraction));
            }
            uvs.push(fraction, (stations.get(i) ?? i / segmentCount) * numRepeats);
        }
    }

    // Connect rings with quads (two triangles per quad)
    for (let i = 0; i < segmentCount; i++) {
        if (gaps.some(g => i>=g.first && i<g.last)) continue;
        const curRing = i * 4;
        const nextRing = (i + 1) * 4;

        // Top road surface: Counter-clockwise winding ensures normal points UP (+Y/surface)
        for (let lane = 0; lane < lanes; lane++) {
            const a = deckIndex(i, lane), b = deckIndex(i, lane + 1);
            const c = deckIndex(i + 1, lane), d = deckIndex(i + 1, lane + 1);
            indices.push(a, b, c, b, d, c);
        }

        indices.push(curRing + 2, nextRing + 2, curRing + 3);
        indices.push(curRing + 3, nextRing + 2, nextRing + 3);

        // Left curb skirt: Outward facing normal
        indices.push(curRing + 0, nextRing + 0, curRing + 2);
        indices.push(nextRing + 0, nextRing + 2, curRing + 2);

        // Right curb skirt: Outward facing normal
        indices.push(curRing + 1, curRing + 3, nextRing + 1);
        indices.push(curRing + 3, nextRing + 3, nextRing + 1);
    }

    // The collision mesh and the visible road share this index buffer.
    for (const { first, last } of gaps) {
        const a = first*4, b = last*4;
        indices.push(a,a+1,a+2, a+1,a+3,a+2, b,b+2,b+1, b+1,b+2,b+3);
    }
    // End caps for open roads
    if (!isClosed && loopCount >= 2) {
        // Start cap (ring 0)
        indices.push(0, 2, 1);
        indices.push(1, 2, 3);

        // End cap (last ring)
        const lastRing = segmentCount * 4;
        indices.push(lastRing + 0, lastRing + 1, lastRing + 2);
        indices.push(lastRing + 1, lastRing + 3, lastRing + 2);
    }

    const geometry = new THREE.BufferGeometry();
    geometry.setAttribute("position", new THREE.Float32BufferAttribute(positions, 3));
    geometry.setAttribute("uv", new THREE.Float32BufferAttribute(uvs, 2));
    geometry.setIndex(indices);

    geometry.userData.roadLength = travel;
    geometry.userData.roadRings = loopCount;
    if (gaps.length) {
        geometry.userData.jumpGaps = gaps;
        geometry.userData.jumpStations = stations;
    }
    if (path) {
        geometry.userData.loopSpans = path.spans;
        geometry.userData.bankSpans = settings.banks?.map(b => ({
            start: path.travelU(b.start) * travel, end: path.travelU(b.end) * travel, assist: b.assist
        }));
    }
    geometry.computeVertexNormals();
    geometry.computeBoundingBox();
    geometry.computeBoundingSphere();

    return { geometry, totalLength: length2D, center: centerOffset };
}

/**
 * Creates full 3D Road Mesh with texture material
 */
export function buildRoadMesh(settings: RoadTrackSettings, center: { x: number; y: number; z: number }): THREE.Mesh {
    const { geometry } = buildRoadGeometry(settings, center);
    const texture = createAsphaltRoadTexture(settings);

    const material = new THREE.MeshStandardMaterial({
        map: texture,
        roughness: 0.85,
        metalness: 0.08,
        side: THREE.DoubleSide
    });

    const mesh = new THREE.Mesh(geometry, material);
    mesh.position.set(center.x, center.y, center.z);
    mesh.castShadow = true;
    mesh.receiveShadow = true;
    mesh.name = settings.name || "RoadTrack";

    return mesh;
}

/**
 * Builds or updates RAPIER trimesh collider for smooth vehicle drivability
 */
export function buildRoadCollider(mesh: THREE.Mesh, world: any): any {
    if (!world || !RAPIER || !mesh.geometry) return null;

    if (mesh.userData.rigidBody) {
        try {
            const canRemove = typeof mesh.userData.rigidBody.isValid !== "function" || mesh.userData.rigidBody.isValid();
            if (canRemove) {
                world.removeRigidBody(mesh.userData.rigidBody);
            }
        } catch (e) { }
        mesh.userData.rigidBody = null;
    }

    const positions = mesh.geometry.getAttribute("position");
    if (!positions || positions.count < 3) return null;

    const vertices = new Float32Array(positions.count * 3);
    for (let i = 0; i < positions.count; i++) {
        const vx = positions.getX(i), vy = positions.getY(i), vz = positions.getZ(i);
        vertices[i * 3] = Number.isFinite(vx) ? vx : 0;
        vertices[i * 3 + 1] = Number.isFinite(vy) ? vy : 0;
        vertices[i * 3 + 2] = Number.isFinite(vz) ? vz : 0;
    }

    const rawIndices = mesh.geometry.index
        ? mesh.geometry.index.array
        : Uint32Array.from({ length: positions.count }, (_, i) => i);

    // Filter out degenerate / zero-area triangles so Rapier FIX_INTERNAL_EDGES never panics in Rust WASM
    const filtered = new Uint32Array(rawIndices.length);
    let count = 0;
    for (let i = 0; i + 2 < rawIndices.length; i += 3) {
        const a = rawIndices[i], b = rawIndices[i + 1], c = rawIndices[i + 2];
        if (a === b || b === c || a === c) continue;
        const ax = vertices[a * 3], ay = vertices[a * 3 + 1], az = vertices[a * 3 + 2];
        const bx = vertices[b * 3], by = vertices[b * 3 + 1], bz = vertices[b * 3 + 2];
        const cx = vertices[c * 3], cy = vertices[c * 3 + 1], cz = vertices[c * 3 + 2];
        const abx = bx - ax, aby = by - ay, abz = bz - az;
        const acx = cx - ax, acy = cy - ay, acz = cz - az;
        const nx = aby * acz - abz * acy;
        const ny = abz * acx - abx * acz;
        const nz = abx * acy - aby * acx;
        if (nx * nx + ny * ny + nz * nz > 1e-10) {
            filtered[count++] = a;
            filtered[count++] = b;
            filtered[count++] = c;
        }
    }
    if (count < 3) return null;
    const indices = filtered.subarray(0, count);

    mesh.updateMatrixWorld(true);

    const bodyDesc = RAPIER.RigidBodyDesc.fixed()
        .setTranslation(mesh.position.x, mesh.position.y, mesh.position.z)
        .setRotation(mesh.quaternion);

    const rigidBody = world.createRigidBody(bodyDesc);
    const colliderDesc = RAPIER.ColliderDesc.trimesh(
        vertices,
        indices,
        RAPIER.TriMeshFlags ? RAPIER.TriMeshFlags.FIX_INTERNAL_EDGES : undefined
    );

    // High friction for vehicles and motorbikes to grip road securely
    colliderDesc.setFriction(1.3);
    colliderDesc.setRestitution(0.05);

    const collider = world.createCollider(colliderDesc, rigidBody);
    registerRoadDebug(collider, indices.length / 3);
    registerLoopAssist(collider, mesh);
    mesh.userData.rigidBody = rigidBody;
    for (const part of mesh.children) {
        if (!(part instanceof THREE.Mesh) || !part.userData.roadStructure) continue;
        const position = part.geometry.getAttribute("position");
        if (position.count < 3) continue;
        const triangles = Uint32Array.from({ length: position.count }, (_, i) => i);
        const structure = world.createCollider(RAPIER.ColliderDesc.trimesh(new Float32Array(position.array), triangles)
            .setFriction(0.9), rigidBody);
        registerRoadDebug(structure, triangles.length / 3);
    }

    return rigidBody;
}

/**
 * Creates high-res 2-row checkered racing finish line texture.
 * Ensures 100% square 1:1 aspect ratio cells matching real racing start/finish lines.
 */
export function createCheckeredFinishLineTexture(asphaltColor: string | null = null, numCols: number = 16): THREE.CanvasTexture {
    const cols = Math.max(4, numCols);
    const rows = 2;
    const cellPixelSize = 64;
    const canvas = document.createElement("canvas");
    canvas.width = cols * cellPixelSize;
    canvas.height = rows * cellPixelSize;
    const ctx = canvas.getContext("2d");
    if (!ctx) return new THREE.CanvasTexture(canvas);

    const darkColor = (asphaltColor && asphaltColor !== "none" && asphaltColor.trim() !== "") ? asphaltColor : "#141518";
    const whiteColor = "#ffffff";

    for (let r = 0; r < rows; r++) {
        for (let c = 0; c < cols; c++) {
            const isWhite = (c + r) % 2 === 0;
            ctx.fillStyle = isWhite ? whiteColor : darkColor;
            ctx.fillRect(c * cellPixelSize, r * cellPixelSize, cellPixelSize, cellPixelSize);
        }
    }

    const texture = new THREE.CanvasTexture(canvas);
    texture.wrapS = THREE.ClampToEdgeWrapping;
    texture.wrapT = THREE.ClampToEdgeWrapping;
    texture.generateMipmaps = true;
    texture.minFilter = THREE.LinearMipmapLinearFilter;
    texture.magFilter = THREE.LinearFilter;
    texture.anisotropy = 8;
    texture.needsUpdate = true;
    return texture;
}

/**
 * Builds 3D finish line mesh positioned along the track contour.
 * Fully accounts for elevation, continuous slope, Catmull-Rom curvature and banking (peralte).
 */
export function buildFinishLineMesh(
    settings: RoadTrackSettings,
    centerOffset: { x: number; y: number; z: number } = { x: 0, y: 0, z: 0 },
    scene?: THREE.Scene
): THREE.Mesh | null {
    if (!settings.hasFinishLine || !settings.points || settings.points.length < 2) {
        return null;
    }

    const rawPoints = settings.points;
    const isClosed = Boolean(settings.closed && rawPoints.length >= 3);
    const curve2D = createRoadCurve(settings, centerOffset);
    const length2D = curve2D.getLength();
    const uCenter = typeof settings.finishLineDistanceNorm === "number" ? settings.finishLineDistanceNorm : 0.0;

    const roadWidth = settings.width || 12;
    const halfWidth = roadWidth / 2;
    const lineWidthRatio = settings.whiteLineWidth || 0.035;
    const lineInsetRatio = settings.whiteLineInset || 0.07;
    // Inset from road edges so the checkered stripe sits neatly between the white border lines
    const borderSpan = (lineInsetRatio + lineWidthRatio) * roadWidth;
    const finishSpan = Math.max(1.0, halfWidth - borderSpan);

    const finishLen = Math.max(0.6, Number(settings.finishLineWidth) || 1.4);
    const halfLen = finishLen / 2;
    const deltaU = halfLen / Math.max(1.0, length2D);
    const liftN = 0.015; // 15mm lift above road to avoid Z-fighting

    // Dynamic columns: cell width = cell height = finishLen / 2
    const totalPhysicalWidth = finishSpan * 2;
    const cellH = finishLen / 2;
    let numCols = Math.max(4, Math.round(totalPhysicalWidth / cellH));
    if (numCols % 2 !== 0) numCols++; // Even columns for clean alternating borders

    const path = settings.loops?.length || settings.banks?.length ? loopPath(settings, centerOffset) : undefined;
    // Evaluates the exact road surface frame (position, tangent, binormal, normal with banking)
    const getRoadSurfaceFrame = (uVal: number) => {
        let uSample = uVal;
        if (isClosed) {
            uSample = ((uVal % 1.0) + 1.0) % 1.0;
        } else {
            uSample = Math.max(0, Math.min(1.0, uVal));
        }

        if (path) return path.frame(path.travelU(uSample));
        const center2D = curve2D.getPointAt(uSample);
        const tangent2D = curve2D.getTangentAt(uSample).normalize();

        // 1. Evaluate elevation profile and continuous slope at this exact uSample
        const { height, slope } = evaluateRoadHeight(uSample, settings, length2D);
        const center3D = new THREE.Vector3(
            center2D.x,
            height - centerOffset.y,
            center2D.z
        );

        // 2. True 3D Tangent Vector incorporating slope (identical to buildRoadGeometry)
        const dy_ds = slope / Math.max(1.0, length2D);
        const T = new THREE.Vector3(tangent2D.x, dy_ds, tangent2D.z).normalize();

        // 3. Level transverse binormal (perpendicular to T in horizontal plane)
        const B0 = new THREE.Vector3(-tangent2D.z, 0, tangent2D.x).normalize();

        // 4. True surface normal perpendicular to B0 and T
        const N0 = new THREE.Vector3().crossVectors(B0, T).normalize();

        // 5. Apply Banking Angle (Peralte) identical to buildRoadGeometry
        const bankRad = (settings.banking || 0) * (Math.PI / 180);
        let B = B0;
        let N = N0;
        if (Math.abs(bankRad) > 0.001) {
            const cosB = Math.cos(bankRad);
            const sinB = Math.sin(bankRad);
            B = B0.clone().multiplyScalar(cosB).add(N0.clone().multiplyScalar(sinB)).normalize();
            N = B0.clone().multiplyScalar(-sinB).add(N0.clone().multiplyScalar(cosB)).normalize();
        }

        return { center3D, T, B, N };
    };

    // Sample the back and front cross sections along the curve
    const frameBack = getRoadSurfaceFrame(uCenter - deltaU);
    const frameFront = getRoadSurfaceFrame(uCenter + deltaU);

    // 4 corners of finish line ribbon in local coordinates hugging the road
    const pBL = frameBack.center3D.clone()
        .sub(frameBack.B.clone().multiplyScalar(finishSpan))
        .add(frameBack.N.clone().multiplyScalar(liftN));
    const pBR = frameBack.center3D.clone()
        .add(frameBack.B.clone().multiplyScalar(finishSpan))
        .add(frameBack.N.clone().multiplyScalar(liftN));
    const pTL = frameFront.center3D.clone()
        .sub(frameFront.B.clone().multiplyScalar(finishSpan))
        .add(frameFront.N.clone().multiplyScalar(liftN));
    const pTR = frameFront.center3D.clone()
        .add(frameFront.B.clone().multiplyScalar(finishSpan))
        .add(frameFront.N.clone().multiplyScalar(liftN));

    const positions = [
        pTL.x, pTL.y, pTL.z, // 0: Top Left
        pTR.x, pTR.y, pTR.z, // 1: Top Right
        pBL.x, pBL.y, pBL.z, // 2: Bottom Left
        pBR.x, pBR.y, pBR.z  // 3: Bottom Right
    ];

    const uvs = [
        0, 0,
        1, 0,
        0, 1,
        1, 1
    ];

    const normals = [
        frameFront.N.x, frameFront.N.y, frameFront.N.z,
        frameFront.N.x, frameFront.N.y, frameFront.N.z,
        frameBack.N.x, frameBack.N.y, frameBack.N.z,
        frameBack.N.x, frameBack.N.y, frameBack.N.z
    ];

    const indices = [
        0, 2, 1,
        1, 2, 3
    ];

    const geom = new THREE.BufferGeometry();
    geom.setAttribute("position", new THREE.Float32BufferAttribute(positions, 3));
    geom.setAttribute("uv", new THREE.Float32BufferAttribute(uvs, 2));
    geom.setAttribute("normal", new THREE.Float32BufferAttribute(normals, 3));
    geom.setIndex(indices);

    const mat = new THREE.MeshStandardMaterial({
        roughness: 0.6,
        metalness: 0.1,
        side: THREE.DoubleSide,
        polygonOffset: true,
        polygonOffsetFactor: -2,
        polygonOffsetUnits: -2
    });

    const mesh = new THREE.Mesh(geom, mat);
    zoneResource(scene, mesh, "finish", signal => {
        mesh.material.map = createCheckeredFinishLineTexture(settings.asphaltColor || null, numCols);
        mesh.material.needsUpdate = true;
        signal.addEventListener("abort", () => {
            mesh.material.map?.dispose();
            mesh.material.map = null;
            mesh.material.needsUpdate = true;
        }, { once: true });
    });
    mesh.name = "FinishLine";
    mesh.receiveShadow = true;
    mesh.userData = {
        isRoadTrack: true,
        isMapObject: true,
        mapObjectType: "road_track"
    };
    return mesh;
}
