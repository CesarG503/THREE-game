import type { HandlerContext } from "./MessageRouter.js"
import type { EditorSpaceMessage, OutgoingMessage } from "../types.js"

// The room suffix is never supplied by the client. Angle brackets cannot
// occur in a public room key. Play and ordinary visitors never enter here.
export const lobbyRoom=(root:string)=>"<EditorLobby>"+root

export function switchEditorSpace({room,ws,roomId,playerId}:HandlerContext,msg:EditorSpaceMessage){
  if(!ws.editor || !ws.editorRoot || (msg.space!=="game" && msg.space!=="lobby"))return
  const target=msg.space==="lobby"?lobbyRoom(ws.editorRoot):ws.editorRoot
  if(target!==roomId){
    room.moveParty(roomId,target,[playerId])
    room.closeIfEmpty(roomId)
  }
  const position=msg.position
  if(position && [position.x,position.y,position.z].every(Number.isFinite))
    room.updatePlayer(target,playerId,{position})
  room.send(ws,{type:"editorSpaceReady",space:msg.space,serial:msg.serial,
    raceSession:room.getRaceSession(target),state:room.days.get(target)?.snapshot(Date.now(), playerId)})
  room.syncParty(target,[playerId])
}

// Only authored content crosses the boundary, tagged with its source canvas.
// Presence, simulation, combat, chat and transient events use ws.roomId.
export function publishEdit(ctx:HandlerContext,message:OutgoingMessage,mainBase=false) {
  const {room,ws,roomId,playerId}=ctx
  if(!ws.editorRoot || !ws.editor){
    if(!room.sessions?.has(roomId))room.broadcast(roomId,message,playerId)
    return
  }
  const space=mainBase || roomId===ws.editorRoot?"game":"lobby"
  const scoped={...message,space} as const
  room.broadcast(ws.editorRoot,scoped,playerId,true)
  room.broadcast(lobbyRoom(ws.editorRoot),scoped,playerId,true)
}
