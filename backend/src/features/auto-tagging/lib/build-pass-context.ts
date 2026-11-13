// Builds a `PassContext` once per product (ADR-0001): split INCI and analyze once, shared
// across all passes.

import { analyzeINCI, normalize, splitINCI } from 'algo-derm'

import { mapKindToContext } from '../../../lib/algo-derm-product-context'
import { qualifyInciInput } from '../../../lib/inci-input-quality'
import type { DetectAutoTagsOptions } from '../passes/algo-derm-detection'
import { stripMarketingPreamble } from './ingredient-resolver'
import { assessOcclusion } from './occlusion-policy'
import type { OrchestratorInput, OrchestratorOptions } from './orchestrator-types'
import type { PassContext } from './pass-types'

export function buildPassContext(
  product: OrchestratorInput,
  options: OrchestratorOptions
): PassContext {
  const inputQuality = qualifyInciInput(product.inci)
  const hasInci = !!product.inci?.trim()
  // Strip marketing preamble before splitINCI: position-rules (top-8 butter/wax for
  // texture-riche, etc.) must not fire on prose chunks. ~589 seed products have
  // French/Korean brand prose ahead of the INCI list.
  const cleanedInci = hasInci ? stripMarketingPreamble(product.inci ?? '') : ''
  const ingredients = hasInci ? splitINCI(cleanedInci) : []
  const normalizedIngredients = hasInci ? ingredients.map(normalize) : []
  const assessment = hasInci
    ? analyzeINCI(cleanedInci, {
        context: {
          ...mapKindToContext(product.kind),
          knownConcentrations: product.knownConcentrations,
        },
      })
    : undefined

  const detectAutoTagsOptions: DetectAutoTagsOptions = {
    ...(options.confOverride !== undefined ? { confOverride: options.confOverride } : {}),
    ...(options.includeDropped !== undefined ? { includeDropped: options.includeDropped } : {}),
    ...(options.coverageMinOverride !== undefined
      ? { coverageMinOverride: options.coverageMinOverride }
      : {}),
    ...(options.disableFloors !== undefined ? { disableFloors: options.disableFloors } : {}),
  }

  return {
    inci: product.inci,
    kind: product.kind,
    category: product.category,
    brand: product.brand ?? null,
    texture: product.texture ?? null,
    name: product.name ?? null,
    description: product.description ?? null,
    percentClaims: product.percentClaims,
    brandCertifications: options.brandCertifications,
    hasInci,
    inputQuality,
    occlusion: options.occlusion ?? assessOcclusion(product.inci),
    ingredients,
    normalizedIngredients,
    assessment,
    detectAutoTagsOptions,
  }
}
