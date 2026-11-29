export interface Env {
  DB: D1Database
  MUSIC: R2Bucket
  BOT_TOKEN: string
  TELEGRAM_WEBHOOK_SECRET: string
  ALLOWED_TELEGRAM_ID: string
  STREAM_TOKEN_SECRET: string
  PUBLIC_APP_URL: string
}

type TelegramUser = { id: number; first_name?: string }
type Authorized = { userId: string }
type TrackRow = {
  id: string
  title: string
  artist: string
  album: string
  duration_seconds: number
  format: 'MP3' | 'FLAC' | 'M4A'
  size_bytes: number
  created_at: string
  favorite: number
}
type TelegramFile = { file_path: string; file_size?: number }
type TelegramMedia = {
  file_id: string
  file_name?: string
  mime_type?: string
  file_size?: number
  duration?: number
  title?: string
  performer?: string
  thumbnail?: { file_id: string }
}
type TelegramUpdate = {
  update_id: number
  message?: { from?: TelegramUser; chat?: { id: number }; text?: string; audio?: TelegramMedia; document?: TelegramMedia }
}

const MAX_STORAGE_BYTES = 8 * 1024 ** 3
// Telegram's hosted Bot API getFile endpoint currently allows downloads up to 20 MB.
const MAX_UPLOAD_BYTES = 20 * 1024 ** 2
const TICKET_TTL_SECONDS = 10 * 60
const APP_SESSION_TTL_SECONDS = 12 * 60 * 60
const allowedTypes: Record<string, { format: 'MP3' | 'FLAC' | 'M4A'; mime: string }> = {
  mp3: { format: 'MP3', mime: 'audio/mpeg' },
  flac: { format: 'FLAC', mime: 'audio/flac' },
  m4a: { format: 'M4A', mime: 'audio/mp4' },
  aac: { format: 'M4A', mime: 'audio/aac' },
}

const textEncoder = new TextEncoder()
const textDecoder = new TextDecoder()

export default {
  async fetch(request: Request, env: Env): Promise<Response> {
    const url = new URL(request.url)
    const cors = corsHeaders(request, env)
    if (request.method === 'OPTIONS') return new Response(null, { status: 204, headers: cors })

    try {
      if (request.method === 'GET' && url.pathname === '/health') return json({ ok: true }, 200, cors)
      if (request.method === 'POST' && url.pathname === '/telegram/webhook') return handleWebhook(request, env)

      if (request.method === 'GET' && url.pathname === '/v1/tracks/' + url.pathname.split('/')[3] + '/stream') {
        return withCors(await streamTrack(request, url, env), cors)
      }

      const auth = await authorize(request, env)
      if (request.method === 'GET' && url.pathname === '/v1/library') return json(await getLibrary(auth.userId, env), 200, cors)
      if (request.method === 'POST' && url.pathname === '/v1/stream-tickets') return json(await createStreamTicket(request, auth.userId, env), 201, cors)
      if (request.method === 'POST' && url.pathname === '/v1/playlists') return json(await createPlaylist(request, auth.userId, env), 201, cors)
      if (request.method === 'POST' && /^\/v1\/playlists\/[^/]+\/tracks$/.test(url.pathname)) return json(await addTrackToPlaylist(request, url, auth.userId, env), 201, cors)
      if (request.method === 'PATCH' && /^\/v1\/tracks\/[^/]+\/favorite$/.test(url.pathname)) return json(await changeFavorite(url, auth.userId, env), 200, cors)
      if (request.method === 'DELETE' && /^\/v1\/tracks\/[^/]+$/.test(url.pathname)) return json(await deleteTrack(url, auth.userId, env), 200, cors)

      return json({ error: 'not_found' }, 404, cors)
    } catch (error) {
      const status = error instanceof ApiError ? error.status : 500
      const message = error instanceof ApiError ? error.message : 'internal_error'
      return json({ error: message }, status, cors)
    }
  },
} satisfies ExportedHandler<Env>

