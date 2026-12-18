import { zoneResource, hasMapZones } from "../map/MapVisualZones";
import { zoneTexture } from "../map/MapZoneTexture";
import { partitionRoad } from "./RoadSpatial";
import { syncRoadCheckpoints } from "./RoadCheckpoints";
import { readAnimatedTexture } from "../fx/AnimatedTextureSettings";
import { prepareAnimatedMaterial } from "../fx/AnimatedTextureRuntime";
import { installGalleryMaterial } from "../fx/ProceduralGallery";
import { buildCityPaint } from "./CityStreetGeometry";
import { buildRoadStructures, clearRoadStructures } from "./RoadStructures";
import * as THREE from "three";
import { updateMapBorder, clearMapBorder } from "../utils/MapObjectBorder";
import RAPIER from "@dimforge/rapier3d-compat";
import { type RoadTrackSettings, type RoadPoint, getDefaultRoadSettings, calculatePointsCenter } from "./RoadTrackData";
import { buildRoadGeometry, createAsphaltRoadTexture, buildRoadCollider, buildFinishLineMesh, createCheckeredFinishLineTexture } from "./RoadMeshBuilder";
import { normalizeTextureSettings } from "../utils/TextureMapping";

export class RoadTrackObject extends THREE.Mesh {
    public game: any;
    public roadSettings: RoadTrackSettings;
    public finishLineMesh: THREE.Mesh | null = null;
    private world: any;
    private cityPaint: THREE.Mesh<THREE.BufferGeometry, THREE.MeshBasicMaterial> | null = null;


    constructor(settings: Partial<RoadTrackSettings> = {}, game: any = null, uuid?: string) {
        const fullSettings: RoadTrackSettings = { ...getDefaultRoadSettings(), ...settings };
        
        // 1. Calculate horizontal XZ center of track; keep local Y at 0 so worldPosition.y rests cleanly above ground
        const center = calculatePointsCenter(fullSettings.points);
        center.y = 0;

        // 2. Build local geometry centered around (0,0,0)
        const { geometry } = buildRoadGeometry(fullSettings, center);
        const managed = hasMapZones(game?.sceneManager?.scene ?? game?.scene);
        const texture = fullSettings.city || managed ? null : createAsphaltRoadTexture(fullSettings);

        const material = new THREE.MeshStandardMaterial({
            map: texture,
            vertexColors: !!fullSettings.city,
            roughness: 0.85,
            metalness: 0.08,
            side: THREE.DoubleSide
        });

        super(geometry, material);

        if (fullSettings.worldPosition) {
            this.position.set(fullSettings.worldPosition.x, fullSettings.worldPosition.y, fullSettings.worldPosition.z);
        } else {
            this.position.set(center.x, fullSettings.elevation ?? 0.25, center.z);
            fullSettings.worldPosition = { x: this.position.x, y: this.position.y, z: this.position.z };
        }

        if (fullSettings.worldRotation) {
            this.rotation.set(fullSettings.worldRotation.x, fullSettings.worldRotation.y, fullSettings.worldRotation.z);
            this.quaternion.setFromEuler(this.rotation);
        } else {
            fullSettings.worldRotation = { x: this.rotation.x, y: this.rotation.y, z: this.rotation.z };
        }

        this.game = game;
        this.world = game?.world || null;
        this.roadSettings = fullSettings;

        this.castShadow = true;
        this.receiveShadow = true;
        this.name = fullSettings.name || "Pista 1";

        const objectUuid = uuid || THREE.MathUtils.generateUUID();

        // Standard MapObject userData flags
        this.userData = {
            isEditableMapObject: true,
            isMapObject: true,
            isRoadTrack: true,
            mapObjectType: "road_track",
            customName: fullSettings.name || "Pista 1",
            uuid: objectUuid,
            roadSettings: fullSettings,
            position: { x: this.position.x, y: this.position.y, z: this.position.z },
            rotation: { x: this.rotation.x, y: this.rotation.y, z: this.rotation.z },
            logicProperties: {
                isRoadTrack: true,
                ...fullSettings
            },
            color: fullSettings.asphaltColor || "#1c1d22",
            opacity: 1.0,
            originalScale: { x: 1, y: 1, z: 1 },
            texturePath: fullSettings.texturePath || null,
            textureAssetId: fullSettings.textureAssetId || null,
            textureSettings: normalizeTextureSettings(fullSettings.textureSettings || null),
            trackCenter: center
        };

        partitionRoad(this);
        if (managed) this.refreshTexture();
        this.updateCityPaint();
        this.rebuildRoadPhysics();

        // Create finish line mesh if enabled
        if (fullSettings.hasFinishLine) {
            this.finishLineMesh = buildFinishLineMesh(fullSettings, center, game?.sceneManager?.scene ?? game?.scene);
            if (this.finishLineMesh) {
                this.add(this.finishLineMesh);
            }
        }
    }

