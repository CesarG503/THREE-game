import { bounceLimit, shotLiquid } from "../shared/shotLiquid.js"
import { shotBlast } from "../shared/shotBlast.js"
import { shotStyle } from "../shared/shotStyle.js"
import type { MessageRouter } from "./MessageRouter.js"
import type {
  ActorClientMessage,
  PlayerUpdateMessage,
  ChatMessage,
  MapSyncDataMessage,
  BroadcastMapSyncMessage,
  PlayerShootMessage, PaintContact,
  PlayerActionMessage,
  EditorPlaceMessage,
  EditorRemoveMessage,
  EditorUpdateMessage,
  GameConfigUpdateMessage,
  PlayerConfigUpdateMessage,
  SimulationControlMessage,
  PlayerHitMessage,
  PlayerDiedMessage,
  PlayerRespawnMessage,
  Vector3,
} from "../types.js"
import { logger } from "../utils/Logger.js"
import { DEATH_LIMITS, clampNumber, sanitizeCatalogId, sanitizeLabel } from "../game/deathSchema.js"
import { validateCameraProfiles } from "../services/ViperMotionValidation.js"
import { validateMatchConfig } from "../game/MatchTracker.js"
import { getSavedMapObjects } from "../services/MapService.js"

const VFX_NONE = "Ninguno"

function safeVector(value: unknown, limit = 1e6): Vector3 {
  const v = (value ?? {}) as Partial<Vector3>
  return {
    x: clampNumber(v.x, -limit, limit, 0),
    y: clampNumber(v.y, -limit, limit, 0),
    z: clampNumber(v.z, -limit, limit, 0),
  }
}

/** VFX names are catalog references; anything that is not a safe id falls back to "none". */
const VFX_NAME_RE = /^[\p{L}\p{N} _.-]+$/u

function safeVfx(value: unknown): string {
  if (typeof value !== "string" || value === VFX_NONE) return VFX_NONE
  return value.split(",", 3)
    .map(part => sanitizeLabel(part, DEATH_LIMITS.catalogIdMax))
    .filter(label => label && label !== VFX_NONE && VFX_NAME_RE.test(label))
    .join(",") || VFX_NONE
}

/**
 * Registers all message handlers on the router.
 * To add a new message type, add its handler here and
 * declare its interface in types.ts.
 */