class ApiError extends Error {
  constructor(readonly status: number, message: string) {
    super(message)
  }
}

function corsHeaders(request: Request, env: Env) {
  const origin = request.headers.get('Origin')
  const headers = new Headers({ Vary: 'Origin' })
  if (origin && origin === env.PUBLIC_APP_URL) {
    headers.set('Access-Control-Allow-Origin', origin)
    headers.set('Access-Control-Allow-Headers', 'Content-Type, X-Telegram-Init-Data, X-MY-MUSIC-SESSION')
    headers.set('Access-Control-Allow-Methods', 'GET, POST, PATCH, DELETE, OPTIONS')
  }
  return headers
}

function withCors(response: Response, cors: Headers) {
  const headers = new Headers(response.headers)
  cors.forEach((value, key) => headers.set(key, value))
  return new Response(response.body, { status: response.status, headers })
}

function json(value: unknown, status: number, extra = new Headers()) {
  const headers = new Headers(extra)
  headers.set('Content-Type', 'application/json; charset=utf-8')
  headers.set('Cache-Control', 'no-store')
  return new Response(JSON.stringify(value), { status, headers })
}

async function authorize(request: Request, env: Env): Promise<Authorized> {
  const initData = request.headers.get('X-Telegram-Init-Data')
  if (initData) {
    const user = await validateInitData(initData, env.BOT_TOKEN)
    if (!isAllowedTelegramId(String(user.id), env)) throw new ApiError(403, 'access_denied')
    return { userId: String(user.id) }
  }

  const session = request.headers.get('X-MY-MUSIC-SESSION')
  if (!session) throw new ApiError(401, 'telegram_init_data_required')
  return { userId: await verifyAppSession(session, env) }
}

async function validateInitData(initData: string, botToken: string): Promise<TelegramUser> {
  const params = new URLSearchParams(initData)
  const hash = params.get('hash')
  const authDate = Number(params.get('auth_date'))
  const userJson = params.get('user')
  if (!hash || !authDate || !userJson) throw new ApiError(401, 'invalid_telegram_init_data')
  if (Math.abs(Date.now() / 1000 - authDate) > 86_400) throw new ApiError(401, 'expired_telegram_init_data')

  params.delete('hash')
  const dataCheckString = [...params.entries()].sort(([a], [b]) => a.localeCompare(b)).map(([key, value]) => `${key}=${value}`).join('\n')
  const secret = await hmac('WebAppData', botToken)
  const actualHash = await hmacBytes(secret, dataCheckString)
  const expectedHash = hexToBytes(hash)
  if (!expectedHash || !timingSafeEqual(actualHash, expectedHash)) throw new ApiError(401, 'invalid_telegram_signature')

  try {
    return JSON.parse(userJson) as TelegramUser
  } catch {
    throw new ApiError(401, 'invalid_telegram_user')
  }
}

async function getLibrary(userId: string, env: Env) {
  const { results = [] } = await env.DB.prepare(`
    SELECT t.id, t.title, t.artist, t.album, t.duration_seconds, t.format, t.size_bytes, t.created_at,
           EXISTS(SELECT 1 FROM favorites f WHERE f.track_id = t.id AND f.user_id = ?) AS favorite
    FROM tracks t WHERE t.user_id = ? ORDER BY t.created_at DESC
  `).bind(userId, userId).all<TrackRow>()
  const tracks = results.map((track, index) => ({
    id: track.id, title: track.title, artist: track.artist, album: track.album,
    duration: track.duration_seconds, format: track.format, sizeBytes: track.size_bytes,
    addedAt: track.created_at, coverHue: (index * 29 + 204) % 360, coverStyle: index % 6,
    isFavorite: Boolean(track.favorite),
  }))
  const usage = await env.DB.prepare('SELECT COALESCE(SUM(size_bytes), 0) AS usedBytes FROM tracks WHERE user_id = ?').bind(userId).first<{ usedBytes: number }>()
  const playlists = await loadPlaylists(userId, env)
  return { tracks, playlists, usedBytes: usage?.usedBytes ?? 0, quotaBytes: MAX_STORAGE_BYTES, source: 'api' as const }
}

