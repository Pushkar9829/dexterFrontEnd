const G = ['Workspace', 'Governance']
export const securityAdminCrumbs: Record<string, string[]> = {
  '/governance/security-admin': [...G, 'Security Administration'],
  '/governance/users-access': [...G, 'Users & Access'],
  '/governance/live-sessions': [...G, 'Live Sessions'],
  '/governance/devices': [...G, 'Devices'],
  '/governance/login-history': [...G, 'Login History'],
  '/governance/alerts': [...G, 'Security Alerts'],
  '/governance/roles': [...G, 'Roles & Permissions'],
  '/governance/security-audit': [...G, 'Security Audit'],
}

export const securityAdminTiles: { title: string; sub: string; to: string }[] = [
  { title: 'SECURITY ADMINISTRATION', sub: 'Central password, lockout, OTP / MFA, session, device, watermark and retention policy.', to: '/governance/security-admin' },
  { title: 'USERS & ACCESS', sub: 'Unlock, block, disable, default password, reset MFA and force logout.', to: '/governance/users-access' },
  { title: 'LIVE SESSIONS', sub: 'Single active session per user — terminate a session or all sessions of a user.', to: '/governance/live-sessions' },
  { title: 'DEVICES', sub: 'Registered devices, attestation, rooted flags and device-change approvals.', to: '/governance/devices' },
  { title: 'LOGIN HISTORY', sub: 'Every login with IP, location, device, session and status.', to: '/governance/login-history' },
  { title: 'SECURITY ALERTS', sub: 'Suspicious logins, unusual IP / location, device changes — acknowledge, resolve, block.', to: '/governance/alerts' },
  { title: 'ROLES & PERMISSIONS', sub: 'Role × action matrix, data-access scope and Master Data visibility.', to: '/governance/roles' },
  { title: 'SECURITY AUDIT', sub: 'Append-only trail of logins, admin, policy and permission changes.', to: '/governance/security-audit' },
]
