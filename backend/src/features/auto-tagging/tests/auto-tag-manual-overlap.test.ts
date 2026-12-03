// Pins the manual×auto overlap: when a source='manual' row already holds
// (productId, productTagId) and the orchestrator re-emits that slug, the
// scoped DELETE spares the manual row and the INSERT onConflictDoNothing
// yields: the human tag wins, no competing auto row. Complements
// auto-tag-stale-cleanup, which covers a manual slug the orchestrator never emits.

import { beforeEach, describe, expect, it } from 'bun:test'

import { and, eq, ne } from 'drizzle-orm'

import { productTagLinks, productTagTypes } from '../../../db/schema'
import { productTagData } from '../../../db/seed/data/tags'
import { testDb } from '../../../tests/db.test.config'
import { cleanDatabase } from '../../../tests/helpers/db-cleaner'
import { createTestUser } from '../../../tests/helpers/test-factories'
import { addTagToProduct, removeTagFromProduct } from '../../product-tags/service'
import { loadAutoTagFetchBundle } from '../lib/fetch-auto-tag-bundle'
import { computeTagRowsForProduct } from '../lib/orchestrator-input'
import { diffReconcileProduct } from '../runners/backfill/reconcile-diff'
import { writeTagsForProduct } from '../write'
import { createAutoTagProduct, getTagDefBySlug, getTagLinks } from './db-helpers'

// SPF in the name makes formula/protection.ts emit `protection` (source
// 'formula', relevance 'secondary'); niacinamide guarantees a second,
// unrelated auto row so the "batch survives the collision" check has teeth.
const SPF_NAME = 'Daily Fluid SPF 50'
const INCI = 'Aqua, Niacinamide, Glycerin, Phenoxyethanol'