    /**
     * Returns the track control points in WORLD coordinates
     */
    public getWorldPoints(): RoadPoint[] {
        return this.roadSettings.points.map(p => ({
            ...p,
            x: p.x,
            y: p.y || 0,
            z: p.z
        }));
    }

    /**
     * Updates track geometry, texture and physics in real time as the user edits
     */
    public updateRoad(newSettings: Partial<RoadTrackSettings>, options: { skipPhysics?: boolean; skipTexture?: boolean } = {}) {
        const next = { ...this.roadSettings, ...newSettings };
        // Build before committing so a failed geometry edit preserves the previous mesh.
        const center = calculatePointsCenter(next.points);
        center.y = 0;
        const { geometry } = buildRoadGeometry(next, center);
        this.roadSettings = next;
        this.userData.roadSettings = this.roadSettings;
        this.userData.logicProperties = { ...this.userData.logicProperties, ...this.roadSettings };
        if (newSettings.name) {
            this.name = newSettings.name;
            this.userData.customName = newSettings.name;
        }
        if (newSettings.asphaltColor) {
            this.userData.color = newSettings.asphaltColor;
        }
        if (newSettings.textureSettings) {
            this.userData.textureSettings = normalizeTextureSettings(newSettings.textureSettings);
        }
        if (newSettings.texturePath !== undefined) {
            this.userData.texturePath = newSettings.texturePath;
        }
        if (newSettings.textureAssetId !== undefined) {
            this.userData.textureAssetId = newSettings.textureAssetId;
        }

        // Only an explicit transform edit may replace the current mesh pose.
        // The gizmo can move the mesh without updating the cached road settings.
        if (newSettings.worldPosition) {
            this.position.set(
                newSettings.worldPosition.x,
                newSettings.worldPosition.y,
                newSettings.worldPosition.z
            );
        }

        if (newSettings.worldRotation) {
            this.rotation.set(
                newSettings.worldRotation.x,
                newSettings.worldRotation.y,
                newSettings.worldRotation.z
            );
        }

        this.syncTransformFromMesh(false);

        // Center is used purely as horizontal offset to center BufferGeometry around (0,0,0)
        this.userData.trackCenter = center;

        // 2. Rebuild Geometry
        const oldGeom = this.geometry;
        this.geometry = geometry;
        updateMapBorder(this);
        this.updateCityPaint();
        if (oldGeom) oldGeom.dispose();
        partitionRoad(this);

        // 3. Rebuild texture (skip during live height/drag preview when asphalt look didn't change)
        if (!options.skipTexture) {
            this.refreshTexture();
        }

        // 3b. Rebuild Finish Line Mesh
        try {
            if (this.finishLineMesh) {
                this.remove(this.finishLineMesh);
                if (this.finishLineMesh.geometry) this.finishLineMesh.geometry.dispose();
                if (this.finishLineMesh.material) {
                    const m = this.finishLineMesh.material as any;
                    if (m.map) m.map.dispose();
                    m.dispose();
                }
                this.finishLineMesh = null;
            }

            if (this.roadSettings.hasFinishLine) {
                this.finishLineMesh = buildFinishLineMesh(this.roadSettings, center, this.game?.sceneManager?.scene ?? this.game?.scene);
                if (this.finishLineMesh) {
                    this.add(this.finishLineMesh);
                }
            }
        } catch (e) {
            console.error("[RoadTrackObject] Error updating finish line mesh:", e);
        }

        // 4. Rebuild Physics (deferred during live pointermove drag for smooth 60fps UI)
        if (!options.skipPhysics) {
            try {
                if (this.game?.world) {
                    this.world = this.game.world;
                }
                this.rebuildRoadPhysics();
            } catch (e) {
                console.error("[RoadTrackObject] Error updating road physics collider:", e);
            }
        }

        this.updateMatrixWorld(true);
        if (!options.skipPhysics) syncRoadCheckpoints(this);
    }

