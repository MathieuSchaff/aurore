# Architecture Decision Records

Canonical ADRs for Aurore. This directory is tracked in git.

## Index

| # | Title | Status | Date |
|---|-------|--------|------|
| [0001](./0001-auto-tag-passes-return-self-tagged-proposals.md) | Auto-tag passes return self-tagged proposals | accepted | 2026-05-19 |
| [0003](./0003-backup-encryption-asymmetric-gpg.md) | Backup encryption: asymmetric GPG | accepted | 2026-05-19 |
| [0004](./0004-formula-passes-re-emit-algo-derm-slugs.md) | Formula passes re-emit algo-derm slugs | accepted | 2026-05-24 |
| [0005](./0005-public-reviews-opt-in-attributable-ratings.md) | Public reviews: opt-in, attributable ratings | accepted | 2026-05-27 |
| [0006](./0006-contributor-gains-content-moderation.md) | Contributor gains content moderation | accepted | 2026-05-30 |
| [0007](./0007-error-handling-strategy.md) | Hybrid error handling strategy | accepted | 2026-06-02 |
| [0008](./0008-role-demotion-enforced-fresh-at-gates.md) | Role demotion enforced fresh at gates | superseded-by-0018 | 2026-06-02 |
| [0009](./0009-signup-enumeration-safe.md) | Signup is enumeration-safe: neutral response, truth only by email | accepted | 2026-06-17 |
| [0010](./0010-forgot-password-enumeration-safe.md) | Forgot-password is enumeration-safe: neutral request, reset only by email | accepted | 2026-06-17 |
| [0011](./0011-home-is-dual-audience.md) | Home (`/`) is dual-audience: never redirect authenticated users away | accepted | 2026-06-25 |
| [0012](./0012-discoverability-opt-in-decoupled.md) | Profile discoverability is opt-in matching consent, decoupled from display | accepted | 2026-06-25 |
| [0013](./0013-reactions-signed-counterless.md) | Reactions are signed and counterless: a list of who, never a tally | accepted | 2026-06-25 |
| [0014](./0014-role-at-dose-narrow-name-gate-override.md) | roleAtDose is a narrow name-gate override for cap-marginal AHA | accepted | 2026-07-02 |
| [0015](./0015-db-snapshots-plain-git-no-lfs.md) | DB snapshots are plain-text git blobs, not LFS | accepted | 2026-07-22 |
| [0016](./0016-tag-reconciliation-stays-per-kernel.md) | Tag reconciliation stays per-kernel; no shared policy module | accepted | 2026-07-23 |
| [0017](./0017-claim-tags-are-internal-only.md) | Claim-worded tags stay internal-only: computed, audited, never displayed | accepted | 2026-08-12 |
| [0018](./0018-fresh-role-sourced-once-per-request.md) | The fresh DB role is sourced once per request in `withRlsContext` | accepted | 2026-08-17 |
| [0019](./0019-boot-capsule-consumed-once.md) | The server hands identity over in a capsule consumed once | accepted | 2026-08-26 |
| [0020](./0020-session-cookie-reaches-ssr-read-only.md) | The session cookie reaches the server render, and it only ever reads | accepted | 2026-08-27 |
| [0021](./0021-keep-marked-anonymous-queries-during-pending-adoption.md) | Keep marked anonymous viewer queries during pending session adoption | accepted | 2026-08-28 |
| [0022](./0022-refuse-internal-targets-before-fetching-stored-image-urls.md) | Refuse internal targets before fetching a stored image URL | accepted | 2026-08-30 |
| [0023](./0023-dose-cuts-are-asymmetric-in-the-formula-reading.md) | Dose cuts are asymmetric: loose to add a positive line, strict to drop a risk line | proposed | 2026-09-01 |
| [0024](./0024-keep-personal-data-access-during-suspension.md) | Keep personal data access during suspension | accepted | 2026-09-15 |
| [0025](./0025-remove-ingredient-pairs-from-comparisons.md) | Remove ingredient pairs from comparisons | accepted | 2026-10-28 |
| [0026](./0026-resolve-comparison-actives-from-inci-identities.md) | Resolve comparison actives from INCI identities | accepted | 2026-10-28 |
| [0027](./0027-show-named-formula-facts-in-comparisons.md) | Show named formula facts in comparisons | accepted | 2026-10-28 |
| [0028](./0028-separate-ingredient-names-from-inci-labels.md) | Separate ingredient names from INCI labels | accepted | 2026-10-28 |
| [0029](./0029-withhold-inferred-absences-on-damaged-inci.md) | Withhold inferred absences on damaged INCI | accepted | 2026-10-29 |
| [0030](./0030-separate-manufacturer-positioning-from-inferred-suitability.md) | Present calculated sensitive-skin signals with explicit provenance | accepted | 2026-10-29 |
| [0031](./0031-scope-intake-tag-write-privileges.md) | Scope intake tag write privileges to computed rows | accepted | 2026-11-03 |
| [0032](./0032-hide-automatic-occlusion-tags.md) | Visibilité du tag « Occlusif » | accepted | 2026-11-21 |

No **0002**: *AutoTag skip events ride trackError as transport* (accepted 2026-05-19) was deleted
along with the errors feature it named when the observability stack (Grafana, OTel, Faro) replaced
it. The decision still holds, its transport no longer exists: skips leave as a structured
`logger.warn` from `backend/src/features/auto-tagging/write.ts`, keyed on `AUTOTAG_SKIP_EVENT_KIND`.

**0019** replaced an earlier draft at the same number before it was published; the ADR lists that
draft as its option C and says which part of it survived.

Next available: **0033**. Name: `NNNN-short-imperative-verb-phrase.md`.

## Template

```markdown
---
date: YYYY-MM-DD
accepted: YYYY-MM-DD
---

# Short imperative title

One paragraph: what the decision is and its scope.

## Why

Context that made this decision hard. Trade-offs that mattered.

## Decision

What is decided. Numbered points when several rules ship together.

## Considered options

- **A. Option name**: description. Rejected: reason.
- **B. Option name**: **Chosen.** Reason.

## Consequences

What changes. Positive and negative effects. Follow-on decisions.
```

The ADR status lives only in this index. `accepted` records the acceptance date once one exists;
omit it beforehand, and never add a `status:` key.

## When to write an ADR

Write when:
- Decision is cross-cutting (multiple packages or features)
- It changes an existing convention held by real code
- A future contributor would independently question the choice
- A fix lands the option an existing ADR records as rejected. Supersede that ADR in the same batch:
  an ADR that describes the opposite of the code is worse than no ADR, since it reads as the rule

Skip for: local implementation choices, routine CRUD, cosmetic decisions, single-file concerns.
