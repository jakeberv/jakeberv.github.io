import assert from "node:assert/strict";
import { open, readFile } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { publicationLinks, publicationTargets } from "../publication-links.mjs";
import { parse } from "yaml";
import { collectionEntries, siteDate } from "../site-routes.mjs";

const root = fileURLToPath(new URL("../../", import.meta.url));
const workTypes = {
  article: "ScholarlyArticle", preprint: "ScholarlyArticle", chapter: "Chapter",
  thesis: "Thesis", software: "CreativeWork",
};
const clean = name => name.replace(/\*\.?/g, "").trim();
const doiHost = /^(?:dx\.)?doi\.org$/i;

export function validateSource(p) {
  for (const key of ["title", "venue", "type"]) assert.ok(p[key]?.trim(), "missing " + key);
  assert.ok(Object.hasOwn(workTypes, p.type), "unexpected publication type");
  assert.ok(Array.isArray(p.authors) && p.authors.length, "missing authors");
  for (const author of p.authors) {
    assert.ok(typeof author === "string" && author.trim() && !/[*<>†‡]/.test(author) && !/^et al\.?$/i.test(clean(author)),
      "authors must contain complete names, not placeholders");
  }
  for (const key of ["organization_authors", "student_authors", "equal_contrib", "corresponding_author"]) {
    if (p[key] === undefined) continue;
    assert.ok(Array.isArray(p[key]) && new Set(p[key]).size === p[key].length && p[key].every(a => p.authors.includes(a)), key + " must match authors");
  }
  if (p.equal_contrib?.length) assert.ok(p.equal_contrib.length >= 2, "equal contribution requires a group");
  if (p.shared_first !== undefined) {
    assert.equal(typeof p.shared_first, "boolean");
    if (p.shared_first) {
      assert.ok(p.equal_contrib?.length >= 2, "shared first authorship needs equal contributors");
      assert.deepEqual(p.equal_contrib, p.authors.slice(0, p.equal_contrib.length), "shared first authors must lead the byline");
    }
  }
  if (p.authors_display_limit !== undefined) {
    assert.ok(Number.isInteger(p.authors_display_limit) && p.authors_display_limit > 0, "invalid authors_display_limit");
  }
  if (p.citation_date !== undefined) {
    assert.match(p.citation_date, /^\d{4}(-\d\d-\d\d)?$/, "invalid citation_date");
    assert.ok(Number.isFinite(Date.parse(p.citation_date)) &&
      new Date(p.citation_date).toISOString().startsWith(p.citation_date), "invalid citation_date");
  }
  for (const key of ["volume", "issue", "first_page", "last_page", "article_number", "book_title"]) {
    if (p[key] !== undefined) assert.ok(typeof p[key] === "string" && p[key].trim(), "invalid " + key);
  }
  assert.equal(Boolean(p.first_page), Boolean(p.last_page), "incomplete page range");
  assert.ok(!(p.first_page && p.article_number), "choose a page range or an article number");
  if (p.doi !== undefined) assert.match(p.doi, /^10\.\d{4,9}\/\S+$/, "invalid DOI");
  if (p.doi && p.link && doiHost.test(new URL(p.link).hostname)) {
    assert.equal(decodeURIComponent(new URL(p.link).pathname.slice(1)).toLowerCase(),
      p.doi.toLowerCase(), "link must match DOI");
  }
  if (p.accepted_venue) {
    assert.equal(p.type, "preprint", "remove in-press status when recording the published version");
    assert.match(p.status_source || "", /^https:\/\//, "in-press status requires a source");
  }
  if (p.issue_date) assert.match(p.issue_date, /^\d{4}-(0[1-9]|1[0-2])$/);
  if (p.resources !== undefined) {
    assert.ok(Array.isArray(p.resources), "expected a resource list");
    for (const { kind, label, url } of p.resources) {
      assert.ok(["data", "code", "software", "supplement", "figures", "archive", "link"].includes(kind), "invalid resource kind");
      assert.ok(label?.trim(), "missing resource label");
      assert.equal(new URL(url).protocol, "https:", "use HTTPS for external resources");
    }
  }
  if (p.paperurl !== undefined) {
    const pdf = new URL(p.paperurl, "https://local.invalid/");
    assert.ok(!doiHost.test(pdf.hostname) && p.paperurl !== p.link &&
      (/^\/(?!\/)/.test(p.paperurl) || /^https?:\/\//.test(p.paperurl)) &&
      (/\.pdf$/i.test(pdf.pathname) || /\/doi\/pdf\//i.test(pdf.pathname) || /\/download$/i.test(pdf.pathname)),
      "paperurl must point to a PDF, not a landing page");
  }
}

function decode(text) {
  return text.replace(/&(amp|lt|gt|quot|apos|#\d+|#x[\da-f]+);/gi, (_, entity) => {
    if (entity.startsWith("#")) return String.fromCodePoint(Number(entity.slice(1).replace(/^x/i, "0x")));
    return { amp: "&", lt: "<", gt: ">", quot: '"', apos: "'" }[entity.toLowerCase()];
  });
}

// Compare the actual head with the source byline, including order and repeated tags.
export function validatePage(p, html, base) {
  const head = html.split("</head>")[0];
  const tags = new Map();
  for (const [, key, value] of head.matchAll(/<meta (?:name|property|data-pagefind-meta)="([^"]+)" content="([^"]*)"/g)) {
    if (!tags.has(key)) tags.set(key, []);
    tags.get(key).push(decode(value));
  }
  function check(key, value) {
    assert.deepEqual(tags.get(key) || [], value === undefined ? [] : [value], key);
  }
  const description = tags.get("description")?.[0];
  assert.ok(description?.trim(), "missing publication description");
  for (const key of ["description", "og:description", "twitter:description"]) check(key, description);
  if (p.search !== false && p.search_description == null) check("description[content]", description);
  const title = p.title.replace(/<[^>]*>/g, "").replace(/\s+/g, " ").trim();
  const url = base + p.permalink;
  const date = p.citation_date || p.date;
  const pdf = p.paperurl?.startsWith("/") ? base + p.paperurl : p.paperurl;
  const names = p.authors.map(clean);
  assert.deepEqual(tags.get("citation_author"), names, "citation_author order");
  check("citation_title", title);
  check("citation_abstract_html_url", url);
  check("citation_publication_date", date.replaceAll("-", "/"));
  check("citation_pdf_url", pdf);
  check("citation_journal_title", p.type === "article" ? p.venue : undefined);
  check("citation_dissertation_institution", p.type === "thesis" ? p.venue : undefined);
  check("citation_inbook_title", p.book_title);
  for (const field of ["doi", "volume", "issue", "article_number", "first_page", "last_page"]) {
    check("citation_" + field.replace("_page", "page"), p[field]);
  }
  const works = Array.from(head.matchAll(/<script type="application\/ld\+json">([\s\S]*?)<\/script>/g),
    match => JSON.parse(match[1])).filter(item => Object.values(workTypes).includes(item["@type"]));
  assert.equal(works.length, 1, "expected a single publication JSON-LD object");
  const [work] = works;
  assert.equal(work["@type"], workTypes[p.type]);
  assert.equal(work.name, title);
  assert.equal(work.datePublished, date);
  assert.equal(work.url, url);
  assert.equal(work.identifier?.value, p.doi);
  assert.equal(work.encoding?.contentUrl, pdf);
  assert.equal(work.pageStart, p.first_page);
  assert.equal(work.pageEnd, p.last_page);
  assert.equal(work.pagination, p.article_number);
  assert.deepEqual(work.author, names.map((name, i) => ({
    "@type": p.organization_authors?.includes(p.authors[i]) ? "Organization" : "Person", name,
  })), "JSON-LD byline");
  if (p.type === "article" || p.type === "chapter") {
    let container = work.isPartOf;
    for (const [field, key] of [["issue", "issueNumber"], ["volume", "volumeNumber"]]) {
      if (!p[field]) continue;
      assert.equal(container[key], p[field]);
      container = container.isPartOf;
    }
    assert.equal(container.name, p.book_title || p.venue);
  }
}

export function validateCardActions(card, glyphs) {
  const primary = card.match(/<div class="pub-actions-primary">([\s\S]*?)<\/div>/)?.[1] ?? "";
  const more = card.match(/<details class="pub-more">([\s\S]*?)<\/details>/)?.[1];
  const links = card.match(/<a class="pub-action"[^>]*>[\s\S]*?<\/a>/g) ?? [];
  const visible = primary.match(/class="pub-action"/g)?.length ?? 0;
  const extra = links.length - visible;
  assert.match(primary, /download="[^"]+\.bib"/, "missing visible BibTeX download");
  assert.equal(visible, Math.min(4, links.length), "incorrect visible resource count");
  assert.equal(more !== undefined, extra > 0, "unexpected resource disclosure");
  if (more) {
    const count = more.match(/<summary>\s*<span aria-hidden="true">(\d+)<\/span>/)?.[1];
    assert.equal(Number(count), extra, "incorrect additional resource count");
    assert.equal(more.match(/class="pub-action"/g)?.length, extra, "missing resources in disclosure");
  }
  const used = new Set();
  for (const link of links) {
    const label = link.match(/<span class="sr-only">([^<]+)<\/span>/)?.[1];
    assert.ok(label?.trim(), "missing resource description");
    const [, family, icon] = link.match(/<i class="(fa-solid|fa-brands) (fa-[\w-]+) /) ?? [];
    assert.ok(glyphs.has(icon), "missing resource icon " + icon);
    const key = family + glyphs.get(icon);
    assert.ok(!used.has(key), "duplicate resource icon for " + label);
    used.add(key);
  }
}

function validateDisplay(p, html, card, glyphs) {
  assert.ok(card, "missing publication card");
  validateCardActions(card, glyphs);
  assert.equal(html.match(/class="publication-citation"/g)?.length, 1, "expected one citation");
  assert.equal(html.match(/Recommended citation/gi)?.length, 1, "duplicate citation in body");
  const byline = html.match(/<div class="publication-detail">([\s\S]*?)<nav/)[1];
  for (const role of ["student_authors", "equal_contrib", "corresponding_author"]) {
    for (const name of p[role] || []) assert.ok(decode(byline).includes(name), "missing credit for " + name);
  }
  const actions = html.match(/<nav class="publication-actions"[^>]*>([\s\S]*?)<\/nav>/)[1];
  const targets = [...actions.matchAll(/href="([^"]+)"/g)].map(match => decode(match[1]));
  assert.equal(new Set(targets).size, targets.length, "duplicate resource link");
  for (const url of publicationTargets(p)) {
    assert.ok(targets.includes(url), "missing resource " + url);
    assert.equal(card.split('href="' + url + '"').length - 1, 1, "expected one card link to " + url);
  }
  if (!p.bibtexurl && !p.bibtex_url) {
    const bib = targets.find(url => url.startsWith("data:application/x-bibtex"));
    assert.ok(bib && card.includes(bib), "missing BibTeX download");
    const entry = decodeURIComponent(bib.slice(bib.indexOf(",") + 1));
    assert.ok(entry.includes("year = {" + (p.citation_date || p.date).slice(0, 4) + "}"));
    assert.equal(entry.match(/  author = \{(.+)\},/)[1].split(" and ").length, p.authors.length);
  }
}

export async function validateLocalPdf(directory, url) {
  const file = await open(path.join(directory, new URL(url, "https://local.invalid").pathname), "r");
  try {
    const { buffer } = await file.read(Buffer.alloc(5));
    assert.equal(buffer.toString(), "%PDF-", "invalid local PDF");
  } finally {
    await file.close();
  }
}

export async function validateBuiltPublications({ siteDirectory = path.join(root, "_site") } = {}) {
  const config = parse(await readFile(path.join(root, "_config.yml"), "utf8"));
  const base = config.url + (config.baseurl || "");
  const date = process.env.SITE_DATE || siteDate();
  const entries = collectionEntries(root, "_publications", date);
  const { issues, links } = publicationLinks(root, date, entries);
  assert.deepEqual(issues, [], "publication relationships");
  const index = decode(await readFile(path.join(siteDirectory, "publications/index.html"), "utf8"));
  // Different Font Awesome class names can map to the same character.
  const css = await readFile(path.join(siteDirectory, "assets/css/fontawesome.css"), "utf8");
  const glyphs = new Map(Array.from(css.matchAll(/\.(fa-[\w-]+)\s*\{\s*--fa:\s*"([^"]+)"/g),
    match => [match[1], match[2]]));
  const cards = index.match(/<article class="pub-entry[\s\S]*?<\/article>/g) || [];
  let count = 0;
  for (const { metadata, eligible, route, source } of entries) {
    if (!eligible) continue;
    try {
      validateSource(metadata);
      const html = await readFile(path.join(siteDirectory, route), "utf8");
      validatePage(metadata, html, base);
      const card = cards.find(item => item.includes('href="' + base + metadata.permalink + '"') ||
        item.includes('href="' + metadata.permalink + '"'));
      validateDisplay(metadata, html, card, glyphs);
      for (const url of links.get(metadata.permalink)) {
        const referrer = await readFile(path.join(siteDirectory, url.split("#")[0], "index.html"), "utf8");
        assert.ok(html.includes('href="' + url + '"') && referrer.includes('href="' + metadata.permalink + '"'),
          "missing reciprocal link with " + url);
      }
      if (metadata.paperurl?.startsWith("/")) await validateLocalPdf(siteDirectory, metadata.paperurl);
      count++;
    } catch (error) {
      throw new Error(source + ": " + error.message, { cause: error });
    }
  }
  return count;
}