describe('writeTagsForProduct: manual row shadows an auto slug emitted again', () => {
  beforeEach(async () => {
    await cleanDatabase()
    await testDb.insert(productTagTypes).values(productTagData)
  })

  it('preserves a manual occlusive effect without adding semi-occlusion or a finishing step', async () => {
    const user = await createTestUser()
    const product = await createAutoTagProduct(user.id, {
      name: 'Curated Occlusion Cream',
      inci: 'Aqua, Squalane, Glycerin, Panthenol',
    })
    const occlusive = await getTagDefBySlug('occlusif')
    const semi = await getTagDefBySlug('semi-occlusif')
    const step = await getTagDefBySlug('step-occlusif')
    await testDb.transaction((tx) => removeTagFromProduct(tx, product.id, semi.id))
    const staleBundle = await loadAutoTagFetchBundle([product.id], testDb)
    await testDb.transaction((tx) => addTagToProduct(tx, product.id, occlusive.id, 'primary'))
    const before = await getTagLinks(product.id, occlusive.id)

    const result = await testDb.transaction((tx) =>
      writeTagsForProduct(product.id, tx, staleBundle)
    )

    expect(await getTagLinks(product.id, occlusive.id)).toEqual(before)
    expect(await getTagLinks(product.id, semi.id)).toEqual([])
    expect(await getTagLinks(product.id, step.id)).toEqual([])
    expect(result.occlusionReview).toEqual(['manual-occlusion-review'])
  })

  it('retains a conflicting manual family and held auto rows in both plan and persistence', async () => {
    const user = await createTestUser()
    const product = await createAutoTagProduct(user.id, {
      name: 'Manual Conflict Cream',
      inci: 'Aqua, Glycerin, Butyrospermum Parkii Butter, Panthenol',
    })
    const occlusive = await getTagDefBySlug('occlusif')
    const semi = await getTagDefBySlug('semi-occlusif')
    const step = await getTagDefBySlug('step-occlusif')
    await testDb.transaction((tx) => addTagToProduct(tx, product.id, semi.id, 'primary'))
    await testDb.transaction((tx) => addTagToProduct(tx, product.id, step.id, 'secondary'))
    await testDb.insert(productTagLinks).values({
      productId: product.id,
      productTagId: occlusive.id,
      relevance: 'primary',
      source: 'formula',
    })
    const before = await getTagLinks(product.id, occlusive.id)
    const manualBefore = await getTagLinks(product.id, semi.id)
    const stepBefore = await getTagLinks(product.id, step.id)
    const bundle = await loadAutoTagFetchBundle([product.id], testDb)
    const { rows, heldTagIds, occlusionReview } = computeTagRowsForProduct(product, bundle)
    const diff = diffReconcileProduct({
      want: new Map(rows.map((row) => [row.tagId, row.relevance])),
      stored: new Map([[occlusive.id, 'primary']]),
      manual: new Set([semi.id, step.id]),
      heldTagIds,
    })
    expect(occlusionReview).toEqual(['manual-occlusion-review'])
    expect(diff.deletes).toEqual([])
    expect(diff.relChanges).toEqual([])

    await testDb.transaction((tx) => writeTagsForProduct(product.id, tx))
    expect(await getTagLinks(product.id, occlusive.id)).toEqual(before)
    expect(await getTagLinks(product.id, semi.id)).toEqual(manualBefore)
    expect(await getTagLinks(product.id, step.id)).toEqual(stepBefore)
  })

  it('holds historical auto occlusion without blocking semi-occlusion', async () => {
    const user = await createTestUser()
    const product = await createAutoTagProduct(user.id, {
      name: 'Historical Butter Cream',
      inci: 'Aqua, Glycerin, Butyrospermum Parkii Butter, Squalane',
    })
    const occlusive = await getTagDefBySlug('occlusif')
    const step = await getTagDefBySlug('step-occlusif')
    const semi = await getTagDefBySlug('semi-occlusif')
    await testDb.transaction((tx) => removeTagFromProduct(tx, product.id, semi.id))
    for (const tag of [occlusive, step]) {
      await testDb.insert(productTagLinks).values({
        productId: product.id,
        productTagId: tag.id,
        relevance: 'primary',
        source: 'formula',
      })
    }
    const before = await getTagLinks(product.id, occlusive.id)
    const stepBefore = await getTagLinks(product.id, step.id)
    await testDb.transaction((tx) => writeTagsForProduct(product.id, tx))
    expect(await getTagLinks(product.id, semi.id)).toEqual([
      expect.objectContaining({ source: 'formula' }),
    ])
    expect(await getTagLinks(product.id, occlusive.id)).toEqual(before)
    expect(await getTagLinks(product.id, step.id)).toEqual(stepBefore)
  })

  it('keeps the manual row and skips the competing auto insert on overlap', async () => {
    const user = await createTestUser()

    const protectionDef = await getTagDefBySlug('protection')

    // Intake auto-tags from the SPF name. A landed auto protection row
    // proves the orchestrator emits the slug AND it clears the validTagTypes
    // filter, so the later overlap genuinely exercises the PK conflict.
    const product = await createAutoTagProduct(user.id, { name: SPF_NAME, inci: INCI })
    const [autoProtection] = await getTagLinks(product.id, protectionDef.id)
    expect(autoProtection).toBeDefined()
    expect(autoProtection.source).not.toBe('manual')

    // Swap the auto row for a manual one with a distinct relevance.
    await testDb.transaction((tx) => removeTagFromProduct(tx, product.id, protectionDef.id))
    await testDb.transaction((tx) => addTagToProduct(tx, product.id, protectionDef.id, 'primary'))
    const [manualBefore] = await getTagLinks(product.id, protectionDef.id)
    expect(manualBefore.source).toBe('manual')

    // Retag: orchestrator still wants protection (SPF name unchanged), but the
    // manual PK collision must leave the human row untouched.
    await testDb.transaction((tx) => writeTagsForProduct(product.id, tx))

    const protectionRows = await getTagLinks(product.id, protectionDef.id)
    expect(protectionRows).toHaveLength(1)
    expect(protectionRows[0].source).toBe('manual')
    expect(protectionRows[0].relevance).toBe('primary')

    // The collision must not abort the batch: the orchestrator's other auto
    // rows are still written around the shadowed slug.
    const autoRows = await testDb
      .select()
      .from(productTagLinks)
      .where(and(eq(productTagLinks.productId, product.id), ne(productTagLinks.source, 'manual')))
    expect(autoRows.length).toBeGreaterThan(0)
  })
})
