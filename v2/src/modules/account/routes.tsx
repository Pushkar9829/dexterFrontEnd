// User pages (key `account`): the current app's /user hubs, profile, change password, help centre and tour.
// Support tickets: /user/tickets (list + new-ticket dialog) and /user/tickets/:ticketNo on the /support API; without a
// backend the current (hard-coded) screen is shown (see modules/10-admin.md › User pages).
import { lazy } from 'react'
import { Route } from 'react-router-dom'

const AccountPage = lazy(() => import('./AccountPage'))
const HelpPage = lazy(() => import('./HelpPage'))
const TourPage = lazy(() => import('./TourPage'))
const TicketsPage = lazy(() => import('./TicketsPage'))
const TicketRecord = lazy(() => import('./TicketRecord'))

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
  </>
)

export const nav = [{ path: '/user/help-support', label: 'Help and support', icon: 'message', group: 'Overview', keywords: 'help centre guides sop faq tickets tour support' }]
