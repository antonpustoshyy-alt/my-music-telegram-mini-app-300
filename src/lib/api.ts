import type { LibrarySnapshot, Playlist } from '../types'
import { createDemoLibrary } from './library'
import { initTelegram, isTelegramContext } from './telegram'

const apiBaseUrl = import.meta.env.VITE_API_BASE_URL?.replace(/\/$/, '')
const APP_SESSION_STORAGE_KEY = 'my-music-app-session'
let pageSession = ''

function authorizationHeaders(): Record<string, string> {
  const initData = initTelegram()
  const search = new URLSearchParams(window.location.search)
  const hash = new URLSearchParams(window.location.hash.replace(/^#/, ''))
  let session = search.get('session') || hash.get('session') || ''
  if (session) {
    pageSession = session
    try { window.sessionStorage.setItem(APP_SESSION_STORAGE_KEY, session) } catch { /* Keep the session in memory for this page. */ }
    search.delete('session')
    hash.delete('session')
    const nextUrl = `${window.location.pathname}${search.size ? `?${search}` : ''}${hash.size ? `#${hash}` : ''}`
    window.history.replaceState(window.history.state, '', nextUrl)
  } else if (!pageSession) {
    try { pageSession = window.sessionStorage.getItem(APP_SESSION_STORAGE_KEY) ?? '' } catch { /* Session storage may be disabled. */ }
  }
  return initData
    ? { 'X-Telegram-Init-Data': initData }
    : pageSession
      ? { 'X-MY-MUSIC-SESSION': pageSession }
      : {}
}

export async function loadLibrary(): Promise<LibrarySnapshot> {
  if (!apiBaseUrl) return createDemoLibrary()
  const authorization = authorizationHeaders()
  if (!Object.keys(authorization).length) {
    if (!isTelegramContext()) return createDemoLibrary()
    throw new Error('telegram_init_data_missing')
  }

  const response = await fetch(`${apiBaseUrl}/v1/library`, {
    headers: authorization,
  })
  if (!response.ok) throw new Error('Не удалось загрузить медиатеку')
  return response.json() as Promise<LibrarySnapshot>
}

async function authenticatedFetch(path: string, init: RequestInit = {}) {
  if (!apiBaseUrl) throw new Error('api_not_configured')
  const authorization = authorizationHeaders()
  if (!Object.keys(authorization).length) throw new Error('telegram_init_data_missing')
  const response = await fetch(`${apiBaseUrl}${path}`, {
    ...init,
    headers: { ...init.headers, ...authorization },
  })
  if (!response.ok) throw new Error(`api_${response.status}`)
  return response
}

export async function getStreamUrl(trackId: string, fallback?: string) {
  if (!apiBaseUrl || !Object.keys(authorizationHeaders()).length) return fallback
  const response = await authenticatedFetch('/v1/stream-tickets', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ trackId }),
  })
  const { token } = await response.json() as { token: string }
  return `${apiBaseUrl}/v1/tracks/${trackId}/stream?ticket=${encodeURIComponent(token)}`
}

export async function updateFavorite(trackId: string, isFavorite: boolean) {
  await authenticatedFetch(`/v1/tracks/${trackId}/favorite?value=${isFavorite ? '1' : '0'}`, { method: 'PATCH' })
}

export async function removeTrack(trackId: string) {
  await authenticatedFetch(`/v1/tracks/${trackId}`, { method: 'DELETE' })
}

export async function createPlaylist(name: string, trackIds: string[]): Promise<Playlist> {
  const response = await authenticatedFetch('/v1/playlists', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ name, trackIds }),
  })
  return response.json() as Promise<Playlist>
}

export async function addTrackToPlaylist(playlistId: string, trackId: string) {
  await authenticatedFetch(`/v1/playlists/${playlistId}/tracks`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ trackId }),
  })
}
