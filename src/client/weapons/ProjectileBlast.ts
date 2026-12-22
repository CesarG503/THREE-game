import type * as THREE from "three";
import type { ShotBlast } from "../../../server/shared/shotBlast";
import type { Projectile } from "./Projectile";

export function areaDamage(blast: ShotBlast, distanceSq: number) {
  if (!blast.enabled || !(distanceSq >= 0 && distanceSq <= blast.radius ** 2)) return 0;
  return blast.falloff ? Math.round(blast.damage * (1 - Math.sqrt(distanceSq) / blast.radius)) : blast.damage;
}

// Like vehicle explosions, only the client owning the character changes its
// health. Remote avatars are used for feedback, never to inflict damage twice.
export function applyBlast(game: any, shot: Projectile, point: THREE.Vector3, ordinal: number, contact?: number) {
  const { character, networkManager, floatingTextManager } = game;
  const { blast, shooterPlayerId, networkProjectileId } = shot;
  if (!blast.enabled || ordinal > blast.impacts || blast.damage <= 0) return;
  const localShot = !shooterPlayerId || shooterPlayerId === networkManager?.playerId;
  if (character && !character.isDead && !character.noClip && (blast.selfDamage || !localShot)) {
    const position = character.getPosition();
    // A direct touch is at the center even for a small radius at head height.
    const direct = contact !== undefined && character.collider?.handle === contact;
    const damage = areaDamage(blast, direct ? 0 : position.distanceToSquared(point));
    if (damage > 0) {
      if (networkProjectileId && !localShot) {
        networkManager?.sendPlayerHit?.(networkProjectileId, damage, false, ordinal);
      }
      character.takeDamage(damage, localShot ? null : {
        shooterPlayerId, projectileId: networkProjectileId,
        weaponId: shot.weaponId, weaponLabel: shot.weaponLabel, headshot: false,
      });
      floatingTextManager?.spawnText(`-${damage}`, position.clone().setY(position.y + 1), "#ff973f", 1.5);
    }
  }
  if (!floatingTextManager) return;
  networkManager?.remotePlayers?.forEach((remote: any, id: string) => {
    if ((!blast.selfDamage && id === shooterPlayerId) || !remote.currentPosition || remote.state?.isDead) return;
    const position = remote.currentPosition;
    const direct = contact !== undefined && remote.collider?.handle === contact;
    const damage = areaDamage(blast, direct ? 0 : point.distanceToSquared(position));
    if (damage > 0) floatingTextManager.spawnText(`-${damage}`, point.clone().copy(position).setY(position.y + 1), "#ff973f", 1.5);
  });
}
