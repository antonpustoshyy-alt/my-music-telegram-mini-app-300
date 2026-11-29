# Cloudflare Worker

Этот каталог содержит исходники закрытого API и Telegram webhook. D1 `my-music` создана и мигрирована, приватный R2 bucket `my-music-private` создан. Worker опубликован по адресу `https://my-music-api.antonpustoshyy.workers.dev`, preview URLs отключены.

Будущий безопасный порядок:

1. Инфраструктура D1/R2 создана; миграция `0001_initial.sql` применена.
2. `TELEGRAM_WEBHOOK_SECRET`, `STREAM_TOKEN_SECRET`, `BOT_TOKEN` и `ALLOWED_TELEGRAM_ID` заданы как Worker secrets. Значения не хранить в `wrangler.jsonc` или Git.
3. Для безопасной синхронизации токена и регистрации webhook в Терминале из `worker/` выполнить `read -s BOT_TOKEN`, вставить токен и нажать Enter, затем `BOT_TOKEN="$BOT_TOKEN" node scripts/configure-webhook.mjs` и `unset BOT_TOKEN`. Токен не вставлять в команду и не сохранять в файл.
4. Задать в BotFather кнопку Mini App с адресом GitHub Pages.
5. Протестировать `GET /v1/library`, выдачу stream-ticket, `206 Range` и загрузку из бота. Через hosted Telegram Bot API сейчас допускаются файлы до 20 МБ; больший лимит требует самостоятельного Bot API server.

Endpoint аудио не полагается на заголовок Mini App: HTML `<audio>` не умеет прикреплять произвольный заголовок. Вместо этого после валидации `initData` Worker выдаёт короткоживущий подписанный stream ticket (10 минут), строго для одного track ID и разрешённого user ID.
