import assert from "node:assert/strict";
import { open, readFile } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";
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

export async function validateBuiltPublications({ siteDirectory = path.join(root, "_site") } = {}) {
  const config = parse(await readFile(path.join(root, "_config.yml"), "utf8"));
  const base = config.url + (config.baseurl || "");
  const entries = collectionEntries(root, "_publications", process.env.SITE_DATE || siteDate());
  let count = 0;
  for (const { metadata, eligible, route, source } of entries) {
    if (!eligible) continue;
    try {
      validateSource(metadata);
      validatePage(metadata, await readFile(path.join(siteDirectory, route), "utf8"), base);
      if (metadata.paperurl?.startsWith("/")) {
        const file = await open(path.join(siteDirectory, new URL(metadata.paperurl, base).pathname), "r");
        try {
          const { buffer } = await file.read(Buffer.alloc(5));
          assert.equal(buffer.toString(), "%PDF-", "invalid local PDF");
        } finally {
          await file.close();
        }
      }
      count++;
    } catch (error) {
      throw new Error(source + ": " + error.message, { cause: error });
    }
  }
  return count;
}
