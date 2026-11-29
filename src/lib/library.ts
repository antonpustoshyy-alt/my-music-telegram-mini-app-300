import type { LibrarySnapshot, Playlist, Track, TrackFormat } from '../types'

const titles = [
  'После полуночи', 'Пульс города', 'Северный ветер', 'На повторе', 'Касание света',
  'Тихий океан', 'Останься здесь', 'Без лишних слов', 'Неоновый дождь', 'Глубже',
  'Между строк', 'Последний танец', 'Чистый лист', 'Высота', 'Тёплый дым',
  'Твой силуэт', 'В объективе', 'Золотая пыль', 'Новый рассвет', 'Однажды летом',
  'Другая сторона', 'Медленно', 'Сердце на бит', 'Внутри', 'Живое золото',
]

const artists = [
  'Моя Волна', 'NØRTH', 'Луна Парк', 'Южный Полюс', 'Соня М.',
  'KEDR', 'polnalyubvi', 'Второй этаж', 'Маяк', 'Море внутри',
]

const albums = ['Контуры', 'Ночная смена', 'Письма себе', 'Вне времени', 'Космос на двоих', 'Точки света']
const sampleAudio = 'https://download.samplelib.com/mp3/sample-15s.mp3'
const day = 86_400_000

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
  const formats: TrackFormat[] = ['MP3', 'MP3', 'FLAC', 'M4A']
  const tracks: Track[] = Array.from({ length: 300 }, (_, index) => {
    const ordinal = index + 1
    const format = formats[index % formats.length]
    const title = index < titles.length ? titles[index] : `${titles[index % titles.length]} ${Math.ceil(ordinal / titles.length)}`
    const sizeMultiplier = format === 'FLAC' ? 4.2 : format === 'M4A' ? 0.7 : 1
    return {
      id: `demo-${ordinal}`,
      title,
      artist: artists[index % artists.length],
      album: albums[Math.floor(index / 5) % albums.length],
      duration: 138 + ((index * 17) % 204),
      format,
      sizeBytes: Math.round((7_400_000 + ((index * 341_173) % 8_100_000)) * sizeMultiplier),
      addedAt: new Date(Date.now() - index * day * 1.7).toISOString(),
      coverHue: (208 + index * 29) % 360,
      coverStyle: index % 6,
      audioUrl: sampleAudio,
      isFavorite: index % 7 === 0 || index === 3 || index === 19,
    }
  })

  const playlists: Playlist[] = [
    { id: 'night', name: 'Ночь в городе', trackIds: tracks.slice(0, 32).map(({ id }) => id), hue: 272 },
    { id: 'focus', name: 'Концентрация', trackIds: tracks.slice(38, 67).map(({ id }) => id), hue: 164 },
    { id: 'favorite', name: 'На повторе', trackIds: tracks.filter(({ isFavorite }) => isFavorite).map(({ id }) => id), hue: 34 },
  ]

  return {
    tracks,
    playlists,
    usedBytes: tracks.reduce((sum, track) => sum + track.sizeBytes, 0),
    quotaBytes: 8 * 1_024 ** 3,
    source: 'demo',
  }
}
