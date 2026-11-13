import { describe, expect, it } from 'bun:test'

import { findOcclusionInputIssue } from '../lib/occlusion-input-quality'

describe('occlusion formula boundaries', () => {
  it.each([
    'Active Cream Aqua, Squalane, Glycerin, Limonene Barrier Cream Aqua, Niacinamide, Ac',
    'First Serum: Water, Glycerin. Second Serum: Water, Squalane',
    'Crème active : Eau, Glycerin ; Crème barrière : Eau, Squalane',
    'Aloe: Water, Glycerin, Squalane. Pomegranate: Water, Glycerin, Squalane',
    'Acai Berry: Water, Glycerin, Sodium Hyaluronate Green Tea: Water, Squalane',
    'Variant 1: Aqua (Water), Glycerin; Variant 2: Aqua (Water), Squalane',
    'Active Cream Aqua, Glycerin, Aloe: Water, Squalane',
  ])('flags multiple named formulas without relying on a product identity: %s', (inci) => {
    expect(findOcclusionInputIssue(inci)).toBe('multiple-formulas')
  })

  it.each([
    'Aqua, GLYCERIN-ASCORBYL GLUCOSIDE BUTYROSPERMUM PARKII (SHEA) BUTTER',
    'Aqua, GLYCERYL STEARATE DIISOSTEARYL MALATE, Squalane',
    'Aqua, Glycerin-Squalane-Panthenol',
    'Aqua, caprylic/capric triglyceride betaine',
    'Aqua, Ceramide Ns Ceramide Eop',
    'Aqua, PEG-100 STEARATE-PEG-8',
    'Aqua. GLYCERIN SQUALANE. Tocopherol',
  ])('flags multiple complete ingredient names inside one token: %s', (inci) => {
    expect(findOcclusionInputIssue(inci)).toBe('merged-ingredient-labels')
  })

  it.each([
    'Aqua, d i ca pry ly l e t h er, Squalane',
    'Aqua, d i ca pry l at e, Glycerin. Squalane',
    'Aqua, Butyrospermum Parkii Butter, Extract, Squalane',
    'Aqua, Prunus Armeniaca, Kernel Oil, Squalane',
  ])('retains fragmented names and detached preparations: %s', (inci) => {
    expect(findOcclusionInputIssue(inci)).toBe('fragmented-ingredient-labels')
  })

  it.each([
    null,
    '',
    'Active Cream Aqua, Squalane, Glycerin, Panthenol',
    'Aqua, Rosa Damascena Flower Water, Squalane',
    'Aqua, Glycerin, Ascorbyl Glucoside, Butyrospermum Parkii (Shea) Butter',
    'Aqua, GLYCERYL STEARATE CITRATE, Squalane',
    'Aqua, PEG-100 Stearate, 3-O-Ethyl Ascorbic Acid, C12-15 Alkyl Benzoate',
    'Aqua, Acrylates/C10-30 Alkyl Acrylate Crosspolymer, Squalane',
    'Aqua, Butyrospermum Parkii Butter / Shea Butter, Squalane',
    'Aqua, Butyrospermum Parkii Butter Extract, Butyrospermum Parkii Butter Unsaponifiables',
    'Aqua, Unknown Botanical Preparation, Squalane',
    'Aqua, MARIS SAL/SEA SALT/SEL MARIN',
    'Aqua, CARRAGEENAN / CHONDRUS CRISPUS EXTRACT',
    'Aqua, CANDELILLA CERA / EUPHORBIA CERIFERA (CANDELILLA) WAX / CIRE DE CANDELILLA',
    'Aqua, BUTYROSPERMUM PARKII BUTTER / BUTYROSPERMUM PARKII (SHEA) BUTTER*',
    'Aqua, PEG-8-BEESWAX',
    String.raw`Aqua, PEG-8-BEESWAX\CERA ALBA\CIRE D’ABEILLE`,
    String.raw`Aqua, BEESWAX\CERA ALBA\CIRE D'ABEILLE`,
    'Aqua, SIMMONDSIA CHINENSIS SEED OIL / SIMMONDSIA CHINENSIS (JOJOBA) SEED OIL*',
    'Aqua, MEL/HONEY',
    'Aqua. Glycerin. Squalane.',
    'Aqua, Glycerin, Squalane, Parfum (Fragrance). Tocopherol',
    'Aqua. Glycerin, Squalane. Tocopherol',
    'Aqua, Niacinamide (2.5%), Glycerin, Squalane',
    'Aloe: Water, Glycerin, Squalane',
    'First Cream: Aqua (Water), Glycerin, Squalane',
    'Aqua, Rosa Damascena Flower Water, Hamamelis Virginiana Water',
    'Aqua, Botanical Extract (INCI: Water), Glycerin',
    'Aqua, Botanical (e.g. leaf) Extract, Glycerin, Squalane',
    'Aqua, Botanical (Carrier: Water, Glycerin), Extract Blend (Carrier: Water, Glycerin)',
    'Aqua, Botanical [Carrier: Water, Glycerin], Extract Blend [Carrier: Water, Glycerin]',
  ])('keeps a single formula and valid compound or alias boundaries: %s', (inci) => {
    expect(findOcclusionInputIssue(inci)).toBeUndefined()
  })
})
