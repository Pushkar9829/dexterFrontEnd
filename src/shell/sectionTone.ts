// 22.12.2026 (client, logo colours): every section uses the logo blue. Before this each section had its own colour.
import type { NavGroup } from './nav'

export const DEFAULT_TONE = '#243d8f'

/** The colour of a section's icon, boxes and breadcrumb chip: the logo blue for all of them. */
export function toneOf(_section?: Pick<NavGroup, 'title' | 'key'> | string | null): string {
  return DEFAULT_TONE
}
