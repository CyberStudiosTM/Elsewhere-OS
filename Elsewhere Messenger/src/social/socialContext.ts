import { createContext, useContext } from 'react'
import type { Me, MeResult } from './socialApi'

export type ShellState = { account: string | null | undefined; me: Me | null; status: MeResult['status'] | 'loading' | 'error'; refreshMe: () => void }
export const ShellContext = createContext<ShellState>({ account: undefined, me: null, status: 'loading', refreshMe: () => {} })
/** The signed-in person and their social basics, from the nearest SocialShell. */
export const useSocial = () => useContext(ShellContext)
