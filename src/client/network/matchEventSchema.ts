export interface MatchUpdate {
  scores: Record<string, number>
  remainingSeconds: number | null
  winnerId: string | null
  draw: boolean
}

export function parseMatchUpdate(value: unknown): MatchUpdate | null {
  if (!value || typeof value !== "object" || Array.isArray(value)) return null
  const message = value as Record<string, unknown>
  if (message.type !== "matchUpdate" || !message.scores || typeof message.scores !== "object" || Array.isArray(message.scores)) return null
  const scores: Record<string, number> = {}
  for (const [id, score] of Object.entries(message.scores)) {
    if (!id || !Number.isInteger(score) || (score as number) < 0) return null
    scores[id] = score as number
  }
  if (!(message.remainingSeconds === null || (Number.isInteger(message.remainingSeconds) && (message.remainingSeconds as number) >= 0))) return null
  if (!(message.winnerId === null || typeof message.winnerId === "string") || typeof message.draw !== "boolean") return null
  return { scores, remainingSeconds: message.remainingSeconds as number | null, winnerId: message.winnerId as string | null, draw: message.draw }
}
