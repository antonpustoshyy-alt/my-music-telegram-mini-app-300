import WebApp from '@twa-dev/sdk'

export type HomeScreenStatus = 'unsupported' | 'unknown' | 'added' | 'missed'

export function isTelegramContext() {
  const params = new URLSearchParams(window.location.hash.replace(/^#/, ''))
  return WebApp.platform !== 'unknown'
    || new URLSearchParams(window.location.search).has('session')
    || params.has('session')
    || params.has('tgWebAppPlatform')
    || new URLSearchParams(window.location.search).has('tgWebAppPlatform')
}

export function supportsHomeScreenShortcut() {
  try {
    return isTelegramContext() && WebApp.isVersionAtLeast('8.0')
  } catch {
    return false
  }
}

export function checkHomeScreenShortcut(callback: (status: HomeScreenStatus) => void) {
  WebApp.checkHomeScreenStatus(callback)
}

export function addHomeScreenShortcut() {
  WebApp.addToHomeScreen()
}

export function subscribeHomeScreenShortcutAdded(added: () => void) {
  WebApp.onEvent('homeScreenAdded', added)
  return () => {
    WebApp.offEvent('homeScreenAdded', added)
  }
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
