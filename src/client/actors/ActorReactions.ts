import type { ActorReaction } from '../../../server/shared/actorContract';

type ReactionState = { reaction: ActorReaction; cooldown: number; armed: boolean };

export class ActorReactions {
  private readonly states: ReactionState[];
  private sightElapsed = 0.25;
  private firing = false;

  constructor(reactions: ActorReaction[], private readonly fire: (reaction: ActorReaction) => boolean) {
    this.states = reactions.map((reaction) => ({ reaction, cooldown: 0, armed: true }));
  }

  get hasInteract(): boolean {
    return this.states.some(({ reaction }) => reaction.trigger === 'interact');
  }

  update(dt: number, playerDistance: number | null, canSee: () => boolean): void {
    if (Number.isFinite(dt) && dt > 0) {
      this.sightElapsed = Math.min(0.25, this.sightElapsed + dt);
      for (const state of this.states) state.cooldown = Math.max(0, state.cooldown - dt);
    }
    let sight: boolean | undefined;
    for (const state of this.states) {
      const { reaction } = state;
      if (reaction.trigger !== 'near') continue;
      if (playerDistance === null || playerDistance > reaction.radius * 1.25 + 0.5) state.armed = true;
      if (!state.armed || state.cooldown > 0 || playerDistance === null || !(playerDistance <= reaction.radius)) continue;
      if (sight === undefined && this.sightElapsed >= 0.25) {
        this.sightElapsed = 0;
        sight = canSee();
      }
      if (sight && this.apply(state)) state.armed = false;
    }
  }

  interact(): boolean {
    for (const state of this.states) {
      if (state.reaction.trigger === 'interact' && this.apply(state)) return true;
    }
    return false;
  }

  signal(name: string): void {
    if (!name) return;
    for (const state of this.states) {
      if (state.reaction.trigger === 'signal' && state.reaction.signal === name && state.cooldown <= 0) this.apply(state);
    }
  }

  routineEnded(): void {
    for (const state of this.states) {
      if (state.reaction.trigger === 'routine_end' && state.cooldown <= 0) this.apply(state);
    }
  }

  private apply(state: ReactionState): boolean {
    if (this.firing) return false;
    this.firing = true;
    try {
      if (!this.fire(state.reaction)) return false;
      state.cooldown = state.reaction.cooldown;
      return true;
    } finally {
      this.firing = false;
    }
  }
}
