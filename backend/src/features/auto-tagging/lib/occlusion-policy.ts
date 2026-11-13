import { SKINCARE_PRODUCT_TAG_SLUGS as S, type SkincareProductTagSlug } from '@aurore/shared'

import {
  type OcclusionInputReviewReason,
  occlusionInputReviewReasons,
} from './occlusion-input-quality'

export type OcclusionReviewReason =
  | OcclusionInputReviewReason
  | 'manual-occlusion-review'
  | 'missing-occlusion-evidence'
  | 'ambiguous-occlusion-usage'
  | 'missing-occlusion-effect'
  | 'missing-occlusion-finishing-role'

export interface OcclusionContext {
  manualTagSlugs?: readonly string[]
  storedTagSlugs?: readonly string[]
  // A reviewed source applies only to this exact formula, never to an INCI substring
  qualification?: {
    inci: string
    usage: { mode: 'leave-on' | 'rinse-off' | 'mixed' | 'unknown'; source: string }
    effect?: { scope: 'leave-on' | 'post-rinse'; source: string }
    finishingStepSource?: string
  }
}

const FAMILY = [S.OCCLUSIF, S.STEP_OCCLUSIF, S.SEMI_OCCLUSIF] as const

type UsageMode = NonNullable<OcclusionContext['qualification']>['usage']['mode']

export interface OcclusionDecision {
  tags: SkincareProductTagSlug[]
  heldSlugs: readonly SkincareProductTagSlug[]
  reasons: OcclusionReviewReason[]
  usageMode?: 'leave-on' | 'rinse-off'
}

function qualifiedUsageMode(
  inci: string | null | undefined,
  context: OcclusionContext = {}
): UsageMode | undefined {
  const proof = context.qualification
  return proof && proof.inci === inci && proof.usage.source.trim() ? proof.usage.mode : undefined
}

export function assessOcclusion(
  inci: string | null | undefined,
  context: OcclusionContext = {}
): OcclusionDecision {
  const manual = new Set(context.manualTagSlugs)
  if (FAMILY.some((slug) => manual.has(slug))) {
    return { tags: [], heldSlugs: FAMILY, reasons: ['manual-occlusion-review'] }
  }
  const inputReasons = occlusionInputReviewReasons(inci)
  if (inputReasons.length) {
    return { tags: [], heldSlugs: FAMILY, reasons: inputReasons }
  }
  const stored = new Set(context.storedTagSlugs)
  const heldEffectSlugs =
    stored.has(S.OCCLUSIF) || stored.has(S.STEP_OCCLUSIF) ? FAMILY : [S.OCCLUSIF, S.STEP_OCCLUSIF]
  const mode = qualifiedUsageMode(inci, context)
  const proof = context.qualification
  if (!mode || !proof) {
    return {
      tags: [],
      heldSlugs: heldEffectSlugs,
      reasons: ['missing-occlusion-evidence'],
    }
  }
  if (mode === 'mixed' || mode === 'unknown') {
    return { tags: [], heldSlugs: FAMILY, reasons: ['ambiguous-occlusion-usage'] }
  }
  const effect = proof.effect
  const applicable =
    effect?.source.trim() && effect.scope === (mode === 'rinse-off' ? 'post-rinse' : 'leave-on')
  if (!applicable) {
    return {
      tags: [],
      heldSlugs: mode === 'rinse-off' ? [S.OCCLUSIF] : heldEffectSlugs,
      reasons: ['missing-occlusion-effect'],
      usageMode: mode,
    }
  }
  if (mode === 'rinse-off') {
    return { tags: [S.OCCLUSIF], heldSlugs: [], reasons: [], usageMode: mode }
  }
  return proof.finishingStepSource?.trim()
    ? { tags: [S.OCCLUSIF, S.STEP_OCCLUSIF], heldSlugs: [], reasons: [], usageMode: mode }
    : {
        tags: [S.OCCLUSIF],
        heldSlugs: [S.STEP_OCCLUSIF],
        reasons: ['missing-occlusion-finishing-role'],
        usageMode: mode,
      }
}
