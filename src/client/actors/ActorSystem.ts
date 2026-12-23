import * as THREE from "three";
import { ActorBody } from "./ActorBody";
import { normalizeActor } from "../../../server/shared/actorContract";
import { findEmote } from "../character/emotes/emoteConfig";

export class ActorSystem {
  private actors = new Map<THREE.Object3D, { body: ActorBody; signature: string }>();
  private elapsed = 1;
  constructor(private game: any) {}
  update(dt: number) {
    this.elapsed += dt;
    if (this.elapsed >= 0.25) { this.elapsed = 0; this.scan(); }
    for (const { body } of this.actors.values()) body.update(dt);
  }
  private scan() {
    const scene: THREE.Scene | undefined = this.game.sceneManager?.scene;
    const world = this.game.world;
    if (!scene || !world) return;
    const objects = new Set(scene.children.filter((object) => object.userData.mapObjectType === "viper_actor"));
    for (const [object, entry] of this.actors) if (!objects.has(object)) { entry.body.dispose(); this.actors.delete(object); }
    for (const object of objects) {
      const definition = normalizeActor(object.userData.logicProperties?.actor);
      const signature = JSON.stringify([definition, object.position.toArray(), object.rotation.y, this.game.gameConfig?.emotes]);
      let entry = this.actors.get(object);
      if (!entry) { entry = { body: new ActorBody(scene, world), signature: "" }; this.actors.set(object, entry); }
      if (entry.signature === signature) continue;
      entry.signature = signature;
      entry.body.setAppearance(definition.appearance);
      entry.body.setScale(definition.scale);
      const selection = object.children[0];
      if (selection) { selection.scale.setScalar(definition.scale); selection.position.y = 0.9 * definition.scale; }
      entry.body.placeAt(object.position, object.rotation.y);
      const clip = findEmote(this.game, definition.idleEmoteId);
      if (clip) entry.body.playEmote(clip, true); else entry.body.stopEmote();
    }
  }
  dispose() { for (const { body } of this.actors.values()) body.dispose(); this.actors.clear(); }
}
