import type { ProductKind } from '@aurore/shared'
import { SKINCARE_PRODUCT_TAG_SLUGS, type SkincareProductTagSlug } from '@aurore/shared'

import { splitINCI } from 'algo-derm'
import {
  buildAliasIndex,
  functionalRolesFor,
  lookupIngredient,
  MERGED_EVIDENCE_DB,
} from 'algo-derm/engine'

import { resolveIngredients, stripMarketingPreamble } from '../../lib/ingredient-resolver'
import { assessOcclusion, type OcclusionDecision } from '../../lib/occlusion-policy'

const S = SKINCARE_PRODUCT_TAG_SLUGS

// algo-derm owns which ingredient is occlusive, Aurore keeps only the position rule (docs/adr/0004)
const aliasIndex = buildAliasIndex(MERGED_EVIDENCE_DB)

function isOcclusiveLabel(label: string): boolean {
  const evidence = lookupIngredient(label, aliasIndex)
  if (!evidence) return false
  return functionalRolesFor(evidence.identity?.functions, evidence.inci).includes('occlusive')
}

const OCCLUSIVE_POSITION_CAP = 8

export function detectOcclusifTags(
  inci: string | null | undefined,
  occlusion: OcclusionDecision = assessOcclusion(inci)
): SkincareProductTagSlug[] {
  return occlusion.tags
}

// Emollient occlusion (TEWL reduction without forming an impermeable film).
// Distinct from `occlusif` (petrolatum/lanolin/waxes, true film-formers).

// `squalane` substring stops at the trailing 'ne' so `squalene` (animal-derived sebum
// lipid, INCI distinct) doesn't match. `dimethicone`/`dimethiconol` are listed explicitly
// since substring `dimethicone` misses `dimethiconol`. Cyclic silicones (cyclomethicone,
// cyclopentasiloxane) are excluded: volatile, they evaporate from skin.
const SEMI_OCCLUSIF_PATTERNS = ['squalane', 'dimethicone', 'dimethiconol', 'isohexadecane']
// Tighter than occlusif's top 8: below pos 5 these emollients are trace-level and
// don't drive sensoriel/barrier behavior.
const SEMI_OCCLUSIF_POSITION_CAP = 5

const SEMI_OCCLUSIF_RINSE_OFF_KINDS = new Set<ProductKind>([
  'cleanser',
  'shampoo',
  'conditioner',
  'body-wash',
  'body-scrub',
  'mouthwash',
])

export function detectSemiOcclusif(
  inci: string | null | undefined,
  kind: ProductKind,
  hoistedIngredients?: readonly string[],
  occlusion: OcclusionDecision = assessOcclusion(inci)
): SkincareProductTagSlug[] {
  if (isSemiOcclusifRuledOut(occlusion, kind)) return []
  const ingredients = resolveIngredients(inci, hoistedIngredients)
  if (ingredients.length === 0) return []
  if (hasLeadingOcclusive(inci, ingredients)) return []
  return hasLeadingSemiOcclusive(ingredients) ? [S.SEMI_OCCLUSIF] : []
}

// A qualified usage beats the kind default: a mask the maker says to leave on can be semi-occlusif
function isSemiOcclusifRuledOut(occlusion: OcclusionDecision, kind: ProductKind): boolean {
  if (occlusion.heldSlugs.includes(S.SEMI_OCCLUSIF) || occlusion.tags.includes(S.OCCLUSIF)) {
    return true
  }
  if (occlusion.usageMode) return occlusion.usageMode === 'rinse-off'
  return SEMI_OCCLUSIF_RINSE_OFF_KINDS.has(kind)
}

// Do not downgrade an unqualified occlusive candidate to a weaker effect. Raw labels keep
// the slash that lookupIngredient splits on, which normalize erases ("Beeswax/Cera Alba")
function hasLeadingOcclusive(
  inci: string | null | undefined,
  ingredients: readonly string[]
): boolean {
  const labels = inci?.trim() ? splitINCI(stripMarketingPreamble(inci)) : ingredients
  return labels.slice(0, OCCLUSIVE_POSITION_CAP).some(isOcclusiveLabel)
}

function hasLeadingSemiOcclusive(ingredients: readonly string[]): boolean {
  return ingredients
    .slice(0, SEMI_OCCLUSIF_POSITION_CAP)
    .some((ingredient) => SEMI_OCCLUSIF_PATTERNS.some((pattern) => ingredient.includes(pattern)))
}
