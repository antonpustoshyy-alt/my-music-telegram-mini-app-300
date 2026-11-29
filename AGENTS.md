# MY MUSIC — рабочие правила

## Границы проекта

- Это локальная разработка Telegram Mini App; ничего не публиковать в GitHub Pages, Cloudflare или Telegram без явного запроса.
- Не добавлять ключи, токены, Telegram ID, `wrangler` secrets и аудиофайлы пользователя в Git. Использовать `.dev.vars.example` как шаблон.
- Бесплатный предел R2 — 8 ГБ на пользователя. Проверять лимит на сервере до записи объекта.
- Доступ проверяется **на Worker**, а не только в интерфейсе: Telegram `initData` валидируется HMAC, затем `user.id` сопоставляется с `ALLOWED_TELEGRAM_ID`.

## Структура

- `src/` — React/Vite Mini App, включая локальную демо-медиатеку.
- `worker/` — Cloudflare Worker: API, webhook бота, D1/R2-интеграция.
- `docs/` — архитектура, схема данных и инструкция последующего развёртывания.
- `public/` — статические клиентские ресурсы.

## Команды

```sh
pnpm install
pnpm dev          # локальный интерфейс
pnpm test         # unit-тесты доменной логики
pnpm build        # production-сборка GitHub Pages
pnpm check:worker # типы Worker без развёртывания
```

## Принципы изменений

- Сохранять совместимость с React 19, Vite 8, TypeScript 7 и `@twa-dev/sdk` 8.
- Для доступа к API использовать `src/lib/api.ts`; демо-режим должен оставаться рабочим без секретов и Cloudflare.
- Поток аудио отдавать через Worker с `Range` и приватной авторизацией. Никогда не делать bucket публичным.
