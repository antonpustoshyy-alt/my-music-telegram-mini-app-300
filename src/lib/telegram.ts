import WebApp from '@twa-dev/sdk'

export function isTelegramContext() {
  const params = new URLSearchParams(window.location.hash.replace(/^#/, ''))
  return WebApp.platform !== 'unknown'
    || new URLSearchParams(window.location.search).has('session')
    || params.has('session')
    || params.has('tgWebAppPlatform')
    || new URLSearchParams(window.location.search).has('tgWebAppPlatform')
}

export function initTelegram() {
  const initData = WebApp.initData || new URLSearchParams(window.location.search).get('tgWebAppData') || ''
  try {
    WebApp.ready()
    WebApp.expand()
    WebApp.setHeaderColor('#050505')
    WebApp.setBackgroundColor('#050505')
    return initData
  } catch {
    return initData
  }
}
