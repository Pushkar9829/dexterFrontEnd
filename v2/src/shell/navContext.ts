import { createContext, useContext } from 'react'
import type { NavGroup } from './nav'

/** The sidebar groups with only the links this role can open (set by AppShell). */
export const NavGroupsContext = createContext<NavGroup[]>([])

export const useNavGroups = () => useContext(NavGroupsContext)