async function loadPlaylists(userId: string, env: Env) {
  const { results = [] } = await env.DB.prepare(`
    SELECT p.id, p.name, GROUP_CONCAT(pt.track_id) AS trackIds
    FROM playlists p LEFT JOIN playlist_tracks pt ON pt.playlist_id = p.id
    WHERE p.user_id = ? GROUP BY p.id ORDER BY p.created_at DESC
  `).bind(userId).all<{ id: string; name: string; trackIds: string | null }>()
  return results.map((playlist, index) => ({
    id: playlist.id, name: playlist.name, trackIds: playlist.trackIds?.split(',') ?? [], hue: (index * 67 + 190) % 360,
  }))
}

async function createStreamTicket(request: Request, userId: string, env: Env) {
  const body = await request.json<{ trackId?: string }>().catch((): { trackId?: string } => ({}))
  const trackId = body.trackId
  if (!trackId) throw new ApiError(400, 'track_id_required')
  const track = await env.DB.prepare('SELECT id FROM tracks WHERE id = ? AND user_id = ?').bind(trackId, userId).first<{ id: string }>()
  if (!track) throw new ApiError(404, 'track_not_found')
  const expiresAt = Math.floor(Date.now() / 1000) + TICKET_TTL_SECONDS
  const payload = `${trackId}.${userId}.${expiresAt}`
  const signature = toBase64Url(await hmac(env.STREAM_TOKEN_SECRET, payload))
  return { token: `${toBase64Url(textEncoder.encode(payload))}.${signature}`, expiresAt }
}

async function createPlaylist(request: Request, userId: string, env: Env) {
  const body = await request.json<{ name?: string; trackIds?: string[] }>().catch((): { name?: string; trackIds?: string[] } => ({}))
  const name = body.name?.trim()
  const requestedTrackIds = [...new Set(body.trackIds ?? [])]
  if (!name || name.length > 80) throw new ApiError(400, 'invalid_playlist_name')
  if (requestedTrackIds.length > 300) throw new ApiError(400, 'too_many_tracks')
  if (requestedTrackIds.length > 0) {
    const placeholders = requestedTrackIds.map(() => '?').join(',')
    const { results = [] } = await env.DB.prepare(`SELECT id FROM tracks WHERE user_id = ? AND id IN (${placeholders})`).bind(userId, ...requestedTrackIds).all<{ id: string }>()
    if (results.length !== requestedTrackIds.length) throw new ApiError(400, 'invalid_playlist_tracks')
  }
  const id = crypto.randomUUID()
  await env.DB.batch([
    env.DB.prepare('INSERT INTO playlists (id, user_id, name) VALUES (?, ?, ?)').bind(id, userId, name),
    ...requestedTrackIds.map((trackId, position) => env.DB.prepare('INSERT INTO playlist_tracks (playlist_id, track_id, position) VALUES (?, ?, ?)').bind(id, trackId, position)),
  ])
  return { id, name, trackIds: requestedTrackIds, hue: 210 }
}

