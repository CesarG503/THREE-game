import { bounceLimit, shotLiquid, type ShotLiquid } from "../../../server/shared/shotLiquid";
import { shotBlast, type ShotBlast } from "../../../server/shared/shotBlast";
import { shotStyle, type ShotStyle } from "../../../server/shared/shotStyle";
import * as THREE from "three";
import { Projectile } from "../weapons/Projectile";

export function setupMultiplayerUI(this: any) {
	const protocol = window.location.protocol === "https:" ? "wss:" : "ws:";
	const configuredUrl = (import.meta as any).env?.VITE_GAME_SERVER_URL?.trim();
	const defaultWsUrl = configuredUrl || `${protocol}//${window.location.host}/ws`;

	setTimeout(function connectWhenLoaded(this:any) {
		if (this.isDisposed) return;
		if (this.playMapPending) { setTimeout(connectWhenLoaded.bind(this),100); return; }
		if (!this.networkManager.isConnected) {
			console.log("[Auto-Connect] Uniendo a la sala...");
			this.networkManager.connect(defaultWsUrl);
		}
	}.bind(this), 1000);
}

export function updateConnectionStatus(this: any, connected: boolean, playerId: string | null = null) {
	void this;
	void connected;
	void playerId;
}

export function handleRemoteShoot(this: any, startPos: any, direction: any, type: any, speed: any, damage: any, drop: any, rebote: any, hasImpactEffect: any, hasTracer = false, hasTrajectoryLine = false, customTracerVFX = "Ninguno", customImpactVFX = "Ninguno", tracerDestroyOnCollision = false, tracerStayForever = false, tracerCollisionVFX = "Ninguno", shooterPlayerId: any = null, meta: { maxBounces?: number; liquid?: ShotLiquid; blast?: ShotBlast; shotStyle?: ShotStyle; latency?: number; projectileId?: string | null; weaponId?: string | null; weaponLabel?: string | null } | null = null) {
	if (!this.sceneManager || !this.world) return;

	const projectileType = type || "bullet";
	const projectileSpeed = speed !== undefined ? speed : 50;
	const projectileDrop = drop !== undefined ? drop : 1.0;
	const proj = new Projectile(
		this.sceneManager.scene,
		this.world,
		new THREE.Vector3(startPos.x, startPos.y, startPos.z),
		new THREE.Vector3(direction.x, direction.y, direction.z),
		projectileSpeed,
		damage ?? 10,
		projectileDrop,
		projectileType,
		rebote || false,
		hasImpactEffect || false,
		customTracerVFX,
		customImpactVFX,
		tracerCollisionVFX
	);
	proj.hasTracer = hasTracer;
	proj.hasTrajectoryLine = hasTrajectoryLine;
	proj.blasterSystem = this.fxBlasterSystem;
	proj.particleSystem = this.character ? this.character.particleSystem : null;
	proj.maxBounces = bounceLimit(meta?.maxBounces);
	if (projectileType === "liquid") proj.liquid = shotLiquid(meta?.liquid);
	proj.blast = shotBlast(meta?.blast);
	proj.shotStyle = shotStyle(meta?.shotStyle);
	proj.catchUp = Math.max(0, Math.min(0.12, meta?.latency || 0));
	proj.tracerDestroyOnCollision = tracerDestroyOnCollision;
	proj.tracerStayForever = tracerStayForever;
	// Kill attribution: the server-issued id lets the server verify who fired this shot.
	proj.shooterPlayerId = shooterPlayerId || null;
	proj.networkProjectileId = meta?.projectileId || null;
	proj.weaponId = meta?.weaponId || null;
	proj.weaponLabel = meta?.weaponLabel || null;
	proj.ownerColliderHandle = shooterPlayerId ? (this.networkManager?.remotePlayers?.get(shooterPlayerId)?.collider?.handle ?? null) : null;

	this.projectiles.push(proj);
}