export function registerHandlers(router: MessageRouter, loadMapObjects: (roomId: string) => Promise<unknown[] | null> = getSavedMapObjects): void {

  // ── Characters of the map ──────────────────────────────────────────────

  router.register<ActorClientMessage>("actor", async ({ ws, roomId, playerId, room }, msg) => {
    const actors = room.actors(roomId)
    switch (msg.op) {
      case "ready": {
        if (actors.has(playerId)) return
        // The saved map rules. A room without one (a temporary code) uses the map of whoever opened it.
        const saved = await loadMapObjects(roomId).catch(() => null)
        if (ws.playerId !== playerId || !room.getPlayer(roomId, playerId)) return
        const current = room.actors(roomId)
        if (saved) current.load(saved)
        else if (!current.host) current.load(msg.objects)
        current.join(playerId)
        break
      }
      case "states":   actors.update(playerId, msg.states); break
      case "talk":     actors.talk(playerId, msg.actorId, msg.conversationId); break
      case "choose":   actors.choose(playerId, msg.actorId, msg.choiceId, msg.step); break
      case "leave":    actors.endTalk(playerId, msg.actorId); break
      case "interact": actors.interact(playerId, msg.actorId); break
      case "heard":    actors.heard(playerId, msg.signal); break
      case "press":    actors.press(playerId, msg.signal); break
      case "invite":   actors.invite(playerId, msg.actorId, msg.conversationId, msg.playerId); break
      case "signal":   actors.signal(playerId, msg.actorId, msg.signal); break
      case "say":      actors.say(playerId, msg.actorId, msg.text, msg.seconds); break
    }
  })

  // ── Player ─────────────────────────────────────────────────────────────

  router.register<PlayerUpdateMessage>("playerUpdate", ({ ws, roomId, playerId, room }, msg) => {
    if (Number.isSafeInteger(msg.clockProbe)) {
      ws.send(JSON.stringify({ type: "shotClock", clockProbe: msg.clockProbe, serverTime: Date.now() }))
    }
    room.updatePlayer(roomId, playerId, {
      position: msg.position,
      rotation: msg.rotation,
      state:    msg.state,
    })

    room.broadcast(roomId, {
      type:     "playerUpdate",
      playerId,
      position: msg.position,
      rotation: msg.rotation,
      state:    msg.state,
    }, playerId)
  })

  // ── Chat ───────────────────────────────────────────────────────────────

  router.register<ChatMessage>("chat", ({ roomId, playerId, room }, msg) => {
    const playerName = room.getPlayer(roomId, playerId)?.name ?? playerId.slice(-4)
    room.broadcast(roomId, {
      type: "chat",
      playerId,
      playerName,
      message: msg.text ?? msg.message ?? "",
    }, null) // null = include sender
  })

  // ── Map Sync ───────────────────────────────────────────────────────────

  router.register<MapSyncDataMessage>("mapSyncData", ({ roomId, room }, msg) => {
    if (!msg.targetId || !msg.mapData) return
    const sent = room.sendToPlayer(roomId, msg.targetId, {
      type:    "mapSyncData",
      targetId: msg.targetId,
      mapData:  msg.mapData,
    })
    if (sent) logger.info(`Room:${roomId}`, `Map sync delivered to ${msg.targetId}`)
  })

  router.register<BroadcastMapSyncMessage>("broadcastMapSync", ({ roomId, playerId, room }, msg) => {
    room.broadcast(roomId, {
      type:    "broadcastMapSync",
      mapData: msg.mapData,
    }, playerId)
    logger.info(`Room:${roomId}`, `Map sync broadcast by ${playerId}`)
  })

  // ── Shooting ───────────────────────────────────────────────────────────

  router.register<PlayerShootMessage>("playerShoot", ({ roomId, playerId, room }, msg) => {
    const startPos = safeVector(msg.startPos)
    const weaponId = sanitizeCatalogId(msg.weaponId)
    const weaponLabel = sanitizeLabel(msg.weaponLabel, DEATH_LIMITS.weaponLabelMax)
    const blast = shotBlast(msg.blast)
    const rebote = typeof msg.rebote === "number" ? clampNumber(msg.rebote, 0, 100, 0) : ((msg.rebote as unknown) === true ? 1 : 0)
    const maxBounces = rebote ? bounceLimit(msg.maxBounces) : 0
    if (!rebote) blast.impacts = 1
    else if (maxBounces) blast.impacts = Math.min(blast.impacts, maxBounces + 1)
    const shot = room.combat.registerShot(roomId, playerId, { damage: msg.damage, origin: startPos, weaponId, weaponLabel, blast })
    if (!shot) return // rate limited or shooter is dead
    const now = Date.now()

    room.paint?.get(roomId)?.register(playerId,room.getPlayer(roomId,playerId)?.state?.roleId,msg,rebote?(maxBounces||100)+1:1,now)
    room.broadcast(roomId, {
      type:                    "playerShoot",
      playerId,
      projectileId:            shot.projectileId,
      startPos,
      direction:               safeVector(msg.direction, 1),
      projectileType:          sanitizeCatalogId(msg.projectileType) ?? "bullet",
      speed:                   clampNumber(msg.speed, 0, DEATH_LIMITS.maxProjectileSpeed, 50),
      damage:                  shot.damage,
      drop:                    clampNumber(msg.drop, -100, 100, 1),
      rebote,
      ...(maxBounces ? { maxBounces } : {}),
      ...(msg.projectileType === "liquid" ? { liquid: shotLiquid(msg.liquid) } : {}),
      ...(blast.enabled ? { blast } : {}),
      hasImpactEffect:         msg.hasImpactEffect === true,
      hasTracer:               msg.hasTracer === true,
      hasTrajectoryLine:       msg.hasTrajectoryLine === true,
      ...(msg.shotStyle ? { shotStyle: shotStyle(msg.shotStyle) } : {}),
      firedAt:                 clampNumber(msg.firedAt, now - 120, now, now),
      customTracerVFX:         safeVfx(msg.customTracerVFX),
      customImpactVFX:         safeVfx(msg.customImpactVFX),
      tracerDestroyOnCollision: msg.tracerDestroyOnCollision === true,
      tracerStayForever:       msg.tracerStayForever === true,
      tracerCollisionVFX:      safeVfx(msg.tracerCollisionVFX),
      ...(weaponId ? { weaponId } : {}),
      ...(weaponLabel ? { weaponLabel } : {}),
    }, playerId)
  })

  router.register<PaintContact>("paintContact",({roomId,room,playerId}, msg)=>{
    const spot=room.paint.get(roomId)?.contact(playerId,msg)
    if(spot)room.broadcast(roomId,{type:"paintSpot",spot},null)
  })

  // ── Combat facts (verified death data) ─────────────────────────────────

  router.register<PlayerHitMessage>("playerHit", ({ roomId, playerId, room }, msg) => {
    const result = room.combat.recordHit(roomId, playerId, {
      projectileId: msg.projectileId,
      damage: msg.damage,
      headshot: msg.headshot,
      blastImpact: msg.blastImpact,
    })
    if (!result.ok) logger.warn(`Room:${roomId}`, `Hit from ${playerId} rejected: ${result.reason}`)
  })

  router.register<PlayerDiedMessage>("playerDied", ({ roomId, playerId, room }, msg) => {
    const event = room.combat.recordDeath(
      roomId,
      playerId,
      { cause: msg.cause, projectileId: msg.projectileId },
      { victim: room.getPlayer(roomId, playerId)?.position },
      (id) => Boolean(room.getPlayer(roomId, id)),
    )
    if (!event) return
    room.broadcast(roomId, event, null) // include the victim
    const matchUpdate = room.recordMatchKill(roomId, event.killerId, event.victimId)
    if (matchUpdate) room.broadcast(roomId, matchUpdate, null)
  })

  router.register<PlayerRespawnMessage>("playerRespawn", ({ roomId, playerId, room }) => {
    if (!room.combat.recordRespawn(roomId, playerId)) return
    room.broadcast(roomId, { type: "playerRespawned", playerId }, null)
  })

  let lastCheckpointStamp = 0
  router.register<PlayerActionMessage>("playerAction", ({ ws, roomId, playerId, room }, msg) => {
    const data = msg.data as any

    // The initiator starts locally in slot zero without waiting for a socket echo.
    // Clients resolve the start from their track, never from a supplied position.
    if (msg.actionType === "editorCircuitTest") {
      if (!ws.editor || typeof data?.roadId !== "string" || !data.roadId || data.roadId.length > 128 ||
          typeof data.testId !== "string" || !data.testId || data.testId.length > 64) return
      const editors = room.getRoomPlayers(roomId).filter(p => p.id !== playerId && room.getSocket(roomId, p.id)?.editor)
      editors.forEach(({ id }, slot) => room.sendToPlayer(roomId, id, {
        type: "playerAction", playerId, actionType: "editorCircuitTest",
        data: { roadId: data.roadId, testId: data.testId, stop: data.stop === true, slot: slot + 1, count: editors.length + 1 },
      }))
      return
    }

    // Sequence gate reports on one clock, including crossings within the same millisecond.
    // The sender receives the same timestamp as the other racers.
    if (msg.actionType === "checkpointProgress" && typeof data?.pointId === "string" && data?.state) {
      lastCheckpointStamp = Math.max(Date.now(), lastCheckpointStamp + 1)
      const finishPlace = data.editor === false && data.completed === true &&
        typeof data.id === "string" && data.id.length <= 128 &&
        data.state.session === room.getRaceSession(roomId) &&
        Number.isInteger(data.state.goal) && data.state.goal > 0 && data.state.goal <= 9999 && data.state.goal === data.state.laps
        ? room.recordFinish(roomId, data.id, playerId) : undefined
      room.broadcast(roomId, {
        type: "playerAction", playerId, actionType: msg.actionType,
        data: { ...data, receipt: true, state: { ...data.state, passedAt: lastCheckpointStamp, finishPlace } },
      })
      return
    }

    if (msg.actionType === "dropItem" && data?.dropId && data?.itemData && data?.position && data?.direction) {
      const stored = room.addGroundItem(roomId, {
        dropId: data.dropId,
        itemUid: data.itemData.uid,
        itemData: data.itemData,
        position: data.position,
        direction: data.direction,
        torque: data.torque,
        ownerId: playerId,
        createdAt: Date.now(),
      })

      if (!stored) {
        logger.warn(`Room:${roomId}`, `Duplicate drop ignored: ${data.dropId}`)
        return
      }

      room.broadcast(roomId, {
        type:       "playerAction",
        playerId,
        actionType: msg.actionType,
        data:       data,
      }, playerId)
      return
    }

    if (msg.actionType === "pickupItem" && data?.dropId) {
      const groundItem = room.getGroundItem(roomId, data.dropId)
      if (!groundItem) {
        logger.warn(`Room:${roomId}`, `Pickup denied for missing drop: ${data.dropId}`)
        room.sendToPlayer(roomId, playerId, {
          type:       "playerAction",
          playerId,
          actionType: "pickupDenied",
          data:       { dropId: data.dropId },
        })
        return
      }

      const removed = room.removeGroundItem(roomId, data.dropId)
      if (!removed) {
        return
      }

      room.broadcast(roomId, {
        type:       "playerAction",
        playerId,
        actionType: msg.actionType,
        data:       {
          dropId: data.dropId,
          pickedBy: playerId,
          itemData: groundItem.itemData,
        },
      }, null)
      return
    }

    if (msg.actionType === "groundItemState" && Array.isArray(data?.updates)) {
      const acceptedUpdates = data.updates.filter((update: any) => {
        if (!update?.dropId || !update.position) return false
        return room.updateGroundItemState(roomId, update.dropId, update, playerId)
      })

      if (acceptedUpdates.length === 0) return

      room.broadcast(roomId, {
        type:       "playerAction",
        playerId,
        actionType: msg.actionType,
        data:       { updates: acceptedUpdates },
      }, playerId)
      return
    }

    room.broadcast(roomId, {
      type:       "playerAction",
      playerId,
      actionType: msg.actionType,
      data:       data,
    }, playerId)
  })

  // ── Editor ─────────────────────────────────────────────────────────────

  router.register<EditorPlaceMessage>("editorPlace", ({ roomId, playerId, room }, msg) => {
    if (!msg.data) return
    room.broadcast(roomId, { type: "editorPlace", playerId, data: msg.data }, playerId)
    logger.info(`Room:${roomId}`, `Editor place by ${playerId}`)
  })

  router.register<EditorRemoveMessage>("editorRemove", ({ roomId, playerId, room }, msg) => {
    if (!msg.uuid) return
    room.broadcast(roomId, { type: "editorRemove", playerId, uuid: msg.uuid }, playerId)
    logger.info(`Room:${roomId}`, `Editor remove ${msg.uuid} by ${playerId}`)
  })

  router.register<EditorUpdateMessage>("editorUpdate", ({ roomId, playerId, room }, msg) => {
    if (!msg.uuid || !msg.transform) return
    room.broadcast(roomId, {
      type:      "editorUpdate",
      playerId,
      uuid:      msg.uuid,
      transform: msg.transform,
    }, playerId)
  })

  // ── Game Config ────────────────────────────────────────────────────────

  router.register<GameConfigUpdateMessage>("gameConfigUpdate", ({ roomId, playerId, room }, msg) => {
    if (!msg.configData) return
    try { validateCameraProfiles((msg.configData as any).cameraProfiles) } catch { return }
    let matchConfig
    try { matchConfig = validateMatchConfig((msg.configData as any).match) } catch { return }
    const matchUpdate = room.configureMatch(roomId, matchConfig)
    room.broadcast(roomId, { type: "gameConfigUpdate", playerId, configData: msg.configData }, playerId)
    if (matchUpdate) room.broadcast(roomId, matchUpdate, null)
    logger.info(`Room:${roomId}`, `Game config updated by ${playerId}`)
  })

  router.register<PlayerConfigUpdateMessage>("playerConfigUpdate", ({ roomId, playerId, room }, msg) => {
    if (!msg.configData) return
    room.broadcast(roomId, { type: "playerConfigUpdate", playerId, configData: msg.configData }, playerId)
    logger.info(`Room:${roomId}`, `Player config updated by ${playerId}`)
  })

  // ── Simulation ─────────────────────────────────────────────────────────

  router.register<SimulationControlMessage>("simulationControl", ({ roomId, playerId, room }, msg) => {
    room.broadcast(roomId, {
      type:     "simulationControl",
      playerId,
      action:   msg.action,
      state:    msg.state,
    }, playerId)
    logger.info(`Room:${roomId}`, `Simulation control (${msg.action}) by ${playerId}`)
  })
}
