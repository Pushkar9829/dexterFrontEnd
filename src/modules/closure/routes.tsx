// Site Closure & FNF Settlement (client spec "Final Draft for Web CRM – 14.11.2026") — Projects group.
// List with the three tabs at /projects/site-closure; one-page Closure History at /projects/site-closure/:closureId.
import { lazy } from 'react'
import { Route } from 'react-router-dom'
import type { ModuleNav } from '@/modules'

const SiteClosure = lazy(() => import('./SiteClosure'))
const ClosureRecord = lazy(() => import('./ClosureRecord'))

export const routes = (
  <>
    <Route path="/projects/site-closure" element={<SiteClosure />} />
    <Route path="/projects/site-closure/:closureId" element={<ClosureRecord />} />
  </>
)

export const nav: ModuleNav[] = [
  {
    path: '/projects/site-closure',
    label: 'Site Closure & FNF',
    icon: 'logOut',
    group: 'Sites & franchises',
    keywords:
      'site closure closed under closure fnf full and final settlement cheque return fr postal dak security deposit refund deductions utr final approval',
  },
]
