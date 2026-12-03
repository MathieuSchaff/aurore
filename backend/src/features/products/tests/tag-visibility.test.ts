import { beforeEach, describe, expect, it } from 'bun:test'

import { productTagLinks } from '../../../db/schema/tags/tags'
import { isDisplayedProductTagLink } from '../../../lib/product-tag-visibility'
import { testDb } from '../../../tests/db.test.config'
import { setupDbTests } from '../../../tests/db-setup'
import {
  createTestProduct,
  createTestUser,
  type TestUser,
} from '../../../tests/helpers/test-factories'
import { createComparison, getEnrichedComparison } from '../../product-comparisons/service'
import { createProductTag } from '../../product-tags/service'
import { upsertTagPreference } from '../../profile/service'
import { createUserProduct, getUserProducts } from '../../user-products/service'
import {
  getFilterOptions,
  getProductFullBySlug,
  listProducts,
  listVisibleProductTags,
  readProductDetailPage,
} from '../service'

setupDbTests()

it('shows only manual occlusion on product pages and in catalogue filters', async () => {
  const user = await createTestUser()
  const automatic = await createTestProduct(user.id, { name: 'Automatic occlusion' })
  const manual = await createTestProduct(user.id, { name: 'Manual occlusion' })
  const { occlusion, richTexture } = await testDb.transaction(async (tx) => ({
    occlusion: await createProductTag(tx, {
      slug: 'occlusif',
      label: 'Occlusif',
      tagType: 'skin_effect',
    }),
    richTexture: await createProductTag(tx, {
      slug: 'texture-riche',
      label: 'Texture riche',
      tagType: 'sensation',
    }),
  }))
  await testDb.insert(productTagLinks).values([
    {
      productId: automatic.id,
      productTagId: occlusion.id,
      source: 'formula',
      relevance: 'primary',
    },
    { productId: manual.id, productTagId: occlusion.id, source: 'manual', relevance: 'primary' },
    {
      productId: automatic.id,
      productTagId: richTexture.id,
      source: 'formula',
      relevance: 'primary',
    },
  ])

  const filter = { category: 'skincare', page: 1, limit: 20, skin_effect: 'occlusif' } as const
  const filtered = await listProducts(filter, testDb)
  expect(filtered.items.map((product) => product.id)).toEqual([manual.id])
  expect(filtered.items[0]?.tags.map((tag) => tag.slug)).toContain('occlusif')
  const catalogue = await listProducts({ category: 'skincare', page: 1, limit: 20 }, testDb)
  const automaticCard = catalogue.items.find((product) => product.id === automatic.id)
  expect(automaticCard?.tags.map((tag) => tag.slug)).not.toContain('occlusif')
  expect(automaticCard?.tags.map((tag) => tag.slug)).toContain('texture-riche')
  const { tagCounts } = await getFilterOptions(testDb, 'skincare')
  expect(tagCounts.occlusif).toBe(1)
  expect(tagCounts['texture-riche']).toBe(1)

  const automaticPage = await readProductDetailPage(testDb, {
    viewerId: null,
    slug: automatic.slug,
  })
  expect(automaticPage.product.tags.map((tag) => tag.tagSlug)).not.toContain('occlusif')
  expect(automaticPage.product.tags.map((tag) => tag.tagSlug)).toContain('texture-riche')
  const manualPage = await readProductDetailPage(testDb, { viewerId: null, slug: manual.slug })
  expect(manualPage.product.tags.map((tag) => tag.tagSlug)).toContain('occlusif')
  expect(
    (await listVisibleProductTags(testDb, automatic.id)).map((tag) => tag.tagSlug)
  ).not.toContain('occlusif')
  expect((await listVisibleProductTags(testDb, manual.id)).map((tag) => tag.tagSlug)).toContain(
    'occlusif'
  )

  const comparison = await testDb.transaction((tx) =>
    createComparison(user.id, { productIds: [automatic.id, manual.id] }, tx)
  )
  const compared = await testDb.transaction((tx) =>
    getEnrichedComparison(user.id, comparison.id, tx)
  )
  const comparedTags = (id: string) =>
    compared.products.find((product) => product.id === id)?.tags.map((tag) => tag.slug)
  expect(comparedTags(automatic.id)).not.toContain('occlusif')
  expect(comparedTags(manual.id)).toContain('occlusif')
  await testDb.transaction(async (tx) => {
    await createUserProduct(user.id, { productId: automatic.id, status: 'in_stock' }, tx)
    await createUserProduct(user.id, { productId: manual.id, status: 'in_stock' }, tx)
  })
  const collection = await testDb.transaction((tx) => getUserProducts(user.id, tx))
  const collectedTags = (id: string) =>
    collection
      .find((item) => item.product?.id === id)
      ?.product?.productTagLinks.map((link) => link.productTag.slug)
  expect(collectedTags(automatic.id)).not.toContain('occlusif')
  expect(collectedTags(manual.id)).toContain('occlusif')

  const preferring = { category: 'skincare', page: 1, limit: 20, apply_preferences: true } as const
  await upsertTagPreference(testDb, user.id, { tagId: occlusion.id, stance: 'require' })
  const required = await listProducts(preferring, testDb, user.id)
  expect(required.items.map((product) => product.id)).toEqual([manual.id])
  await upsertTagPreference(testDb, user.id, { tagId: occlusion.id, stance: 'exclude' })
  const excluded = await listProducts(preferring, testDb, user.id)
  expect(excluded.items.map((product) => product.id)).toEqual([automatic.id])

  const stored = await getProductFullBySlug(automatic.slug, testDb)
  expect(stored.tags.find((tag) => tag.tagSlug === 'occlusif')?.source).toBe('formula')
})

