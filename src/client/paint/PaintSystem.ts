import { constructionKey, constructionObjects, ExposedSurfaces } from "./ExposedSurfaces";
import * as THREE from "three";
import RAPIER from "@dimforge/rapier3d-compat";
import { PaintGrid, density, teamColor, type PaintMessage, type Spot } from "../../../server/shared/PaintGrid";
import { shotLiquid } from "../../../server/shared/shotLiquid";
import type { Projectile } from "../weapons/Projectile";
import { LiquidFX } from "../weapons/LiquidFX";
import { paintBounds, type Rectangle } from "./PaintBounds";
import { drawPaintWidget } from "./PaintHUD";
import { PaintTiles } from "./PaintTiles";
import { PAINT_AREA, updateAreaVisual } from "./PaintArea";

export class PaintSystem {
  grid = new PaintGrid();
  private tiles: PaintTiles;
  private boundsKey = "";
  private hudKey = "";
  private map = paintBounds([]);
  private zone = this.map;
  private check = 0;
  private pending: Spot[] = [];
  private hasAreas = false;
  private previousWidget?: HTMLElement;
  private objects = new WeakMap<RAPIER.RigidBody, string>();
  private unlimited = false;
  private mapKey = "";
  private exposure = new ExposedSurfaces();
  private survey?: Generator<void>;
  private topology = "";
  private terrainField?: unknown;
  private scoreRevision = 0;
  get paintableArea() {
    return Math.max(0, this.zone.total - this.exposure.hidden) / density ** 2 + this.exposure.total;
  }
  roleArea(id: string) {
    return (this.grid.totals.get(id) ?? 0) / density ** 2 + (this.exposure.scores.get(id) ?? 0);
  }
  private *scan(roots: THREE.Object3D[], terrain: any) {
    const result = new ExposedSurfaces(),
      zone = this.zone;
    yield* result.build(roots, zone, (x, z) => (terrain ? terrain.surfaceHeight(x, z) : 0));
    this.exposure = result;
    this.grid.setBounds((i, j) => zone.contains(i, j) && !result.blocked(i, j));
    this.scoreRevision++;
    this.check = 0;
  }

  constructor(private game: any) {
    this.tiles = new PaintTiles(game.sceneManager.scene, this.grid);
    this.grid.onDirty = this.tiles.mark;
  }
  private now() {
    return Date.now() + (this.game.networkManager?.serverOffset ?? 0);
  }
  reset(preserve = false) {
    this.tiles.dispose();
    if (!preserve) this.grid = new PaintGrid();
    this.tiles = new PaintTiles(this.game.sceneManager.scene, this.grid);
    this.grid.onDirty = this.tiles.mark;
    this.pending = this.grid.objects.slice();
    this.check = 0;
    this.hudKey = this.boundsKey = this.mapKey = this.topology = "";
    this.survey = undefined;
    this.exposure = new ExposedSurfaces();
  }
  dispose() {
    this.tiles.dispose();
    this.pending = [];
  }

  contact(p: Projectile, c: RAPIER.Collider, point: THREE.Vector3, normal: THREE.Vector3) {
    const net = this.game.networkManager;
    // Replicas still animate their spray. Only the shooter's contact is submitted.
    if (net?.isConnected && p.shooterPlayerId) return;
    const paint = p.liquid!;
    const body = c.parent();
    const terrain = this.game.proceduralTerrain;
    const onTerrain =
      !body &&
      terrain?.settings.enabled &&
      normal.y >= 0.5 &&
      Array.from(terrain.chunks.values()).some((chunk: any) => chunk.collider === c);
    const floor = onTerrain || (body === this.game.groundBody && normal.y > 0.99 && Math.abs(point.y) < 0.03);
    let objectId = body ? this.objects.get(body) : undefined;
    if (!floor && body && !objectId) {
      objectId = this.game.editableMapObjects?.find((o: any) => o.userData.rigidBody === body)?.userData.uuid;
      if (objectId) this.objects.set(body, objectId);
    }
    const hit = { x: point.x, y: point.y, z: point.z, nx: normal.x, ny: normal.y, nz: normal.z, floor, objectId };
    if (net?.isConnected && p.paintShot) {
      net.sendPaintContact({ type: "paintContact", paintShot: p.paintShot, ordinal: ++p.paintOrdinal, ...hit });
    } else {
      this.grid.apply({
        ...hit,
        radius: paint.radius,
        splatter: paint.splatter,
        color: paint.color,
        role: p.paintRole ?? "default",
        expires: paint.duration ? this.now() + 1000 * paint.duration : 0,
      });
      if (!floor) LiquidFX.forScene(p.scene).stamp(c, point, normal, paint);
    }
  }

  refreshMarks() {
    LiquidFX.dispose(this.game.sceneManager.scene);
    this.pending = this.grid.objects.slice();
    this.exposure.invalidatePaint();
    this.check = 0;
  }

  receive(message: PaintMessage) {
    if (message.type === "paintErase") {
      this.grid.erase(message);
      if (message.marks.length) this.refreshMarks();
      return;
    }
    if (message.type === "paintStart") {
      LiquidFX.dispose(this.game.sceneManager.scene);
      this.reset();
    } else if (message.type === "paintTile") this.grid.restore(message.tile);
    else if (message.type === "paintObjects") {
      for (const s of message.spots) this.grid.remember(s);
      this.pending.push(...message.spots);
    } else {
      this.grid.apply(message.spot);
      if (!message.spot.floor) this.pending.push(message.spot);
    }
  }

