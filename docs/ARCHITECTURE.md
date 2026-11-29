# Архитектура MY MUSIC

## Назначение

Персональная Mini App для одного Telegram-пользователя: около 300 собственных треков, до 8 ГБ суммарно. Интерфейс статически размещается на GitHub Pages; все защищённые операции проходят через Cloudflare Worker.

```text
Telegram client ── Mini App SDK ──> GitHub Pages (React/Vite)
       │                                  │ initData + Bearer
       │                                  ▼
       └─ Bot API <── webhook ── Cloudflare Worker
                                   ├── D1: tracks, playlists, queue metadata
                                   └── R2 (private): audio/*, covers/*
```

## Границы доверия

1. Клиент получает `Telegram.WebApp.initData`, но это недоверенные данные.
2. Каждый Worker API-запрос несёт `X-Telegram-Init-Data`.
3. Worker проверяет подпись по алгоритму Telegram Web Apps и свежесть `auth_date`, затем сопоставляет `user.id` со списком ID в секрете `ALLOWED_TELEGRAM_ID` (значения разделяются запятыми).
4. Только после проверки Worker читает D1 или R2. Для воспроизведения Worker проксирует Range-запрос в private R2 — presigned/public URL не выдаётся.

## Потоки

### Загрузка

Пользователь отправляет аудиофайл боту → webhook проверяет Telegram secret token и ID отправителя → бот скачивает файл через Bot API (hosted API download limit 20 MB) → Worker извлекает доступные поля (`file_name`, performer/title) → кладёт аудио и при наличии обложку в R2 → создаёт запись в D1. Для надёжного чтения встроенных тегов потребуется отдельный metadata parser; fallback — имя файла и стандартная обложка.

Перед записью Worker вычисляет `SUM(tracks.size_bytes)` и отклоняет загрузку, если новая сумма превысит `8 * 1024^3` байт. Допустимы MP3, FLAC, M4A/AAC; MIME и размер проверяются на сервере.

### Воспроизведение

`GET /v1/tracks/:id/stream` → авторизация → D1 ownership check → R2 `get(key, { range })` → ответ `206`, `Content-Range`, `Accept-Ranges`, `Content-Length`, корректный `Content-Type`. `<audio>` использует этот endpoint, поэтому seek работает без раскрытия объекта.

### Интерфейс

Клиент запрашивает треки, избранное, плейлисты и usage. Когда `VITE_API_BASE_URL` не задан, использует изолированную локальную демо-медиатеку из 300 элементов. Демо не обращается к Telegram или Cloudflare.

## Таблицы D1

| Таблица | Смысл |
| --- | --- |
| `tracks` | метаданные, R2 ключи, длительность, размер и состояние |
| `favorites` | избранное пользователя |
| `playlists` | пользовательские плейлисты |
| `playlist_tracks` | порядок треков в плейлисте |
| `upload_jobs` | идемпотентность Telegram webhook и этапы импорта |

Готовая миграция: `worker/migrations/0001_initial.sql`.

## Конфигурация (не коммитить)

| Секрет/переменная | Где хранится |
| --- | --- |
| `BOT_TOKEN` | Cloudflare Worker secret |
| `TELEGRAM_WEBHOOK_SECRET` | Cloudflare Worker secret |
| `ALLOWED_TELEGRAM_ID` | Cloudflare Worker secret; список разрешённых Telegram ID через запятую |
| `VITE_API_BASE_URL` | GitHub Actions secret/variable на этапе сборки |
| `PUBLIC_APP_URL` | Worker variable |

## Развёртывание после локального согласования

1. Создать private R2 bucket и D1, применить миграцию.
2. Задать секреты через `wrangler secret put` (не `wrangler.toml`).
3. Развернуть Worker и настроить webhook с secret token.
4. Задать `VITE_API_BASE_URL` и `VITE_BASE_PATH` (например, `/repository-name/`), собрать `dist/` и опубликовать только статические файлы в GitHub Pages.
5. В BotFather настроить Mini App URL и протестировать `initData`, Range и лимит 8 ГБ.
