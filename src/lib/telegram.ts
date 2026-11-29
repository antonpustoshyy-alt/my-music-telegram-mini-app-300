import WebApp from '@twa-dev/sdk'

export function initTelegram() {
  try {
    WebApp.ready()
    WebApp.expand()
    WebApp.setHeaderColor('#050505')
    WebApp.setBackgroundColor('#050505')
    return WebApp.initData
  } catch {
    return ''
  }
}
