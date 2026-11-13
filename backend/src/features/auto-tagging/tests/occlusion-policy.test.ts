import { describe, expect, it } from 'bun:test'

import {
  assessOcclusion,
  type OcclusionContext,
  type OcclusionReviewReason,
} from '../lib/occlusion-policy'
import { computeTagRowsForProduct } from '../lib/orchestrator-input'
import { detectAllAutoTags } from '../orchestrator'
import { detectOcclusifTags, detectSemiOcclusif } from '../passes/formula/film-former'
import { diffReconcileProduct } from '../runners/backfill/reconcile-diff'
import damagedFormulas from './fixtures/occlusion-inputs.json'

const INCI = 'Aqua, Glycerin, Butyrospermum Parkii Butter, Squalane, Panthenol'

describe('qualified occlusion', () => {
  const proof = (
    overrides: Partial<NonNullable<OcclusionContext['qualification']>> = {}
  ): OcclusionContext => ({
    qualification: {
      inci: INCI,
      usage: { mode: 'leave-on', source: 'fixture:manufacturer-instructions' },
      effect: { scope: 'leave-on', source: 'fixture:reviewed-product-study' },
      ...overrides,
    },
  })

  it.each(damagedFormulas)(
    'holds the captured damaged formula for review: $name',
    ({ name, inci, issue }) => {
      const computed = computeTagRowsForProduct(
        {
          id: 'damaged-formula',
          name,
          inci,
          kind: 'moisturizer',
          category: 'skincare',
          brand: null,
          texture: null,
          description: null,
        },
        {
          brandCertifications: new Map(),
          percentClaimsByProduct: new Map(),
          knownConcentrationsByProduct: new Map(),
          tagSlugToInfo: new Map([
            ['occlusif', { id: 'effect-id', tagType: 'skin-effect' }],
            ['step-occlusif', { id: 'step-id', tagType: 'routine-step' }],
            ['semi-occlusif', { id: 'semi-id', tagType: 'skin-effect' }],
          ]),
        }
      )
      expect(computed.occlusionReview).toEqual([
        'inci-occlusion-review',
        issue as OcclusionReviewReason,
      ])
      expect(computed.heldTagIds).toEqual(new Set(['effect-id', 'step-id', 'semi-id']))
      expect(computed.rows).toEqual([])
      expect(assessOcclusion(inci, proof({ inci })).tags).toEqual([])
      expect(assessOcclusion(inci, { manualTagSlugs: ['semi-occlusif'] })).toEqual({
        tags: [],
        heldSlugs: ['occlusif', 'step-occlusif', 'semi-occlusif'],
        reasons: ['manual-occlusion-review'],
      })
      expect(
        diffReconcileProduct({
          want: new Map(computed.rows.map((row) => [row.tagId, row.relevance])),
          stored: new Map([['semi-id', 'secondary']]),
          manual: new Set(),
          heldTagIds: computed.heldTagIds,
        })
      ).toEqual({ inserts: [], deletes: [], relChanges: [], manualShadowed: [] })
    }
  )

  it('keeps Embryolisse held after a delimiter fix leaves fragmented names or preparations', () => {
    const captured = damagedFormulas.find(
      (formula) => formula.issue === 'fragmented-ingredient-labels'
    )
    if (!captured) throw new Error('Missing fragmented formula fixture')
    const withComma = captured.inci.replace(
      'parfum (fragrance). tocopherol',
      'parfum (fragrance), tocopherol'
    )
    const withReadableWords = withComma
      .replace('d i ca pry l at e', 'dicaprylate')
      .replace('d i ca pry ly l e t h er', 'dicaprylyl ether')
    for (const inci of [withComma, withReadableWords]) {
      expect(assessOcclusion(inci).reasons).toEqual([
        'inci-occlusion-review',
        'fragmented-ingredient-labels',
      ])
      expect(assessOcclusion(inci).heldSlugs).toContain('semi-occlusif')
    }
  })

  it.each(['Aqua. Squalane...', 'Aqua, Niacinamide (2.5%). Squalane…'])(
    'preserves truncation review despite period delimiters: %s',
    (inci) => {
      expect(assessOcclusion(inci).reasons).toContain('inci-occlusion-review')
      expect(assessOcclusion(inci).heldSlugs).toContain('semi-occlusif')
    }
  )

  it('resumes independent semi-occlusion after an unambiguous replacement formula', () => {
    const inci = 'Aqua, Squalane, Glycerin, Panthenol'
    expect(assessOcclusion(inci).heldSlugs).not.toContain('semi-occlusif')
    expect(detectSemiOcclusif(inci, 'moisturizer')).toEqual(['semi-occlusif'])
  })

  it('separates a qualified effect from a documented finishing step', () => {
    expect(assessOcclusion(INCI, proof()).tags).toEqual(['occlusif'])
    expect(
      assessOcclusion(INCI, proof({ finishingStepSource: 'fixture:finishing-instructions' })).tags
    ).toEqual(['occlusif', 'step-occlusif'])
    expect(
      detectSemiOcclusif(INCI, 'moisturizer', undefined, assessOcclusion(INCI, proof()))
    ).toEqual([])
  })

  it('requires an applicable post-rinse effect and never emits a rinsed finishing step', () => {
    const usage = { mode: 'rinse-off', source: 'fixture:manufacturer-instructions' } as const
    expect(assessOcclusion(INCI, proof({ usage })).tags).toEqual([])
    expect(
      assessOcclusion(
        INCI,
        proof({
          usage,
          effect: { scope: 'post-rinse', source: 'fixture:reviewed-post-rinse-study' },
          finishingStepSource: 'fixture:contradictory-finishing-claim',
        })
      ).tags
    ).toEqual(['occlusif'])
    expect(
      detectSemiOcclusif(INCI, 'exfoliant', undefined, assessOcclusion(INCI, proof({ usage })))
    ).toEqual([])
  })

  it.each(['unknown', 'mixed'] as const)('withholds an ambiguous usage: %s', (mode) => {
    const context = proof({ usage: { mode, source: 'fixture:usage' } })
    expect(assessOcclusion(INCI, context).tags).toEqual([])
    expect(detectSemiOcclusif(INCI, 'mask', undefined, assessOcclusion(INCI, context))).toEqual([])
  })

  it('rejects a qualification for a different formula and empty source references', () => {
    expect(assessOcclusion(`${INCI}, Tocopherol`, proof()).tags).toEqual([])
    expect(
      assessOcclusion(INCI, proof({ effect: { scope: 'leave-on', source: ' ' } })).tags
    ).toEqual([])
    expect(assessOcclusion(INCI, proof({ usage: { mode: 'leave-on', source: '' } })).tags).toEqual(
      []
    )
    expect(assessOcclusion(INCI, proof({ finishingStepSource: ' ' })).tags).toEqual(['occlusif'])
  })

  it.each([
    'Shea Butter',
    'Butyrospermum Parkii (Shea) Butter',
    'BUTYROSPERMUM PARKII BUTTER/SHEA BUTTER',
    'Mangifera Indica Seed Butter',
    'Butyrospermum Parkii Butter Extract',
    'Butyrospermum Parkii Butter Unsaponifiables',
    'Shea Butter Ethyl Esters',
  ])('does not transfer effect evidence from an ingredient name: %s', (ingredient) => {
    expect(detectOcclusifTags(`Aqua, ${ingredient}, Glycerin`)).toEqual([])
    expect(detectSemiOcclusif(`Aqua, ${ingredient}, Glycerin`, 'moisturizer')).toEqual([])
    expect(detectSemiOcclusif(`Aqua, Squalane, ${ingredient}`, 'moisturizer')).toEqual([
      'semi-occlusif',
    ])
  })

  it('withholds Patyka Double Action occlusion despite whole butter at rank three', () => {
    const inci =
      'Rosa Damascena Flower Water, Aqua, Butyrospermum Parkii Butter, Sesamum Indicum Seed Oil, Cetearyl Alcohol, Glyceryl Behenate, Glyceryl Stearate, Glyceryl Stearate Citrate, Silica, Decyl Glucoside, Jojoba Esters, Leuconostoc Ferment Filtrate, Simmondsia Chinensis Seed Oil, Microcrystalline Cellulose, Parfum, Sodium Stearoyl Lactylate, Vaccinium Myrtillus Fruit Extract, Xanthan Gum, Chondrus Crispus (Carrageenan) Powder, Hydrolyzed Jojoba Esters, Limonene, Saccharum Officinarum Extract, Cellulose Gum, Linalool, Bambusa Arundinacea Stem Powder, Tocopherol, Sodium Hydroxide, Citrus Aurantium Dulcis Fruit Extract, Citrus Limon Fruit Extract, Citronellol, Glucose, Citral, Acer Saccharum (Sugar Maple) Extract, CI 77491'
    const product = {
      inci,
      kind: 'exfoliant',
      category: 'skincare',
      name: 'Gommage Lissant Double Action Bio',
      brand: 'Patyka',
    } as const
    for (const occlusion of [
      undefined,
      {
        qualification: {
          inci,
          usage: {
            mode: 'rinse-off',
            source: 'https://patyka.com/blogs/journal/choisir-gommage-visage',
          },
        },
      } satisfies OcclusionContext,
    ]) {
      const tags = detectAllAutoTags(product, {
        occlusion: occlusion && assessOcclusion(inci, occlusion),
      }).map((tag) => tag.tagSlug)
      expect(tags).not.toContain('occlusif')
      expect(tags).not.toContain('step-occlusif')
      expect(tags).not.toContain('semi-occlusif')
    }
  })

  it('does not infer occlusion from a merged ingredient token', () => {
    expect(
      detectOcclusifTags('Aqua, GLYCERIN-ASCORBYL GLUCOSIDE BUTYROSPERMUM PARKII (SHEA) BUTTER')
    ).toEqual([])
  })

  it('does not turn a finishing instruction or an unrelated manual tag into effect evidence', () => {
    expect(
      assessOcclusion(
        INCI,
        proof({
          effect: undefined,
          finishingStepSource: 'fixture:finishing-instructions',
        })
      ).tags
    ).toEqual([])
    expect(
      assessOcclusion(INCI, {
        ...proof(),
        manualTagSlugs: ['anti-oxydant'],
      }).tags
    ).toEqual(['occlusif'])
  })

  it('suspends family inference and retention decisions for a truncated formula', () => {
    const inci = `${INCI}, ...`
    expect(assessOcclusion(inci, proof({ inci })).tags).toEqual([])
    expect(detectSemiOcclusif(inci, 'moisturizer')).toEqual([])
    expect(assessOcclusion(inci).heldSlugs).toEqual(['occlusif', 'step-occlusif', 'semi-occlusif'])
  })

  it.each([
    { manualTagSlugs: ['semi-occlusif'] },
    { manualTagSlugs: ['occlusif'] },
    { manualTagSlugs: ['step-occlusif'] },
    { manualTagSlugs: ['occlusif', 'semi-occlusif'] },
  ])('holds the family instead of resolving manual curation: %j', ({ manualTagSlugs }) => {
    const context = { ...proof(), manualTagSlugs }
    const decision = assessOcclusion(INCI, context)
    expect(decision.tags).toEqual([])
    expect(decision.reasons).toEqual(['manual-occlusion-review'])
    expect(
      detectSemiOcclusif(INCI, 'moisturizer', undefined, assessOcclusion(INCI, context))
    ).toEqual([])
    const tags = detectAllAutoTags(
      { inci: INCI, kind: 'moisturizer', category: 'skincare' },
      { occlusion: assessOcclusion(INCI, context) }
    )
    expect(tags.filter((tag) => decision.heldSlugs.includes(tag.tagSlug))).toEqual([])
  })

  it('releases a historical hold only after applicable evidence is supplied', () => {
    const storedTagSlugs = ['occlusif', 'step-occlusif']
    expect(
      detectSemiOcclusif(INCI, 'moisturizer', undefined, assessOcclusion(INCI, { storedTagSlugs }))
    ).toEqual([])
    expect(
      assessOcclusion(INCI, {
        ...proof({ finishingStepSource: 'fixture:finishing-instructions' }),
        storedTagSlugs,
      })
    ).toEqual({
      tags: ['occlusif', 'step-occlusif'],
      heldSlugs: [],
      reasons: [],
      usageMode: 'leave-on',
    })
  })

  it('keeps uncertain stored tags without proposing them as new tags', () => {
    const decision = assessOcclusion(INCI)
    expect(decision.tags).toEqual([])
    const diff = diffReconcileProduct({
      want: new Map([['semi-occlusif', 'secondary']]),
      stored: new Map([
        ['occlusif', 'primary'],
        ['step-occlusif', 'secondary'],
        ['old-unrelated', 'secondary'],
      ]),
      manual: new Set(),
      heldTagIds: new Set(decision.heldSlugs),
    })
    expect(diff.deletes).toEqual(['old-unrelated'])
    expect(diff.inserts).toEqual(['semi-occlusif'])
  })
})
