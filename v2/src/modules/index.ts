// Collects every rebuilt module (src/modules/<key>/routes.tsx). Their routes are mounted before the current-app
// screens, so a v2 page at the same path replaces the current one; everything else keeps working unchanged.
import type { ReactElement } from 'react'

export type ModuleNav = { path: string; label: string; icon: string; group: string; keywords?: string }
type ModuleFile = { routes?: ReactElement; nav?: ModuleNav[] }

const files = import.meta.glob<ModuleFile>('./*/routes.tsx', { eager: true })

export const moduleRoutes: ReactElement[] = Object.values(files).flatMap((m) => (m.routes ? [m.routes] : []))
export const moduleNav: ModuleNav[] = Object.values(files).flatMap((m) => m.nav ?? [])
