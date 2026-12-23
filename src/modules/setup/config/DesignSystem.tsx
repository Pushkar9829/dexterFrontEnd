// Living style guide: every shared part in its approved look. Rules: docs/ui-design-system.md.
import { useState } from 'react'
import { Alert, Badge, Button, CRISP_SCOPE, Card, CardHeader, Field, Input, PageHeader, Select, Textarea } from '@/ds/ui'
import { Tabs } from '@/ds/kit'
import { Table } from '@/ds/Table'

const TYPE = [
  ['text-stat', 'KPI numbers', '24px · 700', 'text-stat font-bold'],
  ['text-page', 'Record and page headings', '20px · 700', 'text-page font-bold'],
  ['text-title', 'Card and popup titles', '16px · 700', 'text-title font-bold'],
  ['text-body', 'Table cells, values, inputs, buttons', '14px · 400', 'text-body'],
  ['text-label', 'Field labels, meta lines, small buttons', '13px · 500', 'text-label font-medium'],
  ['text-caption', 'Table headers, badges, hints', '12px · 400 to 700', 'text-caption'],
] as const

const COLOURS = [
  ['Brand', 'main button', 'bg-brand-600', '#243d8f'],
  ['Brand tint', 'selected row', 'bg-brand-50', '#eef1fa'],
  ['Logo red', 'open menu mark', 'bg-logo-red', '#ee2022'],
  ['Text', 'main text', 'bg-ink', '#101828'],
  ['Muted', 'hints, meta', 'bg-muted', '#475467'],
  ['Line', 'borders', 'bg-line', '#d9e0ec'],
  ['Success', 'approve', 'bg-success-700', '#047857'],
  ['Warning', 'edit', 'bg-warning-700', '#b45309'],
  ['Danger', 'cancel, risky', 'bg-danger-700', '#b3161a'],
] as const

const BUTTONS = [
  [
    'primary',
    'Main action',
    [
      ['plus', 'Add user'],
      ['check', 'Save'],
    ],
  ],
  [
    'brand-outline',
    'Open',
    [
      ['eye', 'Open'],
      ['history', 'History'],
      ['file', 'Save draft'],
    ],
  ],
  [
    'edit-outline',
    'Edit',
    [
      ['edit', 'Edit'],
      ['refresh', 'Reset'],
      ['arrowLeft', 'Return for correction'],
    ],
  ],
  [
    'success-outline',
    'Approve',
    [
      ['check', 'Approve'],
      ['check', 'Verify'],
    ],
  ],
  [
    'danger-outline',
    'Cancel and risky',
    [
      ['x', 'Cancel'],
      ['trash', 'Delete'],
      ['x', 'Reject'],
    ],
  ],
  [
    'secondary',
    'Neutral tools',
    [
      ['refresh', 'Refresh'],
      ['download', 'Export CSV'],
    ],
  ],
] as const

