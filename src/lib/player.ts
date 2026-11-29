import type { RepeatMode } from '../types'

export function nextTrackId(
  queue: string[],
  currentId: string | null,
  repeat: RepeatMode,
  shuffled: boolean,
): string | null {
  if (queue.length === 0) return null
  if (repeat === 'one' && currentId) return currentId
  const index = currentId ? queue.indexOf(currentId) : -1
  if (index >= 0 && index < queue.length - 1) return queue[index + 1]
  if (repeat === 'all') return queue[0]
  if (shuffled) {
    const candidates = queue.filter((id) => id !== currentId)
    return candidates[Math.floor(Math.random() * candidates.length)] ?? currentId
  }
  return null
}

export function previousTrackId(queue: string[], currentId: string | null): string | null {
  const index = currentId ? queue.indexOf(currentId) : -1
  return index > 0 ? queue[index - 1] : null
}

export function shuffledQueue(trackIds: string[], currentId: string | null): string[] {
  const rest = trackIds.filter((id) => id !== currentId)
  for (let index = rest.length - 1; index > 0; index -= 1) {
    const randomIndex = Math.floor(Math.random() * (index + 1))
    ;[rest[index], rest[randomIndex]] = [rest[randomIndex], rest[index]]
  }
  return currentId ? [currentId, ...rest] : rest
}
