export interface MatchConfig {
  mode: "first-to"
  koTarget: number
  timeLimitSeconds?: number
}

export interface MatchSnapshot {
  type: "matchUpdate"
  scores: Record<string, number>
  remainingSeconds: number | null
  winnerId: string | null
  draw: boolean
}

export function validateMatchConfig(value: unknown): MatchConfig | null {
  if (value === undefined || value === null) return null
  if (!value || typeof value !== "object" || Array.isArray(value)) throw new Error("gameConfig.match must be an object")
  const match = value as Record<string, unknown>
  if (Object.keys(match).some((key) => !["mode", "koTarget", "timeLimitSeconds"].includes(key))) throw new Error("gameConfig.match contains unknown fields")
  if (match.mode !== "first-to" || !Number.isInteger(match.koTarget) || Number(match.koTarget) < 1 || Number(match.koTarget) > 20) throw new Error("gameConfig.match has invalid mode or koTarget")
  if (match.timeLimitSeconds !== undefined && (!Number.isInteger(match.timeLimitSeconds) || Number(match.timeLimitSeconds) < 0 || Number(match.timeLimitSeconds) > 1800)) throw new Error("gameConfig.match.timeLimitSeconds is invalid")
  return { mode: "first-to", koTarget: Number(match.koTarget), ...(match.timeLimitSeconds === undefined ? {} : { timeLimitSeconds: Number(match.timeLimitSeconds) }) }
}

export class MatchTracker {
  private config: MatchConfig | null = null
  private scores = new Map<string, number>()
  private startedAt: number | null = null
  private result: { winnerId: string | null; draw: boolean } | null = null

  constructor(private now: () => number = () => Date.now()) {}

  get isActive(): boolean { return this.config !== null }

  configure(config: MatchConfig | null): MatchSnapshot | null {
    this.config = config
    this.scores.clear()
    this.startedAt = config ? this.now() : null
    this.result = null
    return config ? this.snapshot() : null
  }

  recordKill(killerId: string | null, victimId: string): MatchSnapshot | null {
    // The caller passes only CombatTracker's verified killerId. Null killers (uncredited falls/environmental deaths) and self-kills do not score.
    if (!this.config || this.result || !killerId || killerId === victimId) return null
    const score = (this.scores.get(killerId) ?? 0) + 1
    this.scores.set(killerId, score)
    if (score >= this.config.koTarget) this.result = { winnerId: killerId, draw: false }
    return this.snapshot()
  }

  tick(): MatchSnapshot | null {
    if (!this.config || this.result || !this.config.timeLimitSeconds || this.startedAt === null) return null
    if (this.now() - this.startedAt < this.config.timeLimitSeconds * 1000) return null
    const top = Math.max(0, ...this.scores.values())
    const leaders = [...this.scores].filter(([, score]) => score === top).map(([id]) => id)
    this.result = top === 0 || leaders.length !== 1 ? { winnerId: null, draw: true } : { winnerId: leaders[0]!, draw: false }
    return this.snapshot()
  }

  snapshot(): MatchSnapshot {
    const remaining = this.config?.timeLimitSeconds && this.startedAt !== null
      ? Math.max(0, Math.ceil(this.config.timeLimitSeconds - (this.now() - this.startedAt) / 1000))
      : null
    return { type: "matchUpdate", scores: Object.fromEntries(this.scores), remainingSeconds: remaining, winnerId: this.result?.winnerId ?? null, draw: this.result?.draw ?? false }
  }
}
