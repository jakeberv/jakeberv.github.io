# Pages spec template

This template defines the recommended schema and conventions for files in `_pages/`.

## Why this exists

- Keep page-level behavior consistent across layouts and navigation.
- Reduce front matter drift between pages.
- Make bot-generated page edits predictable.

## Canonical Front Matter

### Required fields

- `permalink` (string)
- `title` (string)

### Common optional fields

- `layout` (string; if omitted, site defaults apply from `_config.yml`)
- `author_profile` (boolean)
- `excerpt` (string)
- `header` (object; e.g., `og_image`, `overlay_image`, `overlay_filter`)
- `redirect_from` (list)
- `read_more` (string; e.g., `enabled`)
- `published` (boolean)
- `modified` (date)
- `sitemap` (boolean)

## Layout patterns in this repo

- `archive`: list and section pages (examples: news, publications, research, talks archive)
- `about`: homepage/about presentation
- `single`: content pages with standard article wrapper
- `talk`: talk-detail style page when needed

Use an existing layout pattern unless there is an explicit reason to add a new one.
If `layout` is omitted, Jekyll defaults in `_config.yml` currently apply `layout: single` for pages.

## Public profile and lab

- Store public appointments in `_data/appointments.yml` in activation order. Keep the first entry undated. Use a quoted ISO calendar date for each later `effective_date`. It controls the website switch independently of `display_start` and `display_dates`.
- Each entry supplies institution, title, location, email and a plain-text description. The sidebar prefers `short_name`. Keep the portrait, personal bio and social links in `_config.yml`. Page-specific authors retain their own details.
- `_data/lab.yml` supplies the public name, host appointment key, recruitment flag and opportunity list. The homepage invites applicants before and after launch while recruiting is enabled. The contact link, sidebar and terms page use the active email.
- On January 4, 2027 the Charlotte profile replaces Michigan. Background lists the department link and college, moves the Schmidt fellowship into the timeline and uses the unmodified [official primary mark](https://ucomm.charlotte.edu/the-charlotte-brand/downloadable-assets/logo/) on white with clear space. Keep past scholarship and news intact.
- When adding another institution, review the appointment wording, logo, affiliation list, lab host and timeline in `_pages/background.md` and `_pages/about.md`. Only store information intended for public release, including in future entries.

## Permalink conventions

- Keep permalinks stable once published.
- Use trailing slash style for section pages where established (`/research/`, `/publications/`).
- For root page, use `/`.

## Navigation integration notes

- Main nav is defined in `_data/navigation.yml`.
- When adding a page intended for nav, add or update the corresponding navigation entry.
- For non-nav utility pages, keep them discoverable via internal links.

## Copy/paste starter template

```yaml
---
layout: archive
permalink: /example/
title: "Example"
author_profile: true
header:
  og_image: "research/example.jpg"
redirect_from:
  - /example.html
---
Page content goes here.
```

## Validation checklist

- Required fields are present and valid.
- Permalink does not conflict with an existing page.
- If `layout` is set, it matches page intent.
- If `layout` is omitted, default page layout behavior in `_config.yml` is intended.
- Any nav-intended page is reflected in `_data/navigation.yml`.
- Embedded iframes use responsive width behavior (`width:100%`, `max-width:100%`) rather than fixed-width attributes that can cause mobile overflow.
- Links and media paths resolve.
