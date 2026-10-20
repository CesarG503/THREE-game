import * as THREE from "three";
import RAPIER from "@dimforge/rapier3d-compat";
import { type RoadTrackSettings, calculatePointsCenter, evaluateHeightProfile } from "./RoadTrackData";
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
            if (settings.asphaltColor) {
                ctx.fillStyle = settings.asphaltColor;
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

            // Tint custom texture if asphaltColor is customized
            if (settings.asphaltColor && settings.asphaltColor !== "#1b1c20" && settings.asphaltColor !== "#1c1d22" && settings.asphaltColor !== "#ffffff") {
                ctx.save();
                ctx.globalCompositeOperation = "multiply";
                ctx.fillStyle = settings.asphaltColor;
                ctx.fillRect(0, 0, 1024, 1024);
                ctx.restore();
            }
        } catch (e) {
            ctx.drawImage(customImage, 0, 0, 1024, 1024);
        }
    } else {
        // 1. Base asphalt color (supports any user-defined color: hex, rgb, hsl)
        const baseColor = settings.asphaltColor || "#1b1c20";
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

    // 5. Optional center dashed line
    if (settings.hasCenterLine) {
        ctx.fillStyle = "rgba(244, 246, 250, 0.9)";
        const centerDashW = Math.max(10, Math.round(lineWidthPx * 0.55));
        const centerX = Math.round(512 - centerDashW / 2);
        const dashLen = 68;
        const gapLen = 48;
        for (let y = 0; y < 1024; y += dashLen + gapLen) {
            ctx.fillRect(centerX, y, centerDashW, dashLen);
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
    const rawPoints = settings.points;
    if (!rawPoints || rawPoints.length < 2) {
        return {
            geometry: new THREE.BufferGeometry(),
            totalLength: 0,
            center: centerOffset
        };
    }

    const isClosed = Boolean(settings.closed && rawPoints.length >= 3);

    // Convert points to local space relative to centerOffset
    const vectors = rawPoints.map(p => new THREE.Vector3(
        p.x - centerOffset.x,
        0, // Base horizontal plane
        p.z - centerOffset.z
    ));

    const curve2D = new THREE.CatmullRomCurve3(vectors, isClosed, 'catmullrom', settings.tension ?? 0.5);
    const length2D = curve2D.getLength();

    const resolution = Math.max(0.5, Math.min(5.0, settings.resolution || 1.5));
    const segmentCount = Math.max(24, Math.round(length2D / resolution));

    const halfWidth = (settings.width || 12) / 2;
    const curbHeight = settings.curbHeight ?? 0.22;
    const texSettings = normalizeTextureSettings(settings.textureSettings);
    const fitMode = texSettings.fitMode;
    const tileSize = Math.max(0.2, Number(texSettings.tileSize) || 2.0);
    const textureRepeatDistance = fitMode === "stretch" ? length2D : tileSize * 3.5;

    // Integer repeat count for closed loops guarantees 100% seamless white lines and center dashes
    const numRepeats = isClosed
        ? Math.max(1, Math.round(length2D / textureRepeatDistance))
        : Math.max(1, length2D / textureRepeatDistance);

    const positions: number[] = [];
    const uvs: number[] = [];
    const indices: number[] = [];
    const normals: number[] = [];

    // loopCount = segmentCount + 1: Ring N duplicates Ring 0 in 3D position and normal,
    // but carries UV v = numRepeats so the final quad interpolates smoothly without reverse seam
    const loopCount = segmentCount + 1;

    for (let i = 0; i < loopCount; i++) {
        const u = i / segmentCount;
        const uSample = isClosed ? (u % 1.0) : Math.min(1.0, u);

        const center2D = curve2D.getPointAt(uSample);
        const tangent2D = curve2D.getTangentAt(uSample).normalize();

        // 1. Evaluate elevation profile and continuous slope
        const { height, slope } = evaluateHeightProfile(uSample, settings.heightPoints, isClosed);
        const center3D = new THREE.Vector3(
            center2D.x,
            height - centerOffset.y,
            center2D.y || center2D.z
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
        let B = B0;
        let N = N0;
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
        const safeInnerWidth = turnRate > 0.005
            ? Math.min(halfWidth, Math.max(halfWidth * 0.65, 0.85 / turnRate))
            : halfWidth;
        const leftW = crossTurnY > 0 ? safeInnerWidth : halfWidth;
        const rightW = crossTurnY < 0 ? safeInnerWidth : halfWidth;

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
        normals.push(N.x, N.y, N.z);

        // Vertex 1: Top Right (Road surface)
        positions.push(rightTop.x, rightTop.y, rightTop.z);
        uvs.push(1.0, vCoord);
        normals.push(N.x, N.y, N.z);

        // Vertex 2: Bottom Left (Curb skirt)
        positions.push(leftBottom.x, leftBottom.y, leftBottom.z);
        uvs.push(0.0, vCoord);
        normals.push(-B.x, -B.y, -B.z);

        // Vertex 3: Bottom Right (Curb skirt)
        positions.push(rightBottom.x, rightBottom.y, rightBottom.z);
        uvs.push(1.0, vCoord);
        normals.push(B.x, B.y, B.z);
    }

    // Connect rings with quads (two triangles per quad)
    for (let i = 0; i < segmentCount; i++) {
        const curRing = i * 4;
        const nextRing = (i + 1) * 4;

        // Top road surface: Normal points UP/surface (+N)
        indices.push(curRing + 0, nextRing + 0, curRing + 1);
        indices.push(curRing + 1, nextRing + 0, nextRing + 1);

        // Left curb skirt: Normal points OUTWARDS (left)
        indices.push(curRing + 0, curRing + 2, nextRing + 0);
        indices.push(curRing + 2, nextRing + 2, nextRing + 0);

        // Right curb skirt: Normal points OUTWARDS (right)
        indices.push(curRing + 1, nextRing + 1, curRing + 3);
        indices.push(curRing + 3, nextRing + 1, nextRing + 3);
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
    geometry.setAttribute("normal", new THREE.Float32BufferAttribute(normals, 3));
    geometry.setIndex(indices);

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

    const positions = mesh.geometry.getAttribute("position");
    if (!positions || positions.count === 0) return null;

    const vertices = new Float32Array(positions.count * 3);
    for (let i = 0; i < positions.count; i++) {
        vertices.set([positions.getX(i), positions.getY(i), positions.getZ(i)], i * 3);
    }

    const indices = mesh.geometry.index
        ? new Uint32Array(mesh.geometry.index.array)
        : Uint32Array.from({ length: positions.count }, (_, i) => i);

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

    world.createCollider(colliderDesc, rigidBody);
    mesh.userData.rigidBody = rigidBody;

    return rigidBody;
}