export default function DesignSystem() {
  const [tab, setTab] = useState('one')
  return (
    <div data-crisp-page className={`space-y-3 ${CRISP_SCOPE}`}>
      <PageHeader
        title="Design system"
        info="Every shared part of the app in its approved look. New screens use only these."
        breadcrumbs={[{ label: 'System Configuration', to: '/section/system-configuration' }, { label: 'Design system' }]}
      />
      <Card>
        <CardHeader title="Text sizes · IBM Plex Sans" />
        <div className="divide-y divide-line">
          {TYPE.map(([token, use, spec, cls]) => (
            <div key={token} className="flex flex-wrap items-center gap-x-4 gap-y-1 px-4 py-2.5">
              <span className={`w-64 ${cls}`}>Dexter 1,284 sites</span>
              <span className="w-28 font-mono text-label text-muted">{token}</span>
              <span className="w-36 text-label text-muted">{spec}</span>
              <span className="text-body text-ink-soft">{use}</span>
            </div>
          ))}
        </div>
      </Card>
      <Card>
        <CardHeader title="Colours" />
        <div className="grid grid-cols-2 gap-3 p-4 sm:grid-cols-4 xl:grid-cols-9">
          {COLOURS.map(([name, use, cls, hex]) => (
            <div key={name}>
              <div className={`h-10 rounded-lg border border-line ${cls}`} />
              <p className="mt-1 text-label font-medium">{name}</p>
              <p className="text-caption text-muted">{use}</p>
              <p className="font-mono text-caption text-muted">{hex}</p>
            </div>
          ))}
        </div>
      </Card>
      <Card>
        <CardHeader title="Buttons" />
        <div className="divide-y divide-line">
          {BUTTONS.map(([variant, use, items]) => (
            <div key={variant} className="flex flex-wrap items-center gap-2 px-4 py-2.5">
              <span className="w-40 text-body font-medium">{use}</span>
              {items.map(([icon, label]) => (
                <Button key={`sm-${label}`} size="sm" variant={variant} icon={icon}>
                  {label}
                </Button>
              ))}
              <span className="mx-1 h-5 w-px bg-line" />
              <Button variant={variant} icon={items[0][0]}>
                {items[0][1]}
              </Button>
            </div>
          ))}
        </div>
        <p className="border-t border-line px-4 py-2.5 text-label text-muted">
          Left: 28px, for headers, toolbars and rows. Right: 32px, for bottom bars and popups.
        </p>
      </Card>
      <Card>
        <CardHeader title="Form fields" />
        <div className="grid gap-3 p-4 sm:grid-cols-3">
          <Field label="Name" required htmlFor="ds-name">
            <Input id="ds-name" placeholder="e.g. Unity Banking Point" />
          </Field>
          <Field label="Status" htmlFor="ds-status">
            <Select id="ds-status">
              <option>Active</option>
              <option>Pending</option>
            </Select>
          </Field>
          <Field label="PIN code" error="Enter 6 digits" htmlFor="ds-pin">
            <Input id="ds-pin" invalid defaultValue="3950" />
          </Field>
          <Field label="Remarks" hint="Optional" htmlFor="ds-rem" className="sm:col-span-3">
            <Textarea id="ds-rem" />
          </Field>
        </div>
      </Card>
      <Card>
        <CardHeader title="Tabs, status and messages" />
        <div className="space-y-3 p-4">
          <Tabs
            chips
            value={tab}
            onChange={setTab}
            tabs={[
              { value: 'one', label: 'Details' },
              { value: 'two', label: 'Documents' },
              { value: 'three', label: 'History' },
            ]}
          />
          <div className="flex flex-wrap gap-2">
            <Badge tone="success" dot>
              Approved
            </Badge>
            <Badge tone="warning" dot>
              Pending
            </Badge>
            <Badge tone="danger" dot>
              Rejected
            </Badge>
            <Badge tone="info" dot>
              In progress
            </Badge>
            <Badge dot>Draft</Badge>
          </div>
          <Alert tone="info">Information: read-only notices.</Alert>
          <Alert tone="warning">Warning: something needs attention.</Alert>
          <Alert tone="error">Error: something failed.</Alert>
        </div>
      </Card>
      <Card>
        <CardHeader title="Table" />
        <Table>
          <thead>
            <tr>
              {['Site ID', 'Name', 'Status', 'Actions'].map((h) => (
                <th key={h}>{h}</th>
              ))}
            </tr>
          </thead>
          <tbody>
            {[
              ['SITE-DL-0177', 'Unity Banking Point'],
              ['SITE-UP-0386', 'Apex Payments'],
            ].map(([id, name]) => (
              <tr key={id} className="hover:bg-brand-50">
                <td className="font-medium text-brand-700">{id}</td>
                <td>{name}</td>
                <td>
                  <Badge tone="success" dot>
                    Active
                  </Badge>
                </td>
                <td>
                  <span className="flex gap-1.5">
                    <Button size="sm" variant="brand-outline" icon="eye">
                      Open
                    </Button>
                    <Button size="sm" variant="edit-outline" icon="edit">
                      Edit
                    </Button>
                    <Button size="sm" variant="danger-outline" icon="trash">
                      Delete
                    </Button>
                  </span>
                </td>
              </tr>
            ))}
          </tbody>
        </Table>
      </Card>
    </div>
  )
}
