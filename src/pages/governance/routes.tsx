import { Navigate, Route } from 'react-router-dom'
// The old demo Audit / Sessions / Compliance views were replaced by the real Security Audit,
// Live Sessions and DPDP Compliance pages — the legacy URLs redirect there.
export const governanceRoutes = [
  <Route key="governance-audit" path="/governance/audit" element={<Navigate to="/governance/security-audit" replace />} />,
  <Route key="governance-sessions" path="/governance/sessions" element={<Navigate to="/governance/live-sessions" replace />} />,
  <Route key="governance-compliance" path="/governance/compliance" element={<Navigate to="/governance/privacy" replace />} />,
]