async function addTrackToPlaylist(request: Request, url: URL, userId: string, env: Env) {
  const playlistId = url.pathname.split('/')[3]
  const body = await request.json<{ trackId?: string }>().catch((): { trackId?: string } => ({}))
  if (!playlistId || !body.trackId) throw new ApiError(400, 'track_id_required')
  const [playlist, track, position] = await Promise.all([
    env.DB.prepare('SELECT id FROM playlists WHERE id = ? AND user_id = ?').bind(playlistId, userId).first(),
    env.DB.prepare('SELECT id FROM tracks WHERE id = ? AND user_id = ?').bind(body.trackId, userId).first(),
    env.DB.prepare('SELECT COUNT(*) AS count FROM playlist_tracks WHERE playlist_id = ?').bind(playlistId).first<{ count: number }>(),
  ])
  if (!playlist || !track) throw new ApiError(404, 'playlist_or_track_not_found')
  await env.DB.prepare('INSERT OR IGNORE INTO playlist_tracks (playlist_id, track_id, position) VALUES (?, ?, ?)').bind(playlistId, body.trackId, position?.count ?? 0).run()
  return { playlistId, trackId: body.trackId, added: true }
}

async function streamTrack(request: Request, url: URL, env: Env) {
  const trackId = url.pathname.split('/')[3]
  const token = url.searchParams.get('ticket')
  if (!trackId || !token) throw new ApiError(401, 'stream_ticket_required')
  const userId = await verifyTicket(token, trackId, env)
  const track = await env.DB.prepare('SELECT audio_key, mime_type FROM tracks WHERE id = ? AND user_id = ?').bind(trackId, userId).first<{ audio_key: string; mime_type: string }>()
  if (!track) throw new ApiError(404, 'track_not_found')

  const range = parseRange(request.headers.get('Range'))
  const object = await env.MUSIC.get(track.audio_key, range ? { range } : undefined)
  if (!object) throw new ApiError(404, 'audio_not_found')
  const headers = new Headers({
    'Accept-Ranges': 'bytes',
    'Cache-Control': 'private, no-store',
    'Content-Type': track.mime_type,
    ETag: object.httpEtag,
  })
  if (object.range && isOffsetRange(object.range)) {
    const { offset, length } = object.range
    headers.set('Content-Length', String(length))
    headers.set('Content-Range', `bytes ${offset}-${offset + length - 1}/${object.size}`)
    return new Response(object.body, { status: 206, headers })
  }
  headers.set('Content-Length', String(object.size))
  return new Response(object.body, { headers })
}

function isOffsetRange(range: R2Range): range is { offset: number; length: number } {
  return 'offset' in range && 'length' in range && typeof range.offset === 'number' && typeof range.length === 'number'
}

function parseRange(header: string | null): R2Range | null {
  if (!header) return null
  const match = /^bytes=(\d+)-(\d*)$/.exec(header)
  if (!match) throw new ApiError(416, 'invalid_range')
  const offset = Number(match[1])
  const end = match[2] ? Number(match[2]) : undefined
  if (!Number.isSafeInteger(offset) || (end !== undefined && (!Number.isSafeInteger(end) || end < offset))) throw new ApiError(416, 'invalid_range')
  return end === undefined ? { offset } : { offset, length: end - offset + 1 }
}

async function verifyTicket(token: string, trackId: string, env: Env) {
  const [encodedPayload, signature] = token.split('.')
  if (!encodedPayload || !signature) throw new ApiError(401, 'invalid_stream_ticket')
  const payload = textDecoder.decode(fromBase64Url(encodedPayload))
  const expected = toBase64Url(await hmac(env.STREAM_TOKEN_SECRET, payload))
  if (!timingSafeEqual(textEncoder.encode(signature), textEncoder.encode(expected))) throw new ApiError(401, 'invalid_stream_ticket')
  const [ticketTrackId, userId, expiresRaw] = payload.split('.')
  if (ticketTrackId !== trackId || !userId || Number(expiresRaw) < Date.now() / 1000) throw new ApiError(401, 'expired_stream_ticket')
  if (!isAllowedTelegramId(userId, env)) throw new ApiError(403, 'access_denied')
  return userId
}

function isAllowedTelegramId(userId: string, env: Env) {
  return env.ALLOWED_TELEGRAM_ID.split(/[\s,]+/).filter(Boolean).includes(userId)
}

