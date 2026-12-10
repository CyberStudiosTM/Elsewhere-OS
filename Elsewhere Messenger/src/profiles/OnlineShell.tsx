import type { ReactNode } from 'react'
import './OnlineShell.css'

export const messengerHref = import.meta.env.DEV ? location.pathname + '?web=1' : import.meta.env.BASE_URL
const butterfly = import.meta.env.DEV ? '/web-home/elsewhere-accounts/butterfly.png' : '/elsewhere-accounts/butterfly.png'

export function onlineHref(section: 'journal' | 'feed' | 'forums', value = '') {
  const query = new URLSearchParams({ [section]: value })
  if (import.meta.env.DEV) query.set('web', '1')
  return (import.meta.env.DEV ? '' : import.meta.env.BASE_URL + 'community.html') + '?' + query
}

export default function OnlineShell({ title, subtitle, section, children }: {
  title: string; subtitle?: string; section: 'journal' | 'feed' | 'forums'; children: ReactNode
}) {
  return <div className="ew-online" style={import.meta.env.DEV ? { backgroundImage: 'url("/web-home/assets/elsewhere-desktop.webp")' } : undefined}>
    <main className="ew-online-main" aria-labelledby="online-title">
      <div className="ew-online-window-bar">
        <img src={butterfly} width="24" height="24" alt="" />
        <span>Elsewhere Messenger · {section === 'journal' ? 'Journal' : section === 'feed' ? 'Community Feed' : 'Forums'}</span>
      </div>
      <header className="ew-online-hero">
        <img src={butterfly} width="68" height="68" alt="" />
        <div><h1 id="online-title">{title}</h1>{subtitle && <p>{subtitle}</p>}</div>
      </header>
      <nav className="ew-online-tabs" aria-label="Elsewhere">
        <a href={onlineHref('feed')} aria-current={section === 'feed' ? 'page' : undefined}>Feed</a>
        <a href={onlineHref('forums')} aria-current={section === 'forums' ? 'page' : undefined}>Forums</a>
        <a href={onlineHref('journal')} aria-current={section === 'journal' ? 'page' : undefined}>My Journal</a>
      </nav>
      <div className="ew-online-panel">{children}</div>
      <footer className="ew-online-footer">
        <a href={messengerHref}>Messenger</a>
        <a href="/elsewhere-accounts/terms.html">Terms</a>
        <a href="/elsewhere-accounts/privacy.html">Privacy Policy</a>
      </footer>
    </main>
  </div>
}