describe.each([
  ['Parfum', 'sans-allergenes-parfumants'],
  ['Disclosed Fragrance', 'sans-allergenes-parfumants'],
  ['SODIUM HYDROXIDE PARFUM', 'sans-allergenes-parfumants'],
  ...['Flavor', 'Flavour', 'Aroma', 'Flavor/Aroma', 'AROMA/FLAVOR'].flatMap((marker) =>
    ['sans-parfum', 'sans-allergenes-parfumants', 'sans-huiles-essentielles'].map((slug) => [
      marker,
      slug,
    ])
  ),
])('stored aromatic inferences: %s, %s', (marker, slug) => {
  let user: TestUser
  let productId: string
  beforeEach(async () => {
    user = await createTestUser()
    const product = await createTestProduct(user.id, {
      name: 'Perfumed fixture',
      brand: 'Example',
      inci: `Aqua, Glycerin, ${marker}`,
    })
    productId = product.id
    const tag = await testDb.transaction((tx) =>
      createProductTag(tx, {
        slug: slug,
        label: 'Sans allergènes parfumants',
        tagType: 'product_characteristic',
      })
    )
    await testDb
      .insert(productTagLinks)
      .values({ productId, productTagId: tag.id, source: 'algo-derm', relevance: 'primary' })
      .onConflictDoUpdate({
        target: [productTagLinks.productId, productTagLinks.productTagId],
        set: { relevance: 'primary', source: 'algo-derm' },
      })
  })

  it('omits a stale inference from cards, filter counts and filter matches', async () => {
    const page = await listProducts({ category: 'skincare', page: 1, limit: 20 }, testDb)
    expect(page.items.find((p) => p.id === productId)?.tags.map((t) => t.slug)).not.toContain(slug)
    expect((await getFilterOptions(testDb)).tagCounts[slug]).toBeUndefined()
    const filtered = await listProducts(
      {
        category: 'skincare',
        page: 1,
        limit: 20,
        product_characteristic: slug,
      },
      testDb
    )
    expect(filtered.items).toHaveLength(0)
    expect((await listVisibleProductTags(testDb, productId)).map((t) => t.tagSlug)).not.toContain(
      slug
    )
  })

  it('omits the stale inference from the comparator and collection without deleting it', async () => {
    const other = await createTestProduct(user.id, { name: 'Other fixture', brand: 'Example' })
    const comparison = await testDb.transaction((tx) =>
      createComparison(user.id, { productIds: [productId, other.id] }, tx)
    )
    const result = await testDb.transaction((tx) =>
      getEnrichedComparison(user.id, comparison.id, tx)
    )
    expect(result.products.flatMap((p) => p.tags.map((t) => t.slug))).not.toContain(slug)
    await testDb.transaction((tx) =>
      createUserProduct(user.id, { productId, status: 'in_stock' }, tx)
    )
    const collection = await testDb.transaction((tx) => getUserProducts(user.id, tx))
    expect(
      collection.flatMap((p) => p.product?.productTagLinks.map((t) => t.productTag.slug) ?? [])
    ).not.toContain(slug)
    expect(
      (await testDb.select().from(productTagLinks)).some(
        (t) => t.productId === productId && t.source === 'algo-derm'
      )
    ).toBe(true)
  })

  it('preserves explicit manual claims across read paths', async () => {
    await testDb.update(productTagLinks).set({ source: 'manual' })
    expect((await listVisibleProductTags(testDb, productId)).map((tag) => tag.tagSlug)).toContain(
      slug
    )
    expect((await getFilterOptions(testDb)).tagCounts[slug]).toBe(1)
    const page = await listProducts(
      {
        category: 'skincare',
        page: 1,
        limit: 20,
        product_characteristic: slug,
      },
      testDb
    )
    expect(page.items.map((product) => product.id)).toContain(productId)
  })

  it('preserves avoid signals and explicit manual claims', () => {
    expect(
      isDisplayedProductTagLink('grossesse-compatible', 'avoid', 'algo-derm', 'Aqua, Retinol')
    ).toBe(true)
    expect(
      isDisplayedProductTagLink('peau-sensible', 'avoid', 'cross-signal', 'Aqua, Retinol')
    ).toBe(true)
    expect(
      isDisplayedProductTagLink('sans-allergenes-parfumants', 'primary', 'manual', 'Aqua, Parfum')
    ).toBe(true)
  })
})