async function changeFavorite(url: URL, userId: string, env: Env) {
  const trackId = url.pathname.split('/')[3]
  const body = await urlBodyBoolean(url)
  const exists = await env.DB.prepare('SELECT id FROM tracks WHERE id = ? AND user_id = ?').bind(trackId, userId).first()
  if (!exists) throw new ApiError(404, 'track_not_found')
  if (body) await env.DB.prepare('INSERT OR IGNORE INTO favorites (user_id, track_id) VALUES (?, ?)').bind(userId, trackId).run()
  else await env.DB.prepare('DELETE FROM favorites WHERE user_id = ? AND track_id = ?').bind(userId, trackId).run()
  return { trackId, isFavorite: body }
}

// The boolean is conveyed by ?value=1. Client mutations stay simple and do not leak state into URL logs beyond true/false.
function urlBodyBoolean(url: URL) { return url.searchParams.get('value') === '1' }

async function deleteTrack(url: URL, userId: string, env: Env) {
  const trackId = url.pathname.split('/')[3]
  const track = await env.DB.prepare('SELECT audio_key, cover_key FROM tracks WHERE id = ? AND user_id = ?').bind(trackId, userId).first<{ audio_key: string; cover_key: string | null }>()
  if (!track) throw new ApiError(404, 'track_not_found')
  await env.MUSIC.delete([track.audio_key, ...(track.cover_key ? [track.cover_key] : [])])
  await env.DB.batch([
    env.DB.prepare('DELETE FROM favorites WHERE user_id = ? AND track_id = ?').bind(userId, trackId),
    env.DB.prepare('DELETE FROM playlist_tracks WHERE track_id = ?').bind(trackId),
    env.DB.prepare('DELETE FROM tracks WHERE id = ? AND user_id = ?').bind(trackId, userId),
  ])
  return { deleted: true, trackId }
}

async function handleWebhook(request: Request, env: Env) {
  if (request.headers.get('X-Telegram-Bot-Api-Secret-Token') !== env.TELEGRAM_WEBHOOK_SECRET) throw new ApiError(401, 'invalid_webhook_secret')
  const update = await request.json<TelegramUpdate>()
  const message = update.message
  const sender = message?.from
  if (!message || !sender || !isAllowedTelegramId(String(sender.id), env)) return new Response('ok')

  const chatId = message.chat?.id ?? sender.id
  const command = message.text?.trim().split(/\s+/, 1)[0]?.split('@', 1)[0]
  if (command === '/start') {
    const session = await createAppSession(String(sender.id), env)
    await sendTelegramMessage(chatId, 'Добро пожаловать в MY MUSIC! Нажми кнопку ниже, чтобы открыть свою медиатеку. Чтобы добавить песню, отправь сюда MP3, FLAC или M4A.', env, {
      inline_keyboard: [[{ text: '🎵 Открыть MY MUSIC', web_app: { url: `${env.PUBLIC_APP_URL}/my-music-telegram-mini-app-300/?session=${encodeURIComponent(session)}` } }]],
    })
    return new Response('ok')
  }
  if (command === '/help') {
    await sendTelegramMessage(chatId, 'Отправь аудиофайл MP3, FLAC или M4A размером до 20 МБ. Открой медиатеку кнопкой MY MUSIC рядом со строкой сообщения.', env)
    return new Response('ok')
  }

  const media = message.audio ?? message.document
  if (!media) {
    if (message.text) await sendTelegramMessage(chatId, 'Чтобы добавить песню, отправь её сюда как аудио или файл. Поддерживаются MP3, FLAC и M4A до 20 МБ.', env)
    return new Response('ok')
  }

  const updateId = String(update.update_id)
  const known = await env.DB.prepare('SELECT update_id FROM upload_jobs WHERE update_id = ?').bind(updateId).first()
  if (known) return new Response('ok')
  await env.DB.prepare('INSERT INTO upload_jobs (update_id, user_id, status) VALUES (?, ?, ?)').bind(updateId, String(sender.id), 'processing').run()
  try {
    const trackId = await importTelegramAudio(media, String(sender.id), env)
    await env.DB.prepare('UPDATE upload_jobs SET status = ?, track_id = ? WHERE update_id = ?').bind('complete', trackId, updateId).run()
    await sendTelegramMessage(chatId, 'Готово: трек добавлен в MY MUSIC. Открой приложение кнопкой рядом со строкой сообщения.', env)
  } catch (error) {
    const reason = error instanceof ApiError ? error.message : 'upload_failed'
    await env.DB.prepare('UPDATE upload_jobs SET status = ?, error_message = ? WHERE update_id = ?').bind('failed', reason, updateId).run()
    await sendTelegramMessage(chatId, `Не удалось добавить файл: ${reason}`, env)
  }
  return new Response('ok')
}

