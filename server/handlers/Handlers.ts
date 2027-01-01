import { SWORD_ID, isSwordItem } from "../shared/sword.js"
import { echoDeath } from "./ClockEcho.js"
import { descentFloor, descentLocked, acceptFire, shielded, bladeAction, bladeKitFor, moveBlade, cancelBlade } from "./BladeCombat.js"
import { RIFT_ID, type RiftSettings } from "../shared/rift.js"
import { lobbyRoom, publishEdit, switchEditorSpace } from "./EditorSpace.js"
import type { DayControl, MatchPulse, MatchSync } from "../shared/daySync.js"
import { bounceLimit, shotLiquid } from "../shared/shotLiquid.js"
import { shotBlast } from "../shared/shotBlast.js"
import { shotStyle } from "../shared/shotStyle.js"
import type { MessageRouter } from "./MessageRouter.js"
import type {
  MatchPoint,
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
export function registerHandlers(router: MessageRouter, loadMapObjects: (roomId: string, lobby?: boolean) => Promise<unknown[] | null> = getSavedMapObjects): void {

  // ── Characters of the map ──────────────────────────────────────────────

  router.register<ActorClientMessage>("actor", async ({ ws, roomId, playerId, room }, msg) => {
    const actors = room.actors(roomId)
    switch (msg.op) {
      case "ready": {
        if (actors.has(playerId)) return
        // The saved map rules. A room without one (a temporary code) uses the map of whoever opened it.
        const lobby = room.sessions?.get(roomId)?.stage === "lobby" || !!ws.editorRoot && ws.editorRoot !== roomId
        const saved = await loadMapObjects(ws.mapKey ?? roomId, lobby).catch(() => null)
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
    if(descentLocked(room,roomId,playerId))return
    const session=room.sessions?.get(roomId)
    const seat = session?.seats.get(playerId)
    if(msg.state?.motorbike)session?.vehiclePose(msg.state.motorbike)
    if(msg.state?.equippedWeapon!==SWORD_ID||msg.state.motorbike)cancelBlade(ws,room)
    if (seat?.role) msg.state = { ...msg.state, roleId:seat.role }
    msg.position=session?.position(playerId,msg.position)??msg.position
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

  router.register<import("../types.js").EditorSpaceMessage>("editorSpace",switchEditorSpace)

  router.register<import("../types.js").EditorEnvironmentMessage>("editorEnvironment",(ctx,msg)=>{
    if(!ctx.ws.editorRoot || !msg.patch || typeof msg.patch!=="object" || Array.isArray(msg.patch))return
    if(Object.keys(msg.patch).some(k=>["__proto__","constructor","prototype"].includes(k)))return
    publishEdit(ctx,{type:"editorEnvironment",patch:msg.patch})
  })

  // ── Map Sync ───────────────────────────────────────────────────────────

  router.register<MapSyncDataMessage>("mapSyncData", ({ roomId, room, ws }, msg) => {
    if (!msg.targetId || !msg.mapData) return
    const other=ws.editorRoot && (roomId===ws.editorRoot?lobbyRoom(ws.editorRoot):ws.editorRoot)
    const target=other && room.getSocket(other,msg.targetId)?.editor?other:roomId
    const sent = room.sendToPlayer(target, msg.targetId, {
      type:    "mapSyncData",
      targetId: msg.targetId,
      mapData:  msg.mapData,
    })
    if (sent) logger.info(`Room:${roomId}`, `Map sync delivered to ${msg.targetId}`)
  })

  router.register<BroadcastMapSyncMessage>("broadcastMapSync", (ctx, msg) => {
    const {roomId,playerId}=ctx
    publishEdit(ctx, {
      type:    "broadcastMapSync",
      mapData: msg.mapData,
    })
    logger.info(`Room:${roomId}`, `Map sync broadcast by ${playerId}`)
  })

  // ── Shooting ───────────────────────────────────────────────────────────

  router.register<PlayerShootMessage>("playerShoot", ({ roomId, playerId, room }, msg) => {
    if(descentLocked(room,roomId,playerId))return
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

    room.paint?.get(roomId)?.register(playerId,room.sessions?.get(roomId)?.seats.get(playerId)?.role || room.getPlayer(roomId,playerId)?.state?.roleId,msg,rebote?(maxBounces||100)+1:1,now)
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
    if(shielded(room,roomId,playerId,Date.now()))return
    const result = room.combat.recordHit(roomId, playerId, {
      projectileId: msg.projectileId,
      damage: msg.damage,
      headshot: msg.headshot,
      blastImpact: msg.blastImpact,
    })
    if (!result.ok) logger.warn(`Room:${roomId}`, `Hit from ${playerId} rejected: ${result.reason}`)
  })

  router.register<PlayerDiedMessage>("playerDied", ({ roomId, playerId, room, ws }, msg) => {
    const event = room.combat.recordDeath(
      roomId,
      playerId,
      { cause: msg.cause, projectileId: msg.projectileId },
      { victim: room.getPlayer(roomId, playerId)?.position },
      (id) => Boolean(room.getPlayer(roomId, id)),
    )
    if (!event) return
    cancelBlade(ws,room)
    room.sessions?.get(roomId)?.position(playerId)
    echoDeath({roomId,playerId,room,ws},msg.echoDelay,msg.echoStride,peer=>cancelBlade(peer,room))
    room.broadcast(roomId, event, null) // include the victim
    const matchUpdate = room.recordMatchKill(roomId, event.killerId, event.victimId)
    if (matchUpdate) room.broadcast(roomId, matchUpdate, null)
  })

  router.register<PlayerRespawnMessage>("playerRespawn", ({ roomId, playerId, room }) => {
    const echo=room.rifts?.get(roomId)?.echoes.get(playerId)
    if(echo?.start!==undefined && !echo.revived)return
    room.days?.get(roomId)?.respawn(playerId)
    if (!room.combat.recordRespawn(roomId, playerId)) return
    room.broadcast(roomId, { type: "playerRespawned", playerId }, null)
  })

  let lastCheckpointStamp = 0
  router.register<PlayerActionMessage>("playerAction", ({ ws, roomId, playerId, room }, msg) => {
    const data = msg.data as any

    if(msg.actionType==="descentFloor"){descentFloor({ws,room,roomId,playerId},data);return}
    if(msg.actionType==="vortexFire"){acceptFire({ws,room,roomId,playerId},data);return}
    if(msg.actionType==="bladeCancel"){cancelBlade(ws,room);return}
    if(msg.actionType==="bladeStart" || msg.actionType==="bladeContact"){
      bladeAction({ws,roomId,playerId,room},msg.actionType==="bladeContact",data)
      return
    }
    if(msg.actionType==="riftFall"){
      const session=room.sessions.get(roomId)
      if(ws.matchHidden || (session && (session.stage!=="game" || !session.isReady(playerId))))return
      const result=room.rifts.get(roomId)?.fall(playerId,data,id=>{
        const target=room.getPlayer(roomId,id), peer=room.getSocket(roomId,id)
        if(!peer||peer.matchHidden||!target||target.state.motorbike||room.combat.isDead(roomId,id)||(session&&!session.isReady(id)))return
        return target.position
      })
      if(result){
        room.broadcast(roomId,result.frame,result.frame.done?null:playerId)
        for(const [id,event] of result.victims){
          if(shielded(room,roomId,id,Date.now()))continue
          room.combat.recordDebrisHit(roomId,id,result.cut,event.damage)
          room.sendToPlayer(roomId,id,event)
        }
      }
      return
    }
    if(msg.actionType==="riftContact"){
      const id=data?.victim
      if(ws.matchHidden || typeof id!=="string" || id.length>128) return
      const target=room.getPlayer(roomId,id), socket=room.getSocket(roomId,id), session=room.sessions.get(roomId)
      if(!target || !socket || socket.matchHidden || target.state.motorbike || room.combat.isDead(roomId,id)) return
      if(session && (session.stage!=="game" || !session.isReady(id) || !session.isReady(playerId))) return
      if(shielded(room,roomId,id,Date.now()))return
      const impact=room.rifts.get(roomId)?.contact(playerId,data,target.position)
      if(impact){
        room.combat.recordDebrisHit(roomId,id,impact.cut,impact.event.damage)
        room.sendToPlayer(roomId,id,impact.event)
      }
      return
    }
    if(msg.actionType==="riftDebris"){
      if(ws.matchHidden)return
      const update=room.rifts.get(roomId)?.debris(playerId,data)
      if(update)room.broadcast(roomId,update,playerId)
      return
    }
    if(msg.actionType==="riftCast" && descentLocked(room,roomId,playerId))return
    if(msg.actionType==="riftCast" || msg.actionType==="riftReset"){
      const scars=room.rifts.get(roomId), session=room.sessions.get(roomId)
      if(!scars || ws.matchHidden)return
      if(msg.actionType==="riftReset"){
        if(ws.editor && !session)room.broadcast(roomId,scars.clear())
        return
      }
      const p=room.getPlayer(roomId,playerId)
      if(!p || room.combat.isDead(roomId,playerId) || p.state.motorbike)return
      let config=data?.rift
      if(session){
        if(p.state.equippedWeapon===SWORD_ID){
          const kit=bladeKitFor(session,playerId,data?.uid,data?.slot)
          if(!kit?.slots.some(s=>s.skill==='rift'))return
          config=kit.rift
        }else config=scars.settingsFor(session,playerId,data?.uid,data?.slot)
        if(!config)return
      }else if(!ws.editor)return
      const update=scars.cast(playerId,p.position,data,config,Date.now(),cut=>room.combat.registerShot(roomId,playerId,{
        damage:cut.damage,origin:p.position,weaponId:RIFT_ID,weaponLabel:"RIFT"
      })?.projectileId)
      if(update)room.broadcast(roomId,update)
      return
    }

    if(msg.actionType==="motorbikePark")room.sessions?.get(roomId)?.vehiclePose(data)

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
      const day = room.days?.get(roomId)
      if (typeof data.id === "string" && day?.managesRace(data.id)) {
        const stamp = lastCheckpointStamp
        day.crossGate(playerId, data.id, data.state.session, data.pointId, data.state.laps, (completed, finishPlace) => {
          room.broadcast(roomId, {
            type: "playerAction", playerId, actionType: msg.actionType,
            data: { ...data, completed, receipt: true, state: { ...data.state, passedAt: stamp, finishPlace } }
          })
        })
        return
      }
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
      const swordRoom = isSwordItem(data.itemData) ? room.sessions.get(roomId) : undefined
      if (swordRoom) {
        const kit=bladeKitFor(swordRoom,playerId,data.itemData.uid,data.slot)
        if(!kit)return
        data.itemData.blade={...data.itemData.blade,...kit}
      }
      const spell = data.itemData.id === RIFT_ID
      if (spell) {
        const uid = data.itemData.uid
        if (typeof uid !== "string" || !uid || uid.length > 128) return
        const session = room.sessions.get(roomId)
        if (session) {
          const settings = room.rifts.get(roomId)?.settingsFor(session, playerId, uid, data.slot)
          if (!settings) return
          data.itemData.rift = settings
        }
      }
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
      if (spell) room.rifts.get(roomId)?.drop(data.itemData.uid)
      if (swordRoom) moveBlade(swordRoom, data.itemData.uid, "",data.itemData.blade)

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
      const swordRoom = isSwordItem(groundItem.itemData) ? room.sessions.get(roomId) : undefined
      if (swordRoom && groundItem.itemUid) moveBlade(swordRoom, groundItem.itemUid, playerId,groundItem.itemData.blade)
      if (groundItem.itemData.id === RIFT_ID && groundItem.itemUid && room.sessions.has(roomId)) {
        room.rifts.get(roomId)?.pickup(groundItem.itemUid, playerId, groundItem.itemData.rift as RiftSettings)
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

  router.register<EditorPlaceMessage>("editorPlace", (ctx, msg) => {
    const {roomId,playerId}=ctx
    if (!msg.data) return
    publishEdit(ctx, { type: "editorPlace", playerId, data: msg.data }, msg.mainBase===true && (msg.data as any).type==="spawn_point" && (msg.data as any).logicProperties?.matchOnly===true)
    logger.info(`Room:${roomId}`, `Editor place by ${playerId}`)
  })

  router.register<EditorRemoveMessage>("editorRemove", (ctx, msg) => {
    const {roomId,playerId}=ctx
    if (!msg.uuid) return
    publishEdit(ctx, { type: "editorRemove", playerId, uuid: msg.uuid })
    logger.info(`Room:${roomId}`, `Editor remove ${msg.uuid} by ${playerId}`)
  })

  router.register<EditorUpdateMessage>("editorUpdate", (ctx, msg) => {
    const {roomId,playerId}=ctx
    if (!msg.uuid || !msg.transform) return
    publishEdit(ctx, {
      type:      "editorUpdate",
      playerId,
      uuid:      msg.uuid,
      transform: msg.transform,
    })
  })

  // ── Game Config ────────────────────────────────────────────────────────

  router.register<GameConfigUpdateMessage>("gameConfigUpdate", (ctx, msg) => {
    const {roomId,playerId}=ctx
    if (!msg.configData) return
    try { validateCameraProfiles((msg.configData as any).cameraProfiles) } catch { return }
    let matchConfig
    try { matchConfig = validateMatchConfig((msg.configData as any).match) } catch { return }
    const {room}=ctx
    const matchUpdate = room.configureMatch(roomId, matchConfig)
    publishEdit(ctx, { type: "gameConfigUpdate", playerId, configData: msg.configData })
    if (matchUpdate) room.broadcast(roomId, matchUpdate, null)
    logger.info(`Room:${roomId}`, `Game config updated by ${playerId}`)
  })

  router.register<PlayerConfigUpdateMessage>("playerConfigUpdate", (ctx, msg) => {
    const {roomId,playerId}=ctx
    if (!msg.configData) return
    publishEdit(ctx, { type: "playerConfigUpdate", playerId, configData: msg.configData })
    logger.info(`Room:${roomId}`, `Player config updated by ${playerId}`)
  })

  // ── Simulation ─────────────────────────────────────────────────────────

  router.register<MatchPoint>("matchPoint", ({ ws, roomId, playerId, room }, msg) => {
    if (!ws.matchHidden) room.days.get(roomId)?.savePoint(playerId, msg.point, msg.run)
  })

  router.register<MatchPulse>("matchPulse", ({ ws, roomId, room, playerId }, msg) => {
    if (ws.matchHidden || typeof msg.signal !== "string" || msg.signal.length > 256 ||
      !Number.isSafeInteger(msg.serial) || msg.serial <= (ws.lastPulse ?? 0)) return
    const now = Date.now()
    if (!ws.pulseQuota || now - ws.pulseQuota.since >= 1000) ws.pulseQuota = { since: now, count: 0 }
    if (++ws.pulseQuota.count > 64) return
    ws.lastPulse = msg.serial
    room.days.get(roomId)?.pulse(msg.signal, playerId, msg.run, now)
  })

  router.register<MatchSync>("matchSync", ({ ws, roomId, room, playerId }, msg) => {
    if (!Number.isSafeInteger(msg.id)) return
    ws.matchHidden = true
    if (msg.hidden) {
      room.transferRiftPhysics(roomId,playerId)
      return
    }
    const state = room.days.get(roomId)?.snapshot(Date.now(), playerId)
    ws.matchHidden = false
    room.transferRiftPhysics(roomId,"")
    const rifts = room.rifts?.get(roomId)?.snapshot()
    room.send(ws, { type: "matchSynced", id: msg.id, state, rifts, serverTime: Date.now(), players: room.getRoomPlayers(roomId) })
  })

  router.register<import("../shared/playRoom.js").StageReady>("stageReady", ({room,roomId,playerId},msg) => {
    room.sessions.get(roomId)?.confirm(playerId,msg)
  })

  router.register<DayControl>("dayControl", ({ ws, roomId, room, playerId }, msg) => {
    if (room.sessions?.has(roomId)) return
    // An automatic Play can precede the first periodic player update.
    const player = room.getPlayer(roomId, playerId)
    if (player && msg.actor && (msg.action === "open" || msg.action === "play")) {
      player.position = safeVector(msg.actor.position)
      if (typeof msg.actor.role === "string") player.state.roleId = msg.actor.role.slice(0, 128)
    }
    if(ws.editor && msg.action==="stop"){
      const scars=room.rifts?.get(roomId)
      if(scars)room.broadcast(roomId,scars.clear())
    }
    room.days.get(roomId)?.control(msg, ws.editor === true)
  })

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
