# Content authoring generators

The supported generators turn validated CSV or TSV metadata into reviewable Jekyll collection documents. They support Python 3.10 or newer using only the standard library; no exact Python patch version or Python packages are required. They work from any current directory and never write into a collection implicitly. Publication checks also use the repository's supported Node 24 runtime to invoke the canonical taxonomy validators.

## Safe workflow

Validate an input without persistent output:

```bash
python3 markdown_generator/publications.py check /path/to/publications.csv
python3 markdown_generator/talks.py check /path/to/talks.tsv
```

Generate into an explicit staging directory:

```bash
python3 markdown_generator/publications.py generate /path/to/publications.csv --output-dir /tmp/publications-review
python3 markdown_generator/talks.py generate /path/to/talks.tsv --output-dir /tmp/talks-review
```

Existing target files are refused as a group. Add `--overwrite` only after reviewing the staged output. Non-overwrite publication uses an atomic no-clobber operation, including if a target appears after preflight. Overwrite mode atomically replaces generated target names, preserves an existing file's permissions, and does not delete unrelated or stale files.

Exit status `0` means validation or generation succeeded, `2` identifies input, schema, taxonomy, or collision errors, and `1` identifies filesystem or runtime failures.

## Publication schema

CSV and TSV headers may appear in any order. The required columns are:

```text
pub_date,title,venue,url_slug,type,tags,authors,abstract,method_families,method_tags,method_tag_confidence
```

Optional columns are:

```text
excerpt,paper_url,link,slides_url,bibtex_url,doi,github,featured,student_authors,equal_contrib,shared_first,corresponding_author,organization_authors,category,citation_date,volume,issue,first_page,last_page,article_number,book_title,publisher,editors,version
```

Use an exact `YYYY-MM-DD` for `pub_date` and slugs containing only letters, digits, `_`, and `-`. Separate authors, editors, author role lists, tags, method families and method tags with `|`. Use the exact author names in role lists. Set `shared_first` to `true` only when `equal_contrib` lists at least two leading authors in byline order and the paper credits shared first authorship. Leave it blank or use `false` for ordinary equal contribution. `featured` accepts only `true` or `false` and defaults to `false`. `category` defaults to `manuscripts`.

The snake-case input fields `slides_url` and `bibtex_url` render as `slidesurl` and `bibtexurl` in generated front matter, matching the supported AcademicPages publication action contract.

Publication checks stage the rendered Markdown temporarily and run the repository's canonical publication and research-method validators. A successful check therefore means the generated records satisfy the same taxonomy policies enforced during deployment.

### Migrating a citation column

Keep the original spreadsheet as a reference. Work on a copy. Both commands stop before writing if a `citation` cell still contains text. The generator identifies the affected rows and leaves the original wording available for manual review.

1. Keep the site release date in `pub_date`. If the bibliographic date differs, put its year or full ISO date in `citation_date`.
2. Copy the volume and issue into separate columns. Supply either `first_page` and `last_page` together or `article_number`. Format columns as text to preserve leading zeroes and letter prefixes.
3. Chapters require `book_title`. Include the issuing `publisher` for a complete BibTeX entry. For example, enter `Pittman, M.|Xu, X.` in `editors`. Use `version` for a cited software release.
4. Check the authors, title, venue and DOI against the original. Clear the migrated `citation` cells or remove the column. Run `check`, generate into a staging directory and compare the result with the original before replacing any files.

## Talk schema

Required columns are `title`, `url_slug`, and `date`. Optional columns are `type`, `venue`, `location`, `talk_url`, and `description`. The type defaults to `Talk`.

This generator creates optional `_talks` collection documents for `/talks-archive/`. It does not read or modify `_data/talks.yml`, which remains the manually curated source for the visible `/talks/` page.

## Legacy tools

The notebooks, spreadsheet, sample inputs, and `pubsFromBib.py` remain in the repository for historical reference but are not supported generator interfaces. They may require third-party packages and are excluded from the deployed Pages artifact.

Run `npm run check:generators` to exercise the supported command-line contract.
