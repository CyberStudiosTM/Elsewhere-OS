import type { ReactNode } from 'react'
import SocialShell from '../social/SocialShell'
import { butterflySrc } from '../social/socialApi'
import './OnlineShell.css'

/** Forums and Journal pages, shown as an Aero window inside the Elsewhere social shell. */
export default function OnlineShell({ title, subtitle, section, children }: {
  title: string; subtitle?: string; section: 'journal' | 'feed' | 'forums'; children: ReactNode
}) {
  return <SocialShell page={section === 'feed' ? 'home' : section} rail={section !== 'journal'}>
    <section className="ews-win">
      <div className="ews-bar"><img src={butterflySrc} alt="" />{section === 'journal' ? 'Journal' : section === 'feed' ? 'Feed' : 'Forums'}</div>
      <div className="ews-body ew-online ew-online-embed">
        <header className="ew-online-hero">
          <img src={butterflySrc} width="52" height="52" alt="" />
          <div><h1 id="online-title">{title}</h1>{subtitle && <p>{subtitle}</p>}</div>
        </header>
        <div className="ew-online-panel">{children}</div>
      </div>
    </section>
  </SocialShell>
}
