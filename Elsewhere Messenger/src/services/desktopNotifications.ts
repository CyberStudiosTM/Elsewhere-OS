import { invoke, isTauri } from '@tauri-apps/api/core'
import { currentSoundPreferences, playNotificationSound } from './classicSounds'
import { notificationStyle, showElsewhereToast } from './toastWindow'

const ENABLED = 'elsewhere.desktop-notifications'
const PREVIEWS = 'elsewhere.desktop-notification-previews'

function on(key: string) {
  try { return localStorage.getItem(key) !== 'off' }
  catch { return false }
}
export function desktopNotificationsEnabled() { return on(ENABLED) }
export function notificationPreviewsEnabled() { return on(PREVIEWS) }
export function setDesktopNotifications(enabled: boolean) { localStorage.setItem(ENABLED, enabled ? 'on' : 'off') }
export function setNotificationPreviews(enabled: boolean) { localStorage.setItem(PREVIEWS, enabled ? 'on' : 'off') }

function webNoticeLabel(source: string) {
  return source === 'test' ? 'Your notifications are working.' : 'You have a new message.'
}
/** Elsewhere Web: asks the browser for notification permission (call it from a click). */
export async function allowWebNotifications(): Promise<boolean> {
  if (isTauri()) return true
  if (typeof Notification === 'undefined') return false
  if (Notification.permission === 'granted') return true
  if (Notification.permission === 'denied') return false
  return (await Notification.requestPermission()) === 'granted'
}

export async function desktopNotice(source: string, details?: { sender?: string; preview?: string; contactId?: string }) {
  // The incoming-message sound follows Elsewhere's sound settings (silent when set to Off).
  try { playNotificationSound('incoming', currentSoundPreferences()) } catch (error) { console.error(error) }
  if (!desktopNotificationsEnabled()) return
  const visible = notificationPreviewsEnabled() ? details : undefined
  if (!isTauri()) {
    // Elsewhere Web: the browser's own notifications, once the person has allowed them.
    if (typeof Notification === 'undefined' || Notification.permission !== 'granted') return
    const sender = visible?.sender?.slice(0, 128)
    new Notification(sender ? `${sender} · Elsewhere` : 'Elsewhere Messenger', {
      body: visible?.preview?.replace(/\s+/g, ' ').slice(0, 220) || webNoticeLabel(source),
      icon: (import.meta.env.BASE_URL || '/') + 'approved/glass-butterfly.png',
      tag: details?.contactId || source,
    })
    return
  }
  if (notificationStyle() === 'elsewhere') {
    await showElsewhereToast({
      source,
      sender: visible?.sender?.slice(0, 128),
      preview: visible?.preview?.replace(/\s+/g, ' ').slice(0, 220),
      contactId: details?.contactId,
    })
    return
  }
  await invoke('show_desktop_notification', {
    source,
    sender: visible?.sender?.slice(0, 128) || null,
    preview: visible?.preview?.replace(/\s+/g, ' ').slice(0, 220) || null,
  })
}
