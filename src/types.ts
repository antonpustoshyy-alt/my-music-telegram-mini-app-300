export type TrackFormat = 'MP3' | 'FLAC' | 'M4A'

export type Track = {
  id: string
  title: string
  artist: string
  album: string
  duration: number
  format: TrackFormat
  sizeBytes: number
  addedAt: string
  coverHue: number
  coverStyle: number
  audioUrl?: string
  isFavorite: boolean
}

export type Playlist = {
  id: string
  name: string
  trackIds: string[]
  hue: number
}

export type RepeatMode = 'off' | 'all' | 'one'

export type LibrarySnapshot = {
  tracks: Track[]
  playlists: Playlist[]
  usedBytes: number
  quotaBytes: number
  source: 'demo' | 'api'
}
