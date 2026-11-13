import { normalize, splitINCI } from 'algo-derm'
import { MERGED_EVIDENCE_DB } from 'algo-derm/engine'

import { qualifyInciInput } from '../../../lib/inci-input-quality'

type OcclusionInputIssue =
  | 'multiple-formulas'
  | 'merged-ingredient-labels'
  | 'fragmented-ingredient-labels'
export type OcclusionInputReviewReason = 'inci-occlusion-review' | OcclusionInputIssue

const knownLabels = new Set(
  Object.values(MERGED_EVIDENCE_DB).flatMap((entry) =>
    [entry.inci, ...(entry.aliases ?? []), ...(entry.aliasOverrides ?? [])].map(normalize)
  )
)
const maxLabelLength = Math.max(...Array.from(knownLabels, (label) => label.length))

// Two names glued without a comma, like "GLYCERIN-ASCORBYL GLUCOSIDE BUTYROSPERMUM PARKII BUTTER"
function containsMergedLabels(raw: string): boolean {
  const label = normalize(raw)
  // A known compound takes precedence over a possible split into shorter names
  if (knownLabels.has(label)) return false
  // Translations split by a slash repeat labels without merging ingredient positions
  if (raw.split(/[/\\]/).every((part) => knownLabels.has(normalize(part)))) return false
  return splitsIntoKnownLabels(label)
}

// Cuts at spaces and hyphens, and looks for a way to read every piece as a known name
function splitsIntoKnownLabels(label: string): boolean {
  const cuts = [...label.matchAll(/\s+|(?<=[a-z])-(?=[a-z])/g)]
  const wordStarts = [0, ...cuts.map((cut) => cut.index + cut[0].length)]
  const wordEnds = [...cuts.map((cut) => cut.index), label.length]
  const lastWord = wordEnds.length - 1
  // Words where a known name can start. The loop also visits words added while it runs
  const nameStarts = new Set([0])
  for (const first of nameStarts) {
    for (let last = first; last <= lastWord; last++) {
      if (wordEnds[last] - wordStarts[first] > maxLabelLength) break
      if (!knownLabels.has(label.slice(wordStarts[first], wordEnds[last]))) continue
      if (last === lastWord) return first > 0
      nameStarts.add(last + 1)
    }
  }
  return false
}

// Two products in one list, like "Active Cream Aqua, ... Barrier Cream Aqua, ..."
function hasMultipleFormulas(text: string): boolean {
  const unannotated = text.replace(/\([^)]*\)|\[[^\]]*\]/g, ' ')
  const namedStarts = unannotated.matchAll(
    /\b(?:cream|creme|serum|lotion|gel|balm|baume)(?:\s+[a-z]+){0,2}\s*[:-]?\s*(?:aqua|water|eau)\b/gi
  )
  const labelledStarts = unannotated.matchAll(
    /:\s*(?:aqua|water|eau)\b(?=\s*(?:\([^)]*\)\s*)?[,;.])/gi
  )
  // A named cream with a colon is one formula start, not two
  const starts = new Set(
    [...namedStarts, ...labelledStarts].map((match) => match.index + match[0].length)
  )
  return starts.size > 1
}

// Some lists use a period between two names, like "parfum (fragrance). tocopherol".
// Read it as a comma, but keep decimals, ellipses and periods inside brackets
function splitForOcclusionReview(inci: string): string[] {
  let bracketDepth = 0
  const withCommas = inci.replace(/[()[\].]/g, (character, offset: number) => {
    if (character === '(' || character === '[') bracketDepth++
    else if (character === ')' || character === ']') bracketDepth = Math.max(0, bracketDepth - 1)
    else if (bracketDepth === 0 && isSeparatorPeriod(inci, offset)) return ','
    return character
  })
  return splitINCI(withCommas)
}

function isSeparatorPeriod(text: string, offset: number): boolean {
  return text[offset - 1] !== '.' && !/[.\d]/.test(text[offset + 1] ?? '')
}

// A name cut by the source, like a lone "extract" or "d i ca pry l at e"
function containsFragmentedLabel(token: string): boolean {
  const label = token.trim()
  if (
    /^(?:extract|seed oil|kernel oil|leaf extract|flower extract|unsaponifiables)$/i.test(label)
  ) {
    return true
  }
  if (knownLabels.has(normalize(label)) || !/^[a-z]+(?:\s+[a-z]+)+$/i.test(label)) return false
  const words = label.split(/\s+/)
  return words.length >= 4 && words.filter((word) => word.length === 1).length >= 3
}

export function findOcclusionInputIssue(
  inci: string | null | undefined
): OcclusionInputIssue | undefined {
  if (!inci?.trim()) return undefined
  const text = inci.normalize('NFD').replace(/\p{M}/gu, '')
  if (hasMultipleFormulas(text)) return 'multiple-formulas'
  // Delimiters serve this review only, never a repaired formula or new ingredient ranks
  const tokens = splitForOcclusionReview(inci)
  if (tokens.some(containsFragmentedLabel)) return 'fragmented-ingredient-labels'
  if (tokens.some(containsMergedLabels)) return 'merged-ingredient-labels'
  return undefined
}

export function occlusionInputReviewReasons(
  inci: string | null | undefined
): OcclusionInputReviewReason[] {
  const issue = findOcclusionInputIssue(inci)
  if (issue) return ['inci-occlusion-review', issue]
  if (qualifyInciInput(inci).status !== 'unknown') return ['inci-occlusion-review']
  return []
}
