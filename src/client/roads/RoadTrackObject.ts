import * as THREE from "three";
import RAPIER from "@dimforge/rapier3d-compat";
import { type RoadTrackSettings, type RoadPoint, getDefaultRoadSettings, calculatePointsCenter } from "./RoadTrackData";
import { buildRoadGeometry, createAsphaltRoadTexture, buildRoadCollider } from "./RoadMeshBuilder";
import { normalizeTextureSettings } from "../utils/TextureMapping";

export class RoadTrackObject extends THREE.Mesh {
    public game: any;
    public roadSettings: RoadTrackSettings;
    private world: any;

    constructor(settings: Partial<RoadTrackSettings> = {}, game: any = null, uuid?: string) {
        const fullSettings: RoadTrackSettings = { ...getDefaultRoadSettings(), ...settings };
        
        // 1. Calculate center of track
        const center = calculatePointsCenter(fullSettings.points);
        center.y = fullSettings.elevation ?? 0.18;

        // 2. Build local geometry centered around (0,0,0)
        const { geometry } = buildRoadGeometry(fullSettings, center);
        const texture = createAsphaltRoadTexture(fullSettings);

        const material = new THREE.MeshStandardMaterial({
            map: texture,
            roughness: 0.85,
            metalness: 0.08,
            side: THREE.DoubleSide
        });

        super(geometry, material);

        this.position.set(center.x, center.y, center.z);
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
            mapObjectType: "road_track",
            customName: fullSettings.name || "Pista 1",
            uuid: objectUuid,
            roadSettings: fullSettings,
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

        // Create physics collider if world exists
        if (this.world) {
            buildRoadCollider(this, this.world);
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
    public updateRoad(newSettings: Partial<RoadTrackSettings>) {
        this.roadSettings = { ...this.roadSettings, ...newSettings };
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

        // 1. Recalculate center
        const center = calculatePointsCenter(this.roadSettings.points);
        center.y = this.roadSettings.elevation ?? 0.18;
        this.position.set(center.x, center.y, center.z);
        this.userData.trackCenter = center;

        // 2. Rebuild Geometry
        const oldGeom = this.geometry;
        const { geometry } = buildRoadGeometry(this.roadSettings, center);
        this.geometry = geometry;
        if (oldGeom) oldGeom.dispose();

        // 3. Rebuild texture
        this.refreshTexture();

        // 4. Rebuild Physics
        if (this.world) {
            if (this.userData.rigidBody) {
                try {
                    this.world.removeRigidBody(this.userData.rigidBody);
                } catch (e) { }
                this.userData.rigidBody = null;
            }
            buildRoadCollider(this, this.world);
        }

        this.updateMatrixWorld(true);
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
        if (oldGeom) oldGeom.dispose();

        this.refreshTexture();
    }

    public refreshTexture() {
        const mat = this.material as THREE.MeshStandardMaterial;
        if (!mat) return;

        mat.color.set(0xffffff);
        const path = this.userData.texturePath || this.roadSettings.texturePath;
        if (path) {
            const img = new Image();
            img.crossOrigin = "anonymous";
            img.onload = () => {
                const oldMap = mat.map;
                mat.map = createAsphaltRoadTexture(this.roadSettings, img);
                mat.needsUpdate = true;
                if (oldMap) oldMap.dispose();
            };
            img.src = path;
        } else {
            const oldMap = mat.map;
            mat.map = createAsphaltRoadTexture(this.roadSettings, null);
            mat.needsUpdate = true;
            if (oldMap) oldMap.dispose();
        }
    }

    public dispose() {
        if (this.world && this.userData.rigidBody) {
            try {
                this.world.removeRigidBody(this.userData.rigidBody);
            } catch (e) { }
            this.userData.rigidBody = null;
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
