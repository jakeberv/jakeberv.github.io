# Publications metadata spec & template (backwards-compatible)

This file documents the **recommended front-matter schema** for publication pages in this site, while preserving **maximum backwards compatibility** with the existing rendering pipeline (`site.publications` and the include that renders each entry).

## Why this exists
- Keep old publications rendering **unchanged**
- Add structured fields that enable future features (filters, “featured” lists, consistent formatting, better cards) without breaking old entries

## Current data flow (what the site already uses)
Your publications index page groups and renders items from the `publications` collection:

- The publications list page iterates over `site.publications`, sorts by `date`, and groups by year.
- Each item is rendered by an include that expects these fields when present:
  - `title` (required)
  - `date` (required; also used for year grouping)
  - `doi` (optional but preferred; drives DOI text/link and Altmetric badge)
  - `link` (optional; used as fallback external link, and DOI fallback source when it is a `doi.org` URL)
  - `paperurl` (optional; PDF icon in list/card contexts, and compact `PDF` text link in single-page citation header contexts)
  - `free_access_url` (optional; free-to-read publisher or SharedIt link rendered separately from the PDF action)
  - `code` (optional; code icon)
  - `github` (optional; GitHub icon)
  - `authors` with optional contribution markers in `student_authors` and `equal_contrib`
  - `type`, `tags` (topic line, with duplicate `type` values removed from displayed tags)
  - `abstract` (optional; displayed in a collapsible `<details>` block)

The list and detail view share the byline and action includes. Both read the original publication fields.

---

## Required fields (new and existing files)
These should always be present for consistent site behavior:

- `title` *(string)*
- `collection: publications` *(string; required for the collection)*
- `permalink` *(string; stable URL for the paper page)*
- `date` *(YYYY-MM-DD)*
- `venue` *(string, journal or outlet name)*
- `type` *(one of `article`, `preprint`, `chapter`, `software` or `thesis`)*
- `authors` *(ordered list of names for public records)*

Optional fields include editors, version, award, abstract_label and resource_labels.

---

If a public URL changes, list previous publication paths such as `/publication/old_ID`, without a trailing slash in `redirect_from` on the destination record. The build generates HTML aliases only when the record is eligible. Keep aliases out of Pagefind and the sitemap. Route checks reject collisions even for future releases.

## Citation metadata and descriptions

Publication pages use `_includes/publication-metadata.html` to emit Highwire citation tags and Schema.org JSON-LD. The ordered `authors` list supplies one tag and one structured entry per author. Mark group names in `organization_authors` using the exact same spelling. Contribution asterisks belong only in the visible byline.

