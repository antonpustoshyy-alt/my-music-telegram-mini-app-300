import WebApp from '@twa-dev/sdk'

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
