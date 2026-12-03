import { isDisplayedProductTag, SKINCARE_PRODUCT_TAG_SLUGS } from '@aurore/shared'

import { sql } from 'drizzle-orm'

import { products } from '../db/schema/products'
import { productTagLinks, productTagTypes } from '../db/schema/tags/tags'
import {
  hasUndisclosedFragrance,
  UNDISCLOSED_AROMA_PATTERN,
  UNDISCLOSED_FRAGRANCE_PATTERN,
} from './inci-facts'

const { OCCLUSIF } = SKINCARE_PRODUCT_TAG_SLUGS
const undisclosedAroma = new RegExp(UNDISCLOSED_AROMA_PATTERN, 'i')
const aromaticAbsences = new Set([
  'sans-parfum',
  'sans-allergenes-parfumants',
  'sans-huiles-essentielles',
])

export function isDisplayedProductTagLink(
  slug: string,
  relevance: string,
  source: string,
  inci: string | null | undefined
): boolean {
  if (!isDisplayedProductTag(slug, relevance)) return false
  if (isAutomaticOcclusionTag(slug, source)) return false
  return !(
    source === 'algo-derm' &&
    ((slug === 'sans-allergenes-parfumants' && hasUndisclosedFragrance(inci)) ||
      (aromaticAbsences.has(slug) && undisclosedAroma.test(inci ?? '')))
  )
}

export function isAutomaticOcclusionTag(slug: string, source: string): boolean {
  return slug === OCCLUSIF && source !== 'manual'
}

// Automatic occlusif has no effect evidence (docs/adr/0032), not even to match a declared preference
export const visibleOcclusionCondition = sql`(${productTagTypes.slug} <> ${OCCLUSIF} OR ${productTagLinks.source} = 'manual')`

// Stored inferences must stop surfacing before a catalogue reconciliation
export const visibleInferredTagCondition = sql`
  ${visibleOcclusionCondition}
  AND (
    ${productTagLinks.source} <> 'algo-derm'
    OR NOT (
      (${productTagTypes.slug} = 'sans-allergenes-parfumants'
        AND coalesce(${products.inci}, '') ~* ${UNDISCLOSED_FRAGRANCE_PATTERN})
      OR (${productTagTypes.slug} IN ('sans-parfum', 'sans-allergenes-parfumants', 'sans-huiles-essentielles')
        AND coalesce(${products.inci}, '') ~* ${UNDISCLOSED_AROMA_PATTERN})
    )
  )
`
