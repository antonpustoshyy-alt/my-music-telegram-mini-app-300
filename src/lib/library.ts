import type { LibrarySnapshot } from '../types'

export const formatDuration = (seconds: number) => {
  const safeSeconds = Math.max(0, Math.floor(seconds))
  const minutes = Math.floor(safeSeconds / 60)
  return `${minutes}:${String(safeSeconds % 60).padStart(2, '0')}`
}

export const formatBytes = (bytes: number) => {
  if (bytes < 1_024 ** 2) return `${Math.round(bytes / 1_024)} КБ`
  return `${(bytes / 1_024 ** 3).toFixed(bytes >= 1_024 ** 3 ? 1 : 2)} ГБ`
}

export function createEmptyLibrary(): LibrarySnapshot {
  return { tracks: [], playlists: [], usedBytes: 0, quotaBytes: 8 * 1_024 ** 3, source: 'api' }
}

export function createDemoLibrary(): LibrarySnapshot {
  return {
    tracks: [],
    playlists: [],
    usedBytes: 0,
    quotaBytes: 8 * 1_024 ** 3,
    source: 'demo',
  }
}
