// 18.12.2026: Team tasks and Task command centre are one menu box; this switch sits in both page headers.
import { useLocation, useNavigate } from 'react-router-dom'
import { Tabs } from '@/ds/kit'

const VIEWS = [
  { value: 'list', label: 'Task list' },
  { value: 'centre', label: 'Command centre' },
]

export function TasksViewSwitch() {
  const navigate = useNavigate()
  const { pathname } = useLocation()
  const value = pathname.startsWith('/communication-hub/team-tasks/command-center') ? 'centre' : 'list'
  return (
    <Tabs
      chips
      className="mb-0!"
      value={value}
      onChange={(v: string) => navigate(v === 'centre' ? '/communication-hub/team-tasks/command-center' : '/communication-hub/team-tasks')}
      tabs={VIEWS}
    />
  )
}
