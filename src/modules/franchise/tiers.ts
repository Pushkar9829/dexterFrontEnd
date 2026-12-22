import type { Tier } from '@/data/franchises'

/** /franchise/register/<slug> → tier. Apart from ./shared so the route list stays small at start-up. */
export const TIER_SLUG: Record<string, Tier> = { 'super-master': 'Super Master', master: 'Master', franchise: 'Franchise' }
