import { invoke, isTauri } from '@tauri-apps/api/core'
import InstagramInbox from './components/InstagramInbox'
import DeadSignal from './skins/dead-signal/DeadSignal'
import { isDeadSignalChild } from './services/deadSignalWindows'
import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import './index.css'
import SkinHost from './SkinHost.tsx'
import Classic from './App.tsx'
import { isNativeClassicChat, isNativeClassicLogin } from './services/nativeWindows'
import ToastPopup from './components/ToastPopup'
import { isToastWindow } from './services/toastWindow'
import PhotoBoothHost from './components/PhotoBooth'
import StudioApp from './studio/StudioApp'
import MediaPlayerApp from './media/MediaPlayerApp'
import { isMediaWindow } from './media/mediaWindow'
import { isStudioWindow } from './services/studioWindow'
import SkinMapperApp from './skinmapper/SkinMapperApp'
import { isSkinMapperWindow } from './services/skinMapperWindow'
import PixelDollApp from './pixeldoll/PixelDollApp'
import ProfileApp from './profiles/ProfileApp'
import { isProfileWindow } from './services/profiles'
import { isPixelDollWindow } from './services/pixelDollWindow'
import BrbApp from './brb/BrbApp'
import { isBrbWindow } from './brb/brbCloud'
import { isWebApp } from './services/webApp'
import { isSocialWindow } from './social/socialWindow'

if (isTauri() && !isToastWindow()) void invoke('apply_elsewhere_window_icon').catch(console.error)

if (import.meta.env.DEV && new URLSearchParams(window.location.search).has('brb.exe')) {
  // Dev only: a blank brb.exe page for typing the app from scratch (src/brb/BrbExe.tsx).
  void import('./brb/BrbExe').then(({ default: BrbExe }) => createRoot(document.getElementById('root')!).render(<BrbExe />))
} else if (import.meta.env.DEV && new URLSearchParams(window.location.search).has('social-harness')) {
  void import('./social/SocialHarness').then(({ default: Harness }) => createRoot(document.getElementById('root')!).render(<Harness />))
} else if (import.meta.env.DEV && new URLSearchParams(window.location.search).has('looks-harness')) {
  void import('./profiles/LooksHarness').then(({ default: Harness }) => createRoot(document.getElementById('root')!).render(<Harness />))
} else if (import.meta.env.DEV && new URLSearchParams(window.location.search).has('designer-harness')) {
  void import('./profiles/DesignerHarness').then(({ default: Harness }) => createRoot(document.getElementById('root')!).render(<Harness />))
} else if ((isWebApp() || isSocialWindow()) && /[?&](feed|forums|communities|notifications|people)(=|&|$)/.test(location.search)) {
  {
    void import('./social/SocialApp').then(({ default: SocialApp }) =>
      createRoot(document.getElementById('root')!).render(<StrictMode><SocialApp /></StrictMode>))
  }
} else if ((isWebApp() || isSocialWindow()) && new URLSearchParams(window.location.search).has('journal')) {
  void import('./profiles/JournalApp').then(({ default: JournalApp }) =>
    createRoot(document.getElementById('root')!).render(<StrictMode><JournalApp /></StrictMode>))
} else createRoot(document.getElementById('root')!).render(
  <StrictMode>
    {!isToastWindow() && !isStudioWindow() && !isSkinMapperWindow() && !isPixelDollWindow() && !isProfileWindow() && !isMediaWindow() && !isBrbWindow() && <PhotoBoothHost />}
    {isBrbWindow() ? <BrbApp /> : isMediaWindow() ? <MediaPlayerApp /> : isProfileWindow() ? <ProfileApp /> : isPixelDollWindow() ? <PixelDollApp /> : isSkinMapperWindow() ? <SkinMapperApp /> : isStudioWindow() ? <StudioApp /> : isToastWindow() ? <ToastPopup /> : new URLSearchParams(window.location.search).has('instagram-inbox') ? <InstagramInbox /> : isNativeClassicChat() || isNativeClassicLogin() ? <Classic /> : (isDeadSignalChild() ? <DeadSignal /> : <SkinHost />)}
  </StrictMode>,
)