async function importTelegramAudio(media: TelegramMedia, userId: string, env: Env) {
  const extension = (media.file_name?.split('.').pop() ?? '').toLowerCase()
  const kind = allowedTypes[extension]
  if (!kind) throw new ApiError(415, 'supported_formats_mp3_flac_m4a')
  if (!media.file_size || media.file_size > MAX_UPLOAD_BYTES) throw new ApiError(413, 'file_too_large')
  const used = await env.DB.prepare('SELECT COALESCE(SUM(size_bytes), 0) AS usedBytes FROM tracks WHERE user_id = ?').bind(userId).first<{ usedBytes: number }>()
  if ((used?.usedBytes ?? 0) + media.file_size > MAX_STORAGE_BYTES) throw new ApiError(413, 'storage_limit_8gb')

  const file = await telegramFile(media.file_id, env)
  const response = await fetch(`https://api.telegram.org/file/bot${env.BOT_TOKEN}/${file.file_path}`)
  if (!response.ok || !response.body) throw new ApiError(502, 'telegram_file_download_failed')
  const trackId = crypto.randomUUID()
  const audioKey = `audio/${userId}/${trackId}.${extension}`
  await env.MUSIC.put(audioKey, response.body, { httpMetadata: { contentType: kind.mime } })
  const coverKey = media.thumbnail ? await importThumbnail(media.thumbnail.file_id, userId, trackId, env) : null
  const metadata = normalizeMetadata(media.file_name, media.title, media.performer)
  await env.DB.prepare(`
    INSERT INTO tracks (id, user_id, title, artist, album, duration_seconds, format, mime_type, size_bytes, audio_key, cover_key, telegram_file_id)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
  `).bind(trackId, userId, metadata.title, metadata.artist, 'Загружено из Telegram', media.duration ?? 0, kind.format, kind.mime, media.file_size, audioKey, coverKey, media.file_id).run()
  return trackId
}

async function importThumbnail(fileId: string, userId: string, trackId: string, env: Env) {
  const file = await telegramFile(fileId, env)
  const response = await fetch(`https://api.telegram.org/file/bot${env.BOT_TOKEN}/${file.file_path}`)
  if (!response.ok || !response.body) return null
  const key = `covers/${userId}/${trackId}.jpg`
  await env.MUSIC.put(key, response.body, { httpMetadata: { contentType: 'image/jpeg' } })
  return key
}

async function telegramFile(fileId: string, env: Env) {
  const response = await fetch(`https://api.telegram.org/bot${env.BOT_TOKEN}/getFile?file_id=${encodeURIComponent(fileId)}`)
  const data = await response.json<{ ok: boolean; result?: TelegramFile }>()
  if (!data.ok || !data.result?.file_path) throw new ApiError(502, 'telegram_file_lookup_failed')
  return data.result
}

