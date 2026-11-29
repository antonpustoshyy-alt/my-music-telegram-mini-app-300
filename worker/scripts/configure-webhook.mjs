import { randomBytes } from 'node:crypto'
import { execFileSync } from 'node:child_process'
import { fileURLToPath } from 'node:url'
import path from 'node:path'

const workerRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')
const endpoint = 'https://my-music-api.antonpustoshyy.workers.dev/telegram/webhook'
const botToken = process.env.BOT_TOKEN?.trim()

if (!botToken) {
  console.error('BOT_TOKEN не задан. Введите его скрыто в Терминале перед запуском скрипта.')
  process.exit(1)
}

const telegramApi = `https://api.telegram.org/bot${botToken}`
const meResponse = await fetch(`${telegramApi}/getMe`)
const me = await meResponse.json()
if (!meResponse.ok || !me.ok) {
  console.error('Telegram не принял токен. Проверьте токен в BotFather; его значение не выводится.')
  process.exit(1)
}

const webhookSecret = randomBytes(32).toString('hex')

function putSecret(name, value) {
  try {
    const { BOT_TOKEN: _botToken, ...wranglerEnv } = process.env
    execFileSync('npx', ['--yes', 'wrangler@4', 'secret', 'put', name], {
      cwd: workerRoot,
      env: wranglerEnv,
      input: `${value}\n`,
      stdio: ['pipe', 'ignore', 'ignore'],
    })
  } catch {
    console.error(`Не удалось сохранить ${name} в Cloudflare. Значения не выводятся.`)
    process.exit(1)
  }
}

// Sync the token so the webhook setup and the deployed Worker use the same bot.
putSecret('BOT_TOKEN', botToken)
putSecret('TELEGRAM_WEBHOOK_SECRET', webhookSecret)

const webhookResponse = await fetch(`${telegramApi}/setWebhook`, {
  method: 'POST',
  headers: { 'Content-Type': 'application/json' },
  body: JSON.stringify({
    url: endpoint,
    secret_token: webhookSecret,
    allowed_updates: ['message'],
  }),
})
const webhook = await webhookResponse.json()
if (!webhookResponse.ok || !webhook.ok) {
  console.error('Telegram отклонил настройку webhook. Токен не выводится.')
  process.exit(1)
}

console.log(`Webhook настроен для @${me.result.username}. Значения секретов не выводились и не записывались в файлы.`)
