// User pages (key `account`): the current app's /user hubs, profile, change password, help centre and tour.
// Support tickets: /user/tickets (list + new-ticket dialog) and /user/tickets/:ticketNo on the /support API; without a
// backend the current (hard-coded) screen is shown (see modules/10-admin.md › User pages).
// /user/import-local: one-time import of items the earlier screens kept only in this browser (ImportLocalPage).
import { lazy } from 'react'
import { Route } from 'react-router-dom'

const AccountPage = lazy(() => import('./AccountPage'))
const HelpPage = lazy(() => import('./HelpPage'))
const TourPage = lazy(() => import('./TourPage'))
const TicketsPage = lazy(() => import('./TicketsPage'))
const TicketRecord = lazy(() => import('./TicketRecord'))
const ImportLocalPage = lazy(() => import('./ImportLocalPage'))

const account = <AccountPage />
const help = <HelpPage />

export const routes = (
  <>
    <Route path="/user" element={account} />
    <Route path="/user/my-account" element={account} />
    <Route path="/user/profile" element={account} />
    <Route path="/user/change-password" element={account} />
    <Route path="/user/help-support" element={help} />
    <Route path="/user/help-center" element={help} />
    <Route path="/user/tour" element={<TourPage />} />
    <Route path="/user/tickets" element={<TicketsPage />} />
    <Route path="/user/tickets/:ticketNo" element={<TicketRecord />} />
    <Route path="/user/import-local" element={<ImportLocalPage />} />
  </>
)

// UAT 05.12.2026 (web §8): Help & Support opens from the account menu (bottom-left), not from a sidebar module.
export const nav: { path: string; label: string; icon: string; group: string; keywords?: string }[] = []