function normalizeMetadata(filename?: string, title?: string, performer?: string) {
  const base = (title ?? filename?.replace(/\.[^.]+$/, '') ?? 'Без названия').trim()
  if (performer?.trim()) return { title: base || 'Без названия', artist: performer.trim() }
  const separator = base.indexOf(' - ')
  if (separator > 0) return { title: base.slice(separator + 3).trim() || 'Без названия', artist: base.slice(0, separator).trim() || 'Неизвестный исполнитель' }
  return { title: base || 'Без названия', artist: 'Неизвестный исполнитель' }
}

async function sendTelegramMessage(chatId: number, text: string, env: Env, replyMarkup?: { inline_keyboard: Array<Array<{ text: string; web_app: { url: string } }>> }) {
  await fetch(`https://api.telegram.org/bot${env.BOT_TOKEN}/sendMessage`, {
    method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ chat_id: chatId, text, ...(replyMarkup ? { reply_markup: replyMarkup } : {}) }),
  })
}

async function createAppSession(userId: string, env: Env) {
  const expiresAt = Math.floor(Date.now() / 1000) + APP_SESSION_TTL_SECONDS
  const payload = `${userId}.${expiresAt}`
  const signature = toBase64Url(await hmac(env.STREAM_TOKEN_SECRET, `my-music-app-session:${payload}`))
  return `${toBase64Url(textEncoder.encode(payload))}.${signature}`
}

async function verifyAppSession(token: string, env: Env) {
  const [encodedPayload, signature] = token.split('.')
  if (!encodedPayload || !signature) throw new ApiError(401, 'invalid_app_session')
  let payload: string
  try {
    payload = textDecoder.decode(fromBase64Url(encodedPayload))
  } catch {
    throw new ApiError(401, 'invalid_app_session')
  }
  const expected = toBase64Url(await hmac(env.STREAM_TOKEN_SECRET, `my-music-app-session:${payload}`))
  if (!timingSafeEqual(textEncoder.encode(signature), textEncoder.encode(expected))) throw new ApiError(401, 'invalid_app_session')
  const [userId, expiresRaw] = payload.split('.')
  const expiresAt = Number(expiresRaw)
  const now = Math.floor(Date.now() / 1000)
  if (!userId || !Number.isSafeInteger(expiresAt) || expiresAt <= now || expiresAt > now + APP_SESSION_TTL_SECONDS) throw new ApiError(401, 'expired_app_session')
  if (!isAllowedTelegramId(userId, env)) throw new ApiError(403, 'access_denied')
  return userId
}

async function hmac(key: string, value: string) {
  return hmacBytes(textEncoder.encode(key), value)
}

async function hmacBytes(key: BufferSource, value: string) {
  const cryptoKey = await crypto.subtle.importKey('raw', key, { name: 'HMAC', hash: 'SHA-256' }, false, ['sign'])
  return new Uint8Array(await crypto.subtle.sign('HMAC', cryptoKey, textEncoder.encode(value)))
}

function timingSafeEqual(a: Uint8Array, b: Uint8Array) {
  if (a.length !== b.length) return false
  let difference = 0
  for (let index = 0; index < a.length; index += 1) difference |= a[index] ^ b[index]
  return difference === 0
}

function hexToBytes(value: string) {
  if (!/^[a-f\d]{64}$/i.test(value)) return null
  const bytes = new Uint8Array(value.length / 2)
  for (let index = 0; index < value.length; index += 2) bytes[index / 2] = Number.parseInt(value.slice(index, index + 2), 16)
  return bytes
}

function toBase64Url(bytes: Uint8Array) {
  let raw = ''
  for (const byte of bytes) raw += String.fromCharCode(byte)
  return btoa(raw).replaceAll('+', '-').replaceAll('/', '_').replace(/=+$/, '')
}

function fromBase64Url(value: string) {
  const padded = value.replaceAll('-', '+').replaceAll('_', '/') + '='.repeat((4 - value.length % 4) % 4)
  return Uint8Array.from(atob(padded), (character) => character.charCodeAt(0))
}