  private replay(s: Spot) {
    if (s.expires && s.expires <= this.now()) return;
    const point = new THREE.Vector3(s.x, s.y, s.z);
    const normal = new THREE.Vector3(s.nx, s.ny, s.nz);
    const ray = new RAPIER.Ray(point.clone().addScaledVector(normal, 0.12), normal.clone().negate());
    const body = s.objectId ? this.game.resolveObject3D?.(s.objectId)?.userData.rigidBody : null;
    const hit = this.game.world.castRay(
      ray,
      0.25,
      false,
      RAPIER.QueryFilterFlags.EXCLUDE_SENSORS,
      undefined,
      undefined,
      undefined,
      (c: RAPIER.Collider) => !body || c.parent() === body,
    );
    if (!hit) return;
    const paint = shotLiquid({ ...s, duration: s.expires ? Math.max(0.01, (s.expires - this.now()) / 1000) : 0 });
    LiquidFX.forScene(this.game.sceneManager.scene).stamp(hit.collider, point, normal, paint);
  }

  private refreshBounds() {
    const env = this.game.environmentConfig ?? {};
    const zones: Rectangle[] = [];
    for (const o of this.game.editableMapObjects ?? []) {
      if (o.userData.mapObjectType !== PAINT_AREA || !o.parent) continue;
      updateAreaVisual(o, this.game);
      if (o.userData.logicProperties.enabled === false) continue;
      const { x, z } = o.position,
        d = o.userData.originalScale;
      zones.push({ x, z, w: d.x, d: d.z, yaw: o.rotation.y });
    }
    const w = env.mapSizeX || 100,
      d = env.mapSizeZ || 100;
    const terrain = env.proceduralTerrain?.enabled ? this.game.proceduralTerrain : null;
    const bounds = terrain?.bounds;
    this.tiles.syncTerrain(terrain, this.grid);
    const signature = JSON.stringify([
      w,
      d,
      env.shapeType,
      env.customCellSize,
      env.shapeType === "custom" ? env.customGrid : null,
      !!terrain,
      bounds,
    ]);
    const areaKey = JSON.stringify(zones);
    const roots =
      zones.length || this.grid.tiles.size || this.grid.objects.length
        ? constructionObjects(this.game.editableMapObjects ?? [])
        : [];
    const topology = constructionKey(roots);
    if (
      this.mapKey === signature &&
      this.boundsKey === areaKey &&
      topology === this.topology &&
      this.terrainField === terrain?.field
    )
      return;
    this.topology = topology;
    this.terrainField = terrain?.field;
    this.boundsKey = areaKey;
    this.hasAreas = !!zones.length;
    this.unlimited = !!terrain && !bounds;
    if (this.mapKey !== signature) {
      this.mapKey = signature;
      for (const tile of this.grid.tiles.values()) this.tiles.mark(tile);
      if (bounds)
        this.map = paintBounds([
          {
            x: (bounds.minX + bounds.maxX) / 2,
            z: (bounds.minZ + bounds.maxZ) / 2,
            w: bounds.maxX - bounds.minX,
            d: bounds.maxZ - bounds.minZ,
            yaw: 0,
          },
        ]);
      else if (env.shapeType === "circle") this.map = paintBounds([], w / 2);
      else if (env.shapeType === "custom" && env.customGrid?.length) {
        const size = env.customCellSize || 10;
        this.map = paintBounds(
          env.customGrid.map((key: string) => {
            const [x, z] = key.split(",").map(Number);
            return { x: x * size, z: z * size, w: size, d: size, yaw: 0 };
          }),
        );
      } else this.map = paintBounds([{ x: 0, z: 0, w, d, yaw: 0 }]);
    }
    this.zone = zones.length ? paintBounds(zones, 0, this.unlimited ? undefined : this.map.rows) : this.map;
    this.survey = this.scan(roots, terrain);
  }

  private runSurvey() {
    if (!this.survey) return;
    const until = performance.now() + 2;
    do {
      if (this.survey.next().done) {
        this.survey = undefined;
        break;
      }
    } while (performance.now() < until);
  }

  update(dt: number) {
    const now = this.now();
    this.grid.expire(now);
    if (this.check > dt) this.runSurvey();
    if (this.pending.length) for (const s of this.pending.splice(0, 12)) this.replay(s);
    this.check -= dt;
    if (this.check <= 0) {
      this.check = 0.2;
      this.refreshBounds();
      this.runSurvey();
      if (this.exposure.update(this.grid.objects, this.grid.objectRevision, now)) this.scoreRevision++;
      const hud = this.game.hud,
        widget = hud?.getHudElement("paintScore");
      if (widget) {
        const profiles = this.game.playerConfigManager?.getProfiles() ?? [];
        const own = this.game.character?.activeRoleId ?? "default";
        const key = JSON.stringify([
          this.grid.revision,
          this.scoreRevision,
          own,
          hud.settings.paintScoreHidden,
          hud.settings.paintScoreOwn,
          hud.settings.paintScoreMeters,
          profiles.map((p: any) => [p.id, p.name, teamColor(p)]),
        ]);
        if (key !== this.hudKey || this.previousWidget !== widget) {
          this.previousWidget = widget;
          this.hudKey = key;
          const rows = profiles.map((p: any) => ({
            id: p.id,
            name: p.name,
            color: teamColor(p),
            area: this.roleArea(p.id),
          }));
          for (const id of new Set([...this.grid.totals.keys(), ...this.exposure.scores.keys()]))
            if (!rows.some((r: any) => r.id === id))
              rows.push({ id, name: id, color: "#9ca3af", area: this.roleArea(id) });
          // Keep each role anchored to its original end even when the lead changes.
          drawPaintWidget(
            widget,
            hud.settings,
            rows,
            this.hasAreas || this.grid.totals.size || this.exposure.scores.size ? this.paintableArea : 0,
            own,
          );
        }
      }
    }
    this.tiles.flush(this.unlimited ? () => true : this.map.contains);
  }
}