- `date` controls site release and sorting. Set `citation_date` to a quoted year or ISO date when the bibliographic date differs. Keep existing permalinks.
- Jekyll normally omits the date prefix from Atom entry IDs. If another record shares the same filename suffix, set a unique, stable `slug` on the newer record while preserving its permalink.
- Store the entire ordered byline, including consortium names. For very large collaborations, `authors_display_limit` sets the number of names shown before “et al.” on the list. It does not shorten citation metadata.
- Journal articles can carry `volume`, `issue`, and either `first_page` and `last_page` or `article_number`. Store these as strings to retain letters and zeroes. Chapters use `book_title`, `publisher` for the BibTeX entry and optional ordered `editors`. A thesis uses `venue` as its institution.
- The [CSV and TSV generator](../markdown_generator/readme.md#migrating-a-citation-column) accepts these fields, `citation_date` and `version`. It splits editors on `|` and requires a book title for chapter imports. Both check and generate reject nonempty legacy `citation` cells before any output, including in overwrite mode. Transfer details to structured fields in a working copy and verify them against the original before removing the legacy text.
- Use `link` for the record or publisher, `paperurl` for a PDF endpoint and `free_access_url` for an alternative reading link. Omit unavailable fields.
- `_includes/publication-description.html` uses a curated description or excerpt, then a plain-text preview of the first 32 words of the abstract, then the title. Open Graph, Twitter and Pagefind share this fallback. `search_description` can override Pagefind separately.

### Optional Crossref audit

Run `npm run audit:publications` to check public records or `npm run audit:publications -- 10.1111/2041-210x.70442` for one DOI. Use `npm run --silent audit:publications -- --json` for structured results. The command uses DataCite when Crossref returns a 404. Prefer structured family and given names for people and retain organization names. Compare venue and locators from the published container when present. Keep the repository publisher separate from the venue. All modes are read-only. The online audit runs independently of PR checks, builds and deployment.

The monthly and manually dispatched **Audit Publications** workflow runs `npm run --silent audit:publications -- --maintenance --summary`. The job summary separates incomplete checks from suggested edits. Review possible publication matches, version and bibliographic changes, and potentially broken links before editing the site. No finding changes a record automatically.

The summary counts restricted links without listing them. It omits missing DOIs for software and chapters, standalone news items, venue differences limited to an omitted subtitle, and differences between a site release date and an online date. An explicit full `citation_date` is compared with the registry date. Use the full JSON report to inspect these details.

Review `proposed` fields against the published paper. The audit checks DOI and normalized title before suggesting volume, issue, pages or article number. It compares ordered surnames and first initials, venue, release dates and print years. Verify changed names and contribution marks manually. Online and issue dates may legitimately differ. When an issue date is recorded, compare the print date against that assignment. Missing DOIs and discrepancies are review items. Source validation errors and failures of the main metadata requests return a nonzero exit status.

For a wider review run `npm run audit:publications -- --maintenance`. Add a DOI to limit requests to one public paper. A filtered summary omits collection-wide relationship issues. The full `--maintenance --json` output contains collection `issues`, unmatched publication news in `unmatched`, a `linkSummary` and a `reports` array. Single-DOI and standard JSON reports remain arrays.

- Review missing relationships and corresponding author credits. An unmatched news item can be a standalone report.
- Check registry preprint relations and inspect journal candidates for preprints. For non-software records without a DOI, check title candidates too. The search requires a matching first surname and substantial title overlap, so renamed papers may be missed. Verify before replacing a preprint or adding a DOI.
- Review the current CRAN Task View version separately from the cited historical version.
The maintenance command summarizes links and prints individual URLs only for potentially broken links. Resource findings are advisory.

| Link status | Interpretation |
| --- | --- |
| `verified` | Local file checks passed, the destination responded successfully, or Crossref or DataCite confirmed the exact DOI. The `registryOnly` count is a subset of verified links. |
| `restricted` | The server limited access or required a browser or download screen, and no matching DOI record independently verified that URL. |
| `potentially-broken` | A file is missing or invalid, an HTTP 404 or 410 was returned even for a registered DOI, or an inconclusive external request still failed after one retry without registry confirmation. Inspect the destination manually. |

Use `npm run --silent audit:publications -- --maintenance --json` to inspect each link’s direct `access`, attempt count, HTTP response, reason and registry evidence when available. A registry can verify only a DOI URL. Test PDF links separately for a PDF signature. Neither check establishes reuse rights.

### Offline checks

`npm test` checks public source records and exercises the audit with fixtures. After the production build, `npm run check:integrations:built` checks every eligible page against its front matter, verifies shared descriptions, compares the citation tags and JSON-LD, and reads the signature of each local PDF in the built site. Both use the same `SITE_DATE` cutoff as the route manifest. External PDF checks cover URL format only. Confirm publisher access when curating the record.

## Additional fields

### Identity & classification
- `tags` *(list of topical slugs from `_data/publication_tags.yml`; do not repeat `type` or venue/platform labels)*
- `featured` *(boolean; for homepage/featured sections later)*

### Research method linkage (required for new publications, recommended for legacy backfill)
- Source of truth for method IDs: `_data/research_method_tags.yml`
- `method_families` *(list of `method_families[].id` values)*
- `method_tags` *(list of `tags[].id` values)*
- Optional curation metadata:
  - `method_tag_confidence` *(string; e.g., `high`, `medium`, `low`)*
- Keep method-linkage fields additive; do not remove legacy `tags` (publication-topics) fields.
- Strict validation:
  - No deprecated-alias fallback; `method_tags` and `method_families` must use canonical IDs.
  - Taxonomy constraints (family/tag alignment, co-tag requirements, and orphan family checks) are hard failures.
- Validate with:
  - `./scripts/validate_publication_method_tags.sh`
  - Default policy mode fails untagged publications with `date >= 2026-02-19`
  - Strict all-untagged mode: `./scripts/validate_publication_method_tags.sh --fail-on-untagged`
  - Temporary migration bypass: `./scripts/validate_publication_method_tags.sh --allow-untagged`
- Coverage report:
  - `./scripts/report_publication_method_coverage.sh`
  - JSON output: `./scripts/report_publication_method_coverage.sh --json`

### Canonical publication tags
- Source of truth: `_data/publication_tags.yml`
- `type` must use one of `type_values` in `_data/publication_tags.yml`
- `tags` must use `slug` values in `_data/publication_tags.yml`
- Keep `type` and `tags` semantically separate:
  - `type`: publication format (`article`, `preprint`, `chapter`, `thesis`, `software`)
  - `tags`: topical descriptors (for example `birds`, `phylogenomics`, `macroevolution`)
- Validate with:
  - `./scripts/validate_publication_tags.sh`

### DOI / identifiers
- `doi` *(string; bare DOI, e.g. `10.1016/j.ympev.2014.09.001`)*  
  Keep `link` as the DOI URL for backwards compatibility:
  - `link: https://doi.org/<doi>`
- Renderer fallback: if `doi` is missing and `link` points to `doi.org`, DOI is inferred from `link` for DOI display and Altmetric.
- Optional identifiers (use when available):
  - `pmid`, `pmcid`, `arxiv`, `isbn`

### Authors (structured)
- `authors` *(list of strings, in display order; no HTML)*  
- Optional:
  - `student_authors` *(list of author strings; subset of `authors` to mark advisee/student contributors without HTML color tags)*
  - `equal_contrib` *(list of at least two author strings)*
  - `corresponding_author` *(ordered list of names, including all confirmed contacts)*
  - `shared_first` *(boolean, only for confirmed shared first authorship among the leading equal contributors)*

Rendering note:
- New list renderers can annotate `student_authors` with `†` and `equal_contrib` with `*`, while preserving `citation` fallback for legacy entries.
- `student_authors` and `equal_contrib` entries should exactly match values in `authors` (including punctuation) so annotations resolve correctly.

### Abstract (structured)
- `abstract` *(YAML block scalar; preferred so the publications list can show it)*

### Additional links (optional)
- `free_access_url`
- `data_url`
- `supplement_url`
- `slides_url`
- `video_url`
- `project_url`

---

## Backwards compatibility notes (important)
### 1) One source for citation and display

The annotated byline and the plain recommended citation serve different purposes. Render the byline with advisee, contribution and correspondence notes. Keep those annotations out of citations and exports. Shortened consortium bylines retain the group and a full author list. Derive BibTeX from the complete byline, including corporate authors. The permalink supplies the key. A supplied BibTeX URL takes precedence. The legacy citation column is accepted by the spreadsheet importer and is no longer required or copied to the body.

### 2) Keep `doi` + `link` compatibility for DOI/Altmetric and external-link rendering
The current include resolves DOI in this order:
- `post.doi` (preferred)
- derived from `post.link` only when `link` is a `doi.org` URL

If DOI resolves, the list renders the DOI link beside the venue and an Altmetric badge. The DOI action appears only on the detail page.
If DOI does not resolve but `link` exists, the list renders a generic external link.

**Recommendation:**  
- Store `doi` as bare DOI string (future-friendly)
- Store `link` as `https://doi.org/<doi>` for backwards compatibility

### 3) Keep `paperurl`, `code`, `github`
Even if you add `pdf`, `repo`, etc., keep the legacy keys for existing templates.

### 4) PDF availability

Keep stable publisher links for published PDFs and preserve authorized local files. Review rights and version before adding a local copy.

### 5) Keep free-access links distinct from the PDF action
- Use `free_access_url` for a publisher-provided free-to-read or SharedIt link.
- `paperurl` remains the PDF-labelled action; when both fields are present, the renderer shows separate `PDF` and `Free access` links.

### 6) Body content

The layout prints the front matter abstract once. Use abstract_label for a summary and reserve the Markdown body for additional material.

---

## File naming convention (recommended)
Use:
- `YYYY-MM-DD-ShortKey.md`

Keep `permalink` stable. If you change filenames later, keep permalinks unchanged to avoid breaking links.

---

## Copy/paste template (new publication)

Replace placeholders in ALL CAPS.

```yaml
---
title: "FULL PAPER TITLE"
collection: publications
permalink: /publication/YYYY-MM-DD-SLUG
date: YYYY-MM-DD
venue: "JOURNAL / OUTLET"

# Backwards-compatible links (keep these)
link: "https://doi.org/DOI_GOES_HERE"            # external link; used by icons + altmetric
paperurl: "/files/pdf/papers/FILE.pdf"  # preferred PDF mirror
free_access_url: ""                              # optional publisher/SharedIt free-access link

# Optional legacy icons (keep if used)
code: "URL_TO_CODE_OR_REPO"
github: "URL_TO_GITHUB_REPO"


# New structured fields (recommended)
doi: "DOI_GOES_HERE"                             # bare DOI string
type: article                                    # article | preprint | chapter | software | thesis
tags: [TAG1, TAG2]                               # avoid repeating `type` in tags
featured: false

# Required for new entries: method linkage to canonical method taxonomy
method_families: [phylogenetic_inference]        # IDs from _data/research_method_tags.yml method_families[].id
method_tags: [maximum_likelihood_phylogenetics]  # IDs from _data/research_method_tags.yml tags[].id
method_tag_confidence: medium                    # optional curation confidence

authors:
  - "LAST, F. M."
  - "LAST, F. M."
student_authors: []                              # optional subset of authors to highlight as student advisees
equal_contrib: []                                # optional
corresponding_author: []                         # optional

abstract: |
  Paste abstract here as plain text.
  Use a YAML block scalar so it can be shown in the publications list.

# Optional extras
data_url: ""
supplement_url: ""
slides_url: ""
video_url: ""
project_url: ""
---
```

### Body content (optional)
Leave empty when there is no extra commentary. Do not repeat the citation, resource actions or abstract.

---

## Legacy list example
The list renderer accepts this older format. Add a type, full authors and taxonomy fields before publishing. Use an explicit bare DOI for citation tags and the audit.

```yaml
---
title: "TITLE"
collection: publications
permalink: /publication/YYYY-MM-DD-SLUG
date: YYYY-MM-DD
venue: "OUTLET"
link: "https://doi.org/DOI"
paperurl: "/files/pdf/papers/FILE.pdf"
citation: "..."
---
```


### Authorship evidence

Store unmarked names in published order. Contribution lists use exact matches and can overlap. The CSV and TSV importer accepts `shared_first` as a boolean. When true, `equal_contrib` must contain at least two leading authors in byline order. Use the paper’s byline and contact notes, and keep advisee designations curated by the site owner. The Prum and Hughes papers retain their existing shared-first labels. Berv & Field and Balakrishnan report equal contribution. Keep consortium names intact in `organization_authors` and retain the complete byline even when the index shortens it. An omitted role means unrecorded.

### Resource actions and publication status

Use the existing single fields for primary links. Use `resource_labels` to customize a primary label. Add further destinations to `resources`, an ordered list of objects with `kind`, `label` and an HTTPS `url`. Supported kinds are `data`, `code`, `software`, `supplement`, `figures`, `archive` and `link`. Use `figures` for a separate figure collection. Distinguish reused software or input data from outputs. Both views use the shared action include and the rendered contract rejects duplicate destinations.

Choose distinct icons in `_data/publication_actions.yml`. A field's optional `description` supplies a longer accessible name on cards. A paper's custom label takes precedence. Keep full labels on detail pages and use separate icons for earlier preprints and BibTeX downloads.

On the publications index, link the title to the detail page once. Show the first three available resources in field order, followed by the BibTeX icon. Put any remaining icons on a second row inside a native disclosure with the hidden count. Keep this disclosure independent of the abstract. Detail pages show all resources without the disclosure.

Keep the card controls icon-only by default. Hover or keyboard focus reveals their accessible names and Escape dismisses the hint. On narrow or touch screens the information button toggles descriptions for that paper without intercepting a link tap. Preserve native link titles as a fallback when scripting is disabled.

The rendered publication check verifies the visible citation, disclosure count, descriptions and icons. It compares the compiled Font Awesome characters within each card so that aliases for the same symbol cannot silently reintroduce identical icons.

A preprint may have an accepted_venue and a public status_source. Retain the preprint DOI, title and date until the journal record is verified. Remove the in-press fields at that point. The optional issue_date (YYYY-MM) records print assignment independently of release and citation dates. For bifrost the Crossref citation uses 2026 and the issue is January 2027.

Keep historical PDF addresses stable. The superseded Berv 2022, bifrost, Thomas and Weeks preprints remain accessible at their existing paths. Direct the main PDF action to the selected version and keep free-reading links separate.

### Related work

Store related_publications as a list of exact canonical publication permalinks on each referring news or research record. Both directions render from these references only when released. A publication can also specify software_id (a card anchor on /software/) and software_role. Use preprint_doi on a journal article or chapter for a verified earlier version. A chapter without a DOI keeps its published landing page as the primary link. Publication DOIs and their aliases must be unique. The built metadata check verifies reciprocal links. Links within authored prose may still cite a specific external edition.
