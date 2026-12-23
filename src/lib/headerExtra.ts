import { createContext, type ReactNode } from 'react'

/** Shown at the right of every page header; set by the shell for SMF / MF logins (the "Showing" switch). */
export const HeaderExtraContext = createContext<ReactNode>(null)
