import { AuthError } from "../services/AuthService.js"

const MAX_KEYS = 20_000
const windows = new Map<string, { until: number; count: number }>()

/** Fixed window per key, kept in memory. Throws 429 when the person goes over the limit. */
export function rateLimit(key: string, limit: number, windowMs: number, message = "Demasiados intentos. Probá de nuevo en un momento."): void {
  const now = Date.now()
  const current = windows.get(key)
  if (current && current.until > now) {
    if (current.count >= limit) throw new AuthError(429, message)
    current.count += 1
    return
  }
  if (windows.size >= MAX_KEYS) {
    for (const [id, entry] of windows) if (entry.until <= now) windows.delete(id)
    if (windows.size >= MAX_KEYS) windows.clear()
  }
  windows.set(key, { until: now + windowMs, count: 1 })
}

export function resetRateLimits(): void {
  windows.clear()
}
