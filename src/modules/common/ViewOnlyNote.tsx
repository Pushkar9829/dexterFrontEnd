// The current app's ViewOnlyNote (lib/guard): a banner for roles that can only look at a module.
import { isReportView } from '@/lib/reportView'
import { useRole } from '@/lib/rbac'
import { useCanIn, type AppModule } from '@/lib/guard'
import { Alert } from '@/ds/ui'

export function ViewOnlyNote({ module, className = 'mb-3' }: { module: AppModule; className?: string }) {
  const allow = useCanIn(module)
  const role = useRole()
  if (isReportView()) return null
  if (allow('Create') || allow('Edit') || allow('Approve')) return null
  return (
    <Alert tone="warning" className={`shrink-0 ${className}`}>
      View only: your role ({role}) cannot create, edit or approve in {module}.
    </Alert>
  )
}
