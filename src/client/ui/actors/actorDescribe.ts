import type { ActorAction, ActorShot } from '../../../../server/shared/actorContract';

export const ACTION_INFO: Record<ActorAction['type'], { label: string; hint: string }> = {
 wait: { label: 'Esperar', hint: 'Se queda en el lugar durante un tiempo.' },
 look: { label: 'Mirar', hint: 'Mira hacia un jugador, punto u objeto.' },
 emote: { label: 'Hacer un emote', hint: 'Reproduce una animación.' },
 say: { label: 'Decir', hint: 'Muestra una frase y sigue.' },
 talk: { label: 'Conversar', hint: 'Ofrece una conversación a un jugador cercano.' },
 signal: { label: 'Enviar señal', hint: 'Envía una señal al mapa.' },
 shot: { label: 'Momento cinematográfico', hint: 'La cámara muestra algo y vuelve al jugador.' },
 ride: { label: 'Tomar el ascensor', hint: 'Lo llama, sube, elige el piso y baja ahí.' },
 routine: { label: 'Cambiar rutina', hint: 'Hace otra rutina y después vuelve a esta.' },
};

type Context = { emoteName(id: string): string | null; conversationName(id: string): string | null; routineName?(id: string): string | null; objectName(id: string): string | null };
export const SHOT_VIEWS: { value: ActorShot['view']; label: string }[] = [
 { value: 'actor', label: 'Enfocar al personaje' },
 { value: 'player', label: 'Enfocar al jugador' },
 { value: 'object', label: 'Mostrar un objeto' },
 { value: 'actor_pov', label: 'Ver con los ojos del personaje' },
 { value: 'player_pov', label: 'Ver con los ojos del jugador' },
];
export function describeShot(shot: ActorShot, objectName: (id: string) => string | null): string {
 const name = shot.objectId ? objectName(shot.objectId) : null;
 switch (shot.view) {
  case 'actor': return 'La cámara enfoca al personaje';
  case 'player': return 'La cámara enfoca al jugador';
  case 'object': return name ? `La cámara muestra «${name}»` : 'Elegí qué objeto muestra la cámara';
  case 'actor_pov': return `Se ve con los ojos del personaje${name ? `, mirando «${name}»` : ''}`;
  case 'player_pov': return 'Se ve con los ojos del jugador';
 }
}
export function describeAction(action: ActorAction, ctx: Context): string {
 switch (action.type) {
  case 'wait': return `Espera ${action.seconds} s`;
  case 'look':
   if (action.target === 'player') return 'Mira al jugador más cercano';
   if (action.target === 'point') return 'Mira hacia un punto';
   return action.objectId && ctx.objectName(action.objectId) ? `Mira a «${ctx.objectName(action.objectId)}»` : 'Elegí un objeto';
  case 'emote': {
   const name = action.emoteId && ctx.emoteName(action.emoteId);
   if (!name) return 'Elegí un emote';
   return `Hace ${name} ${action.seconds === null ? 'una vez' : `durante ${action.seconds} s`}`;
  }
  case 'say': return `Dice «${action.text}» (${action.seconds} s) y sigue`;
  case 'talk': {
   const name = action.conversationId && ctx.conversationName(action.conversationId);
   return name ? `Ofrece hablar «${name}» hasta ${action.waitSeconds} s` : 'Elegí una conversación';
  }
  case 'shot': return `${describeShot(action.shot, ctx.objectName)} (${action.shot.seconds} s)`;
  case 'ride': return action.objectId && ctx.objectName(action.objectId) ? `Toma el ascensor hasta el piso ${action.stop}` : 'Elegí un ascensor';
  case 'routine': { const name = ctx.routineName?.(action.routineId); return name ? `Empieza la rutina «${name}»` : 'Elegí una rutina'; }
  case 'signal': return action.signal ? `Envía la señal «${action.signal}»` : 'Elegí una señal';
 }
}
