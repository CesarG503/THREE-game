import type { ActorConversation, ActorDialogueNode, ActorShot } from './actorContract.js';

export interface TalkView {
  actorName: string;
  style: ActorConversation['style'];
  text: string;
  choices: { id: string; label: string }[];
  /** Camera moment while this message is on screen, only for whoever is talking. */
  shot?: ActorShot;
}

export interface TalkEffects {
  signal(id: string): void;
  emote(id: string): void;
  routine(id: string): void;
}

type CloseReason = 'choice' | 'exit' | 'away' | 'lost';

export class ActorTalk {
  private current: ActorDialogueNode | null = null;
  private currentView: TalkView | null = null;
  private currentStep = 0;
  private processing = false;
  private closed = false;

  constructor(
    private readonly actorName: string,
    private readonly conversation: ActorConversation,
    private readonly effects: TalkEffects,
    private readonly onChange: () => void,
    private readonly onClose: (reason: CloseReason) => void,
  ) {
    const first = conversation.nodes.find((node) => node.id === conversation.startNodeId) ?? conversation.nodes[0];
    if (first) this.show(first);
    else {
      this.closed = true;
      queueMicrotask(() => this.onClose('lost'));
    }
  }

  get view(): TalkView | null { return this.currentView; }
  get step(): number { return this.currentStep; }

  choose(choiceId: string, step: number): boolean {
    if (this.closed || this.processing || step !== this.currentStep || !this.current) return false;
    const choice = this.current.choices.find((item) => item.id === choiceId);
    const continuation = this.current.choices.length === 0 && choiceId === '__continue';
    if (!choice && !continuation) return false;
    this.processing = true;
    try {
      const result = choice?.result ?? { type: 'close' as const };
      switch (result.type) {
        case 'goto': {
          const node = this.conversation.nodes.find((item) => item.id === result.nodeId);
          if (node) { this.show(node); this.onChange(); }
          else this.close('lost');
          break;
        }
        case 'close': this.close('choice'); break;
        case 'signal': this.effects.signal(result.signal); this.close('choice'); break;
        case 'emote': this.close('choice'); this.effects.emote(result.emoteId); break;
        case 'routine': this.close('choice'); this.effects.routine(result.routineId); break;
      }
      return true;
    } finally {
      this.processing = false;
    }
  }

  close(reason: CloseReason): void {
    if (this.closed) return;
    this.closed = true;
    this.current = null;
    this.currentView = null;
    this.onClose(reason);
  }

  private show(node: ActorDialogueNode): void {
    this.current = node;
    this.currentStep++;
    this.currentView = {
      actorName: this.actorName,
      style: this.conversation.style,
      text: node.text,
      choices: node.choices.length ? node.choices.map(({ id, label }) => ({ id, label })) : [{ id: '__continue', label: 'Continuar' }],
      ...(node.shot ? { shot: node.shot } : {}),
    };
  }
}
