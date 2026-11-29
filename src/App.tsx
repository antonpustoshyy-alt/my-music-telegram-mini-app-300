import { useEffect, useRef, useState, type CSSProperties } from 'react'
import {
  Check, ChevronDown, Clock3, Disc3, Heart, Library, ListMusic, MoreHorizontal,
  Pause, Play, Plus, Repeat2, Search, Shuffle, SkipBack, SkipForward, Smartphone, Sparkles,
  Trash2, Volume2, X,
} from 'lucide-react'
import { addTrackToPlaylist, createPlaylist, getStreamUrl, loadLibrary, removeTrack, updateFavorite } from './lib/api'
import { createDemoLibrary, createEmptyLibrary, formatBytes, formatDuration } from './lib/library'
import { addHomeScreenShortcut, checkHomeScreenShortcut, isTelegramContext, supportsHomeScreenShortcut, subscribeHomeScreenShortcutAdded, type HomeScreenStatus } from './lib/telegram'
import { nextTrackId, previousTrackId, shuffledQueue } from './lib/player'
import type { Playlist, RepeatMode, Track } from './types'

type Tab = 'library' | 'favorites' | 'playlists'

const telegramContext = isTelegramContext()
const initialLibrary = telegramContext ? createEmptyLibrary() : createDemoLibrary()

function AlbumCover({ track, size = 'normal' }: { track: Track; size?: 'small' | 'normal' | 'large' }) {
  const style = {
    '--cover-hue': track.coverHue,
    '--cover-hue-2': (track.coverHue + 54) % 360,
    '--cover-variant': track.coverStyle,
  } as CSSProperties

  return (
    <div className={`album-cover album-cover--${size}`} style={style} aria-label={`Обложка: ${track.album}`}>
      <span className="cover-noise" />
      <span className="cover-orbit" />
      <span className="cover-letter">{track.artist.slice(0, 1)}</span>
      <span className="cover-album">{track.album}</span>
    </div>
  )
}

function TrackRow({
  track, currentId, playing, onPlay, onFavorite, onDelete, onAddToPlaylist, playlistName,
}: {
  track: Track
  currentId: string | null
  playing: boolean
  onPlay: (track: Track) => void
  onFavorite: (trackId: string) => void
  onDelete: (trackId: string) => void
  onAddToPlaylist: (trackId: string) => void
  playlistName: string
}) {
  const isCurrent = currentId === track.id
  return (
    <article className={`track-row ${isCurrent ? 'is-current' : ''}`}>
      <button className="track-art" onClick={() => onPlay(track)} aria-label={`Воспроизвести «${track.title}»`}>
        <AlbumCover track={track} size="small" />
        {isCurrent && <span className="track-art__state">{playing ? <Pause size={14} fill="currentColor" /> : <Play size={14} fill="currentColor" />}</span>}
      </button>
      <button className="track-copy" onClick={() => onPlay(track)}>
        <strong>{track.title}</strong>
        <span>{track.artist} · {track.album}</span>
      </button>
      <span className="track-format">{track.format}</span>
      <span className="track-duration">{formatDuration(track.duration)}</span>
      <div className="track-actions">
        <button className={`icon-button ${track.isFavorite ? 'is-active' : ''}`} onClick={() => onFavorite(track.id)} aria-label="В избранное">
          <Heart size={18} fill={track.isFavorite ? 'currentColor' : 'none'} />
        </button>
        <details className="track-menu">
          <summary aria-label="Действия с треком"><MoreHorizontal size={19} /></summary>
          <div className="track-menu__popup">
            <button onClick={() => onAddToPlaylist(track.id)}><Plus size={16} />В «{playlistName}»</button>
            <button onClick={() => onDelete(track.id)}><Trash2 size={16} />Удалить трек</button>
          </div>
        </details>
      </div>
    </article>
  )
}

