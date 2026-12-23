import type { ActorAction } from '../../../../server/shared/actorContract';

export const ACTION_INFO: Record<ActorAction['type'], { label: string; hint: string }> = {
 wait: { label: 'Esperar', hint: 'Se queda en el lugar durante un tiempo.' },
 look: { label: 'Mirar', hint: 'Mira hacia un jugador, punto u objeto.' },
 emote: { label: 'Hacer un emote', hint: 'Reproduce una animación.' },
 say: { label: 'Decir', hint: 'Muestra una frase y sigue.' },
 talk: { label: 'Conversar', hint: 'Ofrece una conversación a un jugador cercano.' },
 signal: { label: 'Enviar señal', hint: 'Envía una señal al mapa.' },
};

type Context = { emoteName(id: string): string | null; conversationName(id: string): string | null; objectName(id: string): string | null };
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
  case 'signal': return action.signal ? `Envía la señal «${action.signal}»` : 'Elegí una señal';
 }
}
