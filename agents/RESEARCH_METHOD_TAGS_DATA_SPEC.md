# Research Method Tags Data Spec

Canonical file: `_data/research_method_tags.yml`

## Purpose
- Define a single source of truth for:
  - method families
  - detailed method tags
  - display-group subsets for UI contexts
  - software-to-tag crosswalks

## Top-level schema (current)
- `version` (integer)
- `canonical_name` (string)
- `description` (string)
- `last_updated` (date string)
- `registry_rules` (object)
- `method_family_order` (array of method-family IDs)
- `method_families` (array of objects)
- `tags` (array of objects)
- `display_groups` (object)
- `quick_tag_sets` (object)
- `software_to_tag_map` (object)

## Method family object
- `id` (string, stable key)
- `label` (string)
- `short_label` (string)
- `description` (string)
- `example_tags` (array of tag IDs)
- `requires_any_tags` (array of tag IDs; optional soft constraint used by validator warnings)

## Tag object
- `id` (string, stable key)
- `label` (string)
- `method_family` (method-family ID)
- `scope` (enum from registry rules)
- `analysis_type` (enum from registry rules)
- `data_modalities` (array of strings)
- `aliases` (array of strings)
- `keywords` (array of strings)
- `priority` (`core` | `supporting` | `emerging`)
- `requires_any` (array of tag IDs; optional soft co-tag constraint used by validator warnings)
- `usage_notes` (string; optional assignment guidance)

## Publication-level linkage location
Paper linkage is stored in publication front matter, not in this taxonomy file.

Recommended fields in `_publications/*.md`:
- `method_families` (array of method-family IDs)
- `method_tags` (array of tag IDs)
- `method_tag_confidence` (`high` | `medium` | `low`, optional)

Use `genome_environment_association` for explicit tests of relationships between genomic variants and environmental predictors. Assign `population_structure_admixture` and `ordination_pca` independently when the study reports these analyses. Environmental PCA alone does not establish that genomic structure was examined with PCA.

## Maintenance rules
- Keep IDs stable; treat renames as migrations.
- If adding/removing method families or tags, update:
  - `method_family_order`
  - any affected `display_groups`
  - `quick_tag_sets` if relevant
  - `software_to_tag_map` if tool coverage changes
- If paper-linkage mappings change, update publication front matter in `_publications/*.md`.
- Validator behavior:
  - no deprecated alias fallback; publication front matter must use canonical method IDs
  - unknown IDs, family mismatches, missing co-tag constraints, and orphan method families are hard failures

## Evidence for publication tags

Classify analyses performed in the paper, including consortium analyses. The tags describe the publication as a whole. They do not assign individual author contributions. Check the methods and supporting material before assigning a tag from a keyword, cited work or reused dataset. Keep editorial confidence separate from automated validation.

| Example | Evidence and scope |
| --- | --- |
| Feo and Pegan | The *BEAST species tree and LAMARC theta estimates support coalescent inference. Neutrality simulations alone would be insufficient. Pegan estimates relative branching times in Coevol and compares regressions by AICc. |
| Fecchio and Probst | Phylogenetic random effects support hierarchical modeling. Fecchio models spatial infection patterns. Probst fits mixed models with MCMCglmm. |
| Hughes, Berv 2024 and Strauch | Distinguish substrate reconstructions, shifts in life-history optima and the tempo of jaw transitions from tests of diversification rates. |
| Weeks 2025 | Withholding observations tests multivariate imputation accuracy. Benchmarking image measurements against manual measurements is separate from power analysis. |
| Balakrishnan and Formenti | RAD-seq diversity comparisons and PSMC demographic reconstructions support population-genomics coverage. Formenti also reconstructs ancestral states and uses phylogenetic mixed models. |

Regenerate the summaries with `npm run build:publication-stats` and check the topic and method registries after curation. Keep derived counts out of templates.