function App() {
  const audioRef = useRef<HTMLAudioElement>(null)
  const [library, setLibrary] = useState(initialLibrary)
  const [currentId, setCurrentId] = useState<string | null>(initialLibrary.tracks[0]?.id ?? null)
  const [queue, setQueue] = useState(() => initialLibrary.tracks.map(({ id }) => id))
  const [isPlaying, setIsPlaying] = useState(false)
  const [currentTime, setCurrentTime] = useState(0)
  const [mediaDuration, setMediaDuration] = useState(0)
  const [repeat, setRepeat] = useState<RepeatMode>('off')
  const [shuffle, setShuffle] = useState(false)
  const [activeTab, setActiveTab] = useState<Tab>('library')
  const [query, setQuery] = useState('')
  const [expanded, setExpanded] = useState(false)
  const [queueOpen, setQueueOpen] = useState(false)
  const [activePlaylistId, setActivePlaylistId] = useState<string>('night')
  const [notice, setNotice] = useState('')
  const [libraryError, setLibraryError] = useState('')
  const [activeAudioUrl, setActiveAudioUrl] = useState<string | undefined>(initialLibrary.tracks[0]?.audioUrl)
  const [homeScreenStatus, setHomeScreenStatus] = useState<HomeScreenStatus | null>(null)

  const tracks = library.tracks
  const currentTrack = tracks.find(({ id }) => id === currentId) ?? null
  const activePlaylist = library.playlists.find(({ id }) => id === activePlaylistId) ?? library.playlists[0]
  const sourceTracks = activeTab === 'favorites'
    ? tracks.filter(({ isFavorite }) => isFavorite)
    : activeTab === 'playlists' && activePlaylist
      ? activePlaylist.trackIds.map((id) => tracks.find((track) => track.id === id)).filter((track): track is Track => Boolean(track))
      : tracks
  const visibleTracks = sourceTracks.filter((track) => {
    const needle = query.trim().toLocaleLowerCase('ru')
    return !needle || `${track.title} ${track.artist} ${track.album}`.toLocaleLowerCase('ru').includes(needle)
  })
  const shownDuration = mediaDuration || currentTrack?.duration || 0
  const usage = Math.min(100, (library.usedBytes / library.quotaBytes) * 100)

  useEffect(() => {
    void loadLibrary().then((nextLibrary) => {
      setLibrary(nextLibrary)
      setQueue(nextLibrary.tracks.map(({ id }) => id))
      setCurrentId(nextLibrary.tracks[0]?.id ?? null)
    }).catch((error: unknown) => {
      const reason = error instanceof Error ? error.message : ''
      setLibraryError(reason === 'telegram_init_data_missing'
        ? 'Telegram не передал данные входа. Вернись в чат бота и открой MY MUSIC кнопкой из сообщения /start.'
        : 'Не удалось загрузить медиатеку. Проверь соединение и открой MY MUSIC ещё раз из бота.')
    })
  }, [])

  useEffect(() => {
    if (!supportsHomeScreenShortcut()) return
    const unsubscribe = subscribeHomeScreenShortcutAdded(() => {
      setHomeScreenStatus('added')
      setNotice('Ярлык добавлен на экран')
    })
    checkHomeScreenShortcut(setHomeScreenStatus)
    return unsubscribe
  }, [])

  useEffect(() => {
    if (!currentId || tracks.some((track) => track.id === currentId)) return
    setCurrentId(tracks[0]?.id ?? null)
    setIsPlaying(false)
  }, [currentId, tracks])

  useEffect(() => {
    let cancelled = false
    setCurrentTime(0)
    setMediaDuration(0)
    if (!currentTrack) {
      setActiveAudioUrl(undefined)
      return () => { cancelled = true }
    }
    void getStreamUrl(currentTrack.id, currentTrack.audioUrl).then((url) => {
      if (!cancelled) setActiveAudioUrl(url)
    }).catch(() => {
      if (!cancelled) {
        setActiveAudioUrl(undefined)
        setNotice('Не удалось подготовить защищённый поток')
      }
    })
    return () => { cancelled = true }
  }, [currentTrack])

  useEffect(() => {
    const audio = audioRef.current
    if (!audio || !currentTrack) return
    if (isPlaying) {
      void audio.play().catch(() => setIsPlaying(false))
    } else {
      audio.pause()
    }
  }, [activeAudioUrl, currentId, currentTrack, isPlaying])

  useEffect(() => {
    if (!notice) return
    const timeout = window.setTimeout(() => setNotice(''), 2_600)
    return () => window.clearTimeout(timeout)
  }, [notice])

  const playTrack = (track: Track) => {
    setCurrentId(track.id)
    setCurrentTime(0)
    setIsPlaying(true)
  }

  const move = (direction: 'next' | 'previous') => {
    const next = direction === 'next'
      ? nextTrackId(queue, currentId, repeat, shuffle)
      : previousTrackId(queue, currentId)
    if (next) {
      setCurrentId(next)
      setCurrentTime(0)
      setIsPlaying(true)
    } else if (direction === 'next') {
      setIsPlaying(false)
      setCurrentTime(0)
    }
  }

  const changeRepeat = () => setRepeat((mode) => mode === 'off' ? 'all' : mode === 'all' ? 'one' : 'off')

  const changeShuffle = () => {
    const nextState = !shuffle
    setShuffle(nextState)
    setQueue(nextState ? shuffledQueue(tracks.map(({ id }) => id), currentId) : tracks.map(({ id }) => id))
    setNotice(nextState ? 'Перемешивание включено' : 'Исходный порядок восстановлен')
  }

  const toggleFavorite = (trackId: string) => {
    const previousFavorite = tracks.find((track) => track.id === trackId)?.isFavorite
    setLibrary((previous) => ({
      ...previous,
      tracks: previous.tracks.map((track) => track.id === trackId ? { ...track, isFavorite: !track.isFavorite } : track),
    }))
    if (library.source === 'api' && previousFavorite !== undefined) {
      void updateFavorite(trackId, !previousFavorite).catch(() => setNotice('Не удалось сохранить избранное'))
    }
  }

  const deleteTrack = (trackId: string) => {
    const target = tracks.find(({ id }) => id === trackId)
    if (!target) return
    setLibrary((previous) => ({
      ...previous,
      tracks: previous.tracks.filter((track) => track.id !== trackId),
      playlists: previous.playlists.map((playlist) => ({ ...playlist, trackIds: playlist.trackIds.filter((id) => id !== trackId) })),
      usedBytes: Math.max(0, previous.usedBytes - target.sizeBytes),
    }))
    setQueue((previous) => previous.filter((id) => id !== trackId))
    if (library.source === 'demo') setNotice('Трек удалён из демо-библиотеки')
    if (library.source === 'api') {
      void removeTrack(trackId).then(() => setNotice('Трек удалён')).catch(() => setNotice('Не удалось удалить трек на сервере'))
    }
  }

  const addToActivePlaylist = (trackId: string) => {
    if (!activePlaylist || activePlaylist.trackIds.includes(trackId)) {
      setNotice(activePlaylist ? 'Трек уже есть в плейлисте' : 'Сначала создай плейлист')
      return
    }
    setLibrary((previous) => ({
      ...previous,
      playlists: previous.playlists.map((playlist) => playlist.id === activePlaylist.id
        ? { ...playlist, trackIds: [...playlist.trackIds, trackId] }
        : playlist),
    }))
    setNotice(`Добавлено в «${activePlaylist.name}»`)
    if (library.source === 'api') {
      void addTrackToPlaylist(activePlaylist.id, trackId).catch(() => setNotice('Не удалось обновить плейлист на сервере'))
    }
  }

  const addPlaylist = () => {
    const newPlaylist: Playlist = {
      id: `local-${Date.now()}`,
      name: `Новый плейлист ${library.playlists.length + 1}`,
      trackIds: currentId ? [currentId] : [],
      hue: (library.playlists.length * 73 + 210) % 360,
    }
    setLibrary((previous) => ({ ...previous, playlists: [...previous.playlists, newPlaylist] }))
    setActivePlaylistId(newPlaylist.id)
    setActiveTab('playlists')
    if (library.source === 'demo') setNotice('Плейлист создан в демо-режиме')
    if (library.source === 'api') {
      void createPlaylist(newPlaylist.name, newPlaylist.trackIds).then((saved) => {
        setLibrary((previous) => ({ ...previous, playlists: previous.playlists.map((playlist) => playlist.id === newPlaylist.id ? saved : playlist) }))
        setActivePlaylistId(saved.id)
        setNotice('Плейлист сохранён')
      }).catch(() => setNotice('Не удалось сохранить плейлист'))
    }
  }

  const seek = (time: number) => {
    const audio = audioRef.current
    if (audio) audio.currentTime = time
    setCurrentTime(time)
  }

  return (
    <main className="app-shell">
      <div className="ambient-scene" aria-hidden="true">
        <span className="ambient-model ambient-model--orb" />
        <span className="ambient-model ambient-model--torus" />
        <span className="ambient-model ambient-model--crystal" />
      </div>
      <audio
        ref={audioRef}
        src={activeAudioUrl}
        onLoadedMetadata={(event) => setMediaDuration(Number.isFinite(event.currentTarget.duration) ? event.currentTarget.duration : 0)}
        onTimeUpdate={(event) => setCurrentTime(event.currentTarget.currentTime)}
        onEnded={() => move('next')}
      />
      <section className="hero">
        <div className="hero__copy">
          <p>Медиатека</p>
          <strong><b>{tracks.length}</b> песен <span>·</span> {formatBytes(library.usedBytes)} занято</strong>
        </div>
        <div className="hero__vinyl"><Disc3 size={48} strokeWidth={1.25} /><i /></div>
      </section>

      {(homeScreenStatus === 'missed' || homeScreenStatus === 'unknown') && (
        <div className="home-screen-card">
          <span className="home-screen-card__icon"><Smartphone size={19} /></span>
          <div className="home-screen-card__copy">
            <strong>На главный экран</strong>
            <small>Быстрый запуск медиатеки</small>
          </div>
          <button onClick={addHomeScreenShortcut}>Добавить</button>
        </div>
      )}

      <nav className="tabs" aria-label="Разделы медиатеки">
        <button className={activeTab === 'library' ? 'is-active' : ''} onClick={() => setActiveTab('library')}><Library size={18} />Медиатека</button>
        <button className={activeTab === 'favorites' ? 'is-active' : ''} onClick={() => setActiveTab('favorites')}><Heart size={18} />Избранное</button>
        <button className={activeTab === 'playlists' ? 'is-active' : ''} onClick={() => setActiveTab('playlists')}><ListMusic size={18} />Плейлисты</button>
      </nav>

      <section className="content-card">
        {activeTab === 'playlists' && (
          <div className="playlist-strip">
            {library.playlists.map((playlist) => (
              <button
                className={`playlist-card ${activePlaylist?.id === playlist.id ? 'is-selected' : ''}`}
                style={{ '--playlist-hue': playlist.hue } as CSSProperties}
                onClick={() => setActivePlaylistId(playlist.id)}
                key={playlist.id}
              >
                <span className="playlist-card__art"><ListMusic size={24} /></span>
                <strong>{playlist.name}</strong>
                <small>{playlist.trackIds.length} треков</small>
              </button>
            ))}
            <button className="playlist-add" onClick={addPlaylist}><Plus size={21} />Новый</button>
          </div>
        )}

        <div className="library-heading">
          <div>
            <h2>{activeTab === 'library' ? 'Все треки' : activeTab === 'favorites' ? 'Любимые треки' : activePlaylist?.name ?? 'Плейлист'}</h2>
            <p>{visibleTracks.length} {visibleTracks.length === 1 ? 'трек' : 'треков'} {library.source === 'demo' && <span className="demo-badge"><Sparkles size={12} />демо</span>}</p>
          </div>
          <div className="library-actions">
            <button className="shuffle-all" onClick={changeShuffle}><Shuffle size={17} />Перемешать</button>
            <button className="round-button" aria-label="Создать плейлист" onClick={addPlaylist}><Plus size={20} /></button>
          </div>
        </div>

        <label className="search-box">
          <Search size={19} />
          <input value={query} onChange={(event) => setQuery(event.target.value)} placeholder="Поиск по трекам и исполнителям" />
          {query && <button onClick={() => setQuery('')} aria-label="Очистить поиск"><X size={16} /></button>}
        </label>

        <div className="track-list">
          {visibleTracks.length > 0 ? visibleTracks.map((track) => (
            <TrackRow
              key={track.id}
              track={track}
              currentId={currentId}
              playing={isPlaying}
              onPlay={playTrack}
              onFavorite={toggleFavorite}
              onDelete={deleteTrack}
              onAddToPlaylist={addToActivePlaylist}
              playlistName={activePlaylist?.name ?? 'плейлист'}
            />
          )) : <div className="empty-state"><Search size={28} /><p>{libraryError ? 'Личная медиатека не подключена' : tracks.length === 0 ? 'Пока нет треков' : 'Ничего не нашлось'}</p><span>{libraryError || (tracks.length === 0 ? 'Отправь MP3, FLAC или M4A боту — трек появится здесь.' : 'Попробуй другое название или исполнителя.')}</span></div>}
        </div>
      </section>

      <section className="storage-card">
        <div className="storage-card__top"><span><Volume2 size={18} />Хранилище</span><strong>{formatBytes(library.usedBytes)} <i>/ {formatBytes(library.quotaBytes)}</i></strong></div>
        <div className="usage-bar"><span style={{ width: `${usage}%` }} /></div>
        <p>Приватное хранилище · лимит 8 ГБ</p>
      </section>

      {currentTrack && (
        <section className="mini-player" onClick={() => setExpanded(true)}>
          <div className="mini-player__track"><AlbumCover track={currentTrack} size="small" /><div><strong>{currentTrack.title}</strong><span>{currentTrack.artist}</span></div></div>
          <div className="mini-player__actions" onClick={(event) => event.stopPropagation()}>
            <button className="icon-button" onClick={() => toggleFavorite(currentTrack.id)} aria-label="В избранное"><Heart size={19} fill={currentTrack.isFavorite ? 'currentColor' : 'none'} /></button>
            <button className="play-button play-button--small" onClick={() => setIsPlaying((value) => !value)} aria-label={isPlaying ? 'Пауза' : 'Играть'}>{isPlaying ? <Pause fill="currentColor" size={18} /> : <Play fill="currentColor" size={18} />}</button>
          </div>
          <span className="mini-player__progress" style={{ width: `${shownDuration ? (currentTime / shownDuration) * 100 : 0}%` }} />
        </section>
      )}

      {expanded && currentTrack && (
        <section className="player-sheet" role="dialog" aria-modal="true" aria-label="Полноэкранный плеер">
          <div className="player-sheet__top"><button className="icon-button" onClick={() => setExpanded(false)} aria-label="Свернуть плеер"><ChevronDown size={25} /></button><span>СЕЙЧАС ИГРАЕТ</span><button className="icon-button" onClick={() => setQueueOpen(!queueOpen)} aria-label="Открыть очередь"><ListMusic size={22} /></button></div>
          <div className="player-art"><AlbumCover track={currentTrack} size="large" /></div>
          <div className="player-title"><div><h2>{currentTrack.title}</h2><p>{currentTrack.artist} · {currentTrack.album}</p></div><button className={`icon-button ${currentTrack.isFavorite ? 'is-active' : ''}`} onClick={() => toggleFavorite(currentTrack.id)} aria-label="В избранное"><Heart size={23} fill={currentTrack.isFavorite ? 'currentColor' : 'none'} /></button></div>
          <div className="scrubber"><input aria-label="Позиция трека" type="range" min="0" max={shownDuration || 1} value={Math.min(currentTime, shownDuration || 1)} onChange={(event) => seek(Number(event.target.value))} /><div><span>{formatDuration(currentTime)}</span><span>{formatDuration(shownDuration)}</span></div></div>
          <div className="player-controls"><button className={shuffle ? 'is-active' : ''} onClick={changeShuffle} aria-label="Перемешивание"><Shuffle size={21} /></button><button onClick={() => move('previous')} aria-label="Предыдущий"><SkipBack size={28} fill="currentColor" /></button><button className="play-button" onClick={() => setIsPlaying((value) => !value)} aria-label={isPlaying ? 'Пауза' : 'Играть'}>{isPlaying ? <Pause size={31} fill="currentColor" /> : <Play size={31} fill="currentColor" />}</button><button onClick={() => move('next')} aria-label="Следующий"><SkipForward size={28} fill="currentColor" /></button><button className={repeat !== 'off' ? 'is-active' : ''} onClick={changeRepeat} aria-label="Повтор"><Repeat2 size={21} />{repeat === 'one' && <sup>1</sup>}</button></div>
          <div className="player-details"><span><Clock3 size={15} />{currentTrack.format} · {formatBytes(currentTrack.sizeBytes)}</span><span>В очереди {queue.length}</span></div>
          {queueOpen && (
            <div className="queue-drawer">
              <div><strong>Очередь</strong><button className="icon-button" onClick={() => setQueueOpen(false)}><X size={18} /></button></div>
              {queue.map((id, index) => {
                const track = tracks.find((item) => item.id === id)
                if (!track) return null
                return (
                  <button key={id} className={id === currentId ? 'is-current' : ''} onClick={() => playTrack(track)}>
                    <span>{String(index + 1).padStart(2, '0')}</span><b>{track.title}</b><small>{track.artist}</small>{id === currentId && <Check size={16} />}
                  </button>
                )
              })}
            </div>
          )}
        </section>
      )}
      {notice && <aside className="notice" role="status">{notice}</aside>}
    </main>
  )
}

export default App
