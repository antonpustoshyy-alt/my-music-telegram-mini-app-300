# Cloudflare Worker (не развёрнут)

Этот каталог содержит исходники будущего закрытого API и Telegram webhook. Файл `wrangler.jsonc` намеренно содержит placeholder D1 ID: запускать или развёртывать его до создания собственных ресурсов не следует.

Будущий безопасный порядок:

1. Создать private R2 bucket и D1, применить `migrations/0001_initial.sql`.
2. Записать `BOT_TOKEN`, `TELEGRAM_WEBHOOK_SECRET`, `ALLOWED_TELEGRAM_ID`, `STREAM_TOKEN_SECRET` как Worker secrets. Не записывать их в `wrangler.jsonc`.
3. Задать `PUBLIC_APP_URL` как переменную Worker и webhook secret в Telegram.
4. Протестировать `GET /v1/library`, выдачу stream-ticket, `206 Range` и загрузку из бота. Через hosted Telegram Bot API сейчас допускаются файлы до 20 МБ; больший лимит требует самостоятельного Bot API server.

Endpoint аудио не полагается на заголовок Mini App: HTML `<audio>` не умеет прикреплять произвольный заголовок. Вместо этого после валидации `initData` Worker выдаёт короткоживущий подписанный stream ticket (10 минут), строго для одного track ID и разрешённого user ID.