    private updateCityPaint() {
        this.clearCityPaint();
        if (this.roadSettings.city) {
            this.cityPaint = new THREE.Mesh(buildCityPaint(this.roadSettings.city),
                new THREE.MeshBasicMaterial({ vertexColors: true, polygonOffset: true, polygonOffsetFactor: -1 }));
            this.cityPaint.name = "Marcas viales";
            partitionRoad(this.cityPaint);
            this.add(this.cityPaint);
        }
    }

    public rebuildRoadPhysics() {
        const scene = this.game?.sceneManager?.scene || this.game?.scene;
        const terrain = this.game?.groundGroup || scene?.getObjectByName("map-terrain") || null;
        // MapObjectItem constructs roads with just scene/world, including on reload.
        const procedural = this.game?.proceduralTerrain ?? scene?.getObjectByName("procedural-terrain");
        const surfaceHeight = procedural?.surfaceHeight?.bind(procedural);
        if (!this.roadSettings.city) buildRoadStructures(this, this.roadSettings, terrain, this.userData.trackCenter, surfaceHeight, scene);
        if (this.world) buildRoadCollider(this, this.world);
    }

    /** Keep saved settings and the collider aligned with the authoritative mesh pose. */
    public syncTransformFromMesh(syncPoints = true) {
        const position = { x: this.position.x, y: this.position.y, z: this.position.z };
        const rotation = { x: this.rotation.x, y: this.rotation.y, z: this.rotation.z };
        this.roadSettings.worldPosition = position;
        this.roadSettings.worldRotation = rotation;
        this.userData.roadSettings = this.roadSettings;
        this.userData.position = { ...position };
        this.userData.rotation = { ...rotation };
        const props = this.userData.logicProperties || {};
        this.userData.logicProperties = {
            ...props,
            ...this.roadSettings,
            isRoadTrack: true,
            // Older maps may store their road settings inside logicProperties.
            ...(props.roadSettings ? { roadSettings: { ...this.roadSettings } } : {})
        };
        const body = this.userData.rigidBody;
        if (body) {
            body.setTranslation(this.position, true);
            body.setRotation(this.quaternion, true);
        }
        this.updateMatrixWorld(true);
        if (syncPoints) syncRoadCheckpoints(this);
    }

    public setWorldPosition(x: number, y: number, z: number) {
        this.position.set(x, y, z);
        this.syncTransformFromMesh();
        if (this.roadSettings.structures) this.rebuildRoadPhysics();
    }

    public setWorldRotation(xRad: number, yRad: number, zRad: number) {
        this.rotation.set(xRad, yRad, zRad);
        this.syncTransformFromMesh();
        if (this.roadSettings.structures) this.rebuildRoadPhysics();
    }

    /**
     * Sets custom texture from library or upload, with texture settings
     */
    public setCustomTexture(pathOrDataUrl: string | null, assetId: string | null = null, texSettings?: any) {
        this.userData.texturePath = pathOrDataUrl;
        this.userData.textureAssetId = assetId;
        if (texSettings) {
            this.userData.textureSettings = normalizeTextureSettings(texSettings);
        }
        this.roadSettings.texturePath = pathOrDataUrl;
        this.roadSettings.textureAssetId = assetId;
        this.roadSettings.textureSettings = this.userData.textureSettings;

        // Rebuild geometry to accurately apply tileSize to UV coordinates
        const center = this.userData.trackCenter || calculatePointsCenter(this.roadSettings.points);
        const { geometry } = buildRoadGeometry(this.roadSettings, center);
        const oldGeom = this.geometry;
        this.geometry = geometry;
        updateMapBorder(this);
        if (oldGeom) oldGeom.dispose();
        partitionRoad(this);

        this.refreshTexture();

        try {
            if (this.game?.world) this.world = this.game.world;
            if (this.world) buildRoadCollider(this, this.world);
        } catch (e) { }
    }

    public refreshTexture() {
        const mat = this.material as THREE.MeshStandardMaterial;
        if (!mat) return;

        const scene = this.game?.sceneManager?.scene ?? this.game?.scene;
        zoneResource(scene, this, "asphalt");
        mat.color.set(0xffffff);
        mat.vertexColors = !!this.roadSettings.city;
        if (this.roadSettings.city) {
            mat.map?.dispose();
            mat.map = null;
            mat.needsUpdate = true;
            return;
        }
        const path = this.userData.texturePath || this.roadSettings.texturePath;
        if (readAnimatedTexture(path)) {
            prepareAnimatedMaterial(mat, path);
            return;
        }
        installGalleryMaterial(mat, null);
        const install = (image?: CanvasImageSource) => {
            const current = this.material as THREE.MeshStandardMaterial;
            current.map?.dispose();
            const map = createAsphaltRoadTexture(this.roadSettings, image);
            current.map = map;
            current.needsUpdate = true;
            return () => {
                const target = this.material as THREE.MeshStandardMaterial;
                if (target.map === map) { target.map = null; target.needsUpdate = true; }
                map.dispose();
            };
        };
        if (path) zoneTexture(scene, this, "asphalt", path, texture => install(texture.image as CanvasImageSource));
        else zoneResource(scene, this, "asphalt", signal => {
            signal.addEventListener("abort", install(), { once: true });
        });

        if (this.finishLineMesh && (this.finishLineMesh.material as any)?.map) {
            const oldMap = (this.finishLineMesh.material as any).map;
            const roadWidth = this.roadSettings.width || 12;
            const lineWidthRatio = this.roadSettings.whiteLineWidth || 0.035;
            const lineInsetRatio = this.roadSettings.whiteLineInset || 0.07;
            const borderSpan = (lineInsetRatio + lineWidthRatio) * roadWidth;
            const finishSpan = Math.max(1.0, (roadWidth / 2) - borderSpan);
            const finishLen = Math.max(0.6, Number(this.roadSettings.finishLineWidth) || 1.4);
            const cellH = finishLen / 2;
            let numCols = Math.max(4, Math.round((finishSpan * 2) / cellH));
            if (numCols % 2 !== 0) numCols++;

            (this.finishLineMesh.material as any).map = createCheckeredFinishLineTexture(this.roadSettings.asphaltColor || null, numCols);
            (this.finishLineMesh.material as any).needsUpdate = true;
            if (oldMap) oldMap.dispose();
        }
    }

    private clearCityPaint() {
        if (this.cityPaint) {
            this.remove(this.cityPaint);
            this.cityPaint.geometry.dispose();
            this.cityPaint.material.dispose();
            this.cityPaint = null;
        }
    }

    public dispose() {
        clearMapBorder(this);
        this.clearCityPaint();
        clearRoadStructures(this);
        if (this.world && this.userData.rigidBody) {
            try {
                this.world.removeRigidBody(this.userData.rigidBody);
            } catch (e) { }
            this.userData.rigidBody = null;
        }

        if (this.finishLineMesh) {
            this.remove(this.finishLineMesh);
            if (this.finishLineMesh.geometry) this.finishLineMesh.geometry.dispose();
            if (this.finishLineMesh.material) {
                const m = this.finishLineMesh.material as any;
                if (m.map) m.map.dispose();
                m.dispose();
            }
            this.finishLineMesh = null;
        }

        if (this.geometry) {
            this.geometry.dispose();
        }

        const mat = this.material as THREE.MeshStandardMaterial;
        if (mat) {
            if (mat.map) mat.map.dispose();
            mat.dispose();
        }
    }
}
