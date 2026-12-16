import assert from "node:assert/strict";
import test from "node:test";
import { compareRecord, dataCiteRecord, linkStatus } from "../audit-publications.mjs";
import { collectionEntries, siteDate } from "../site-routes.mjs";
import { validateCardActions, validatePage, validateSource } from "./publication-metadata.mjs";

const base = "https://example.org";
const paper = {
  title: "Birds & flight", type: "article", venue: "Journal", date: "2025-11-01",
  authors: ["García, A.", "Bird Group"], organization_authors: ["Bird Group"],
  citation_date: "2026", doi: "10.1234/abc", link: "https://doi.org/10.1234/abc",
  permalink: "/publication/birds", paperurl: "/files/birds.pdf",
};
const record = {
  DOI: "10.1234/ABC", title: ["<i>Birds</i> &amp; flight"], volume: "1",
  author: [{ given: "Alicia", family: "García" }, { name: "Bird Group" }],
  "published-print": { "date-parts": [[2026, 1]] },
  "published-online": { "date-parts": [[2025, 11, 1]] },
};

test("public bylines and locators satisfy the metadata contract", () => {
  const entries = collectionEntries(".", "_publications", process.env.SITE_DATE || siteDate());
  for (const { metadata, eligible, file } of entries) {
    if (eligible) assert.doesNotThrow(() => validateSource(metadata), file);
  }
});

test("publication cards reserve a visible citation and count only additional resources", () => {
  const glyphs = new Map(["pdf", "database", "github", "quote", "paperclip"].map(icon => ["fa-" + icon, icon]));
  const link = (name, label = name) => `<a class="pub-action" title="${label}"${name === 'quote' ? ' download="paper.bib"' : ''}>
    <i class="fa-solid fa-${name} fa-fw"></i><span class="sr-only">${label}</span></a>`;
  const primary = '<div class="pub-actions-primary">' + ["pdf", "github", "database", "quote"].map(name => link(name)).join("") + '</div>';
  const more = '<details class="pub-more"><summary><span aria-hidden="true">1</span></summary>' +
    '<div class="pub-actions-extra">' + link("paperclip") + '</div></details>';
  validateCardActions(primary, glyphs);
  validateCardActions(primary + more, glyphs);
  assert.throws(() => validateCardActions(primary + more.replace(">1<", ">2<"), glyphs), /resource count/);
  assert.throws(() => validateCardActions(primary.replace("download=", "name="), glyphs), /BibTeX/);
  assert.throws(() => validateCardActions(primary.replace(">pdf<", "><"), glyphs), /description/);
  // Font Awesome aliases can have different names but render the same glyph.
  glyphs.set("fa-paperclip", "quote");
  assert.throws(() => validateCardActions(primary + more, glyphs), /duplicate resource icon/);
});

test("source checks reject truncated bylines, invalid overrides and conflicting locators", () => {
  validateSource(paper);
  validateSource({ ...paper, doi: undefined }); // Older entries may have only the DOI link.
  for (const change of [
    { authors: ["Doe, A.*"] }, { corresponding_author: ["Unknown"] }, { shared_first: true },
    { equal_contrib: ["García, A."] }, { authors: ["et al."] }, { authors: [] }, { organization_authors: ["Unknown"] },
    { authors_display_limit: -1 }, { citation_date: "2025-02-29" }, { first_page: "1" },
    { article_number: "e100", first_page: "1", last_page: "2" },
    { link: "https://doi.org/10.1234/def" }, { paperurl: paper.link },
    { paperurl: "https://example.org/articles/birds" },
  ]) assert.throws(() => validateSource({ ...paper, ...change }));
  validateSource({ ...paper, paperurl: "https://example.org/doi/pdf/10.1234/abc" });
});

test("registry evidence can verify a blocked DOI while a missing destination still needs review", () => {
  assert.equal(linkStatus("restricted", "Crossref"), "verified");
  assert.equal(linkStatus("inconclusive", "DataCite"), "verified");
  assert.equal(linkStatus("missing", "Crossref"), "potentially-broken");
  assert.equal(linkStatus("restricted"), "restricted");
  assert.equal(linkStatus("inconclusive"), "potentially-broken");
});

test("Crossref proposals are gated by DOI and title, and preserve online and issue dates", () => {
  assert.throws(() => compareRecord(paper, { ...record, DOI: "10.1234/other" }), /different DOI/);
  const mismatch = compareRecord(paper, { ...record, title: ["Another paper"] });
  assert.deepEqual(mismatch.proposed, {});
  assert.deepEqual(mismatch.review, ["title mismatch"]);
  const result = compareRecord(paper, { ...record, page: "12–23.e2" });
  assert.deepEqual(result.review, []);
  assert.deepEqual(result.proposed, { volume: "1", first_page: "12", last_page: "23.e2" });
  const assigned = { ...paper, citation_date: undefined, issue_date: "2026-01" };
  assert.deepEqual(compareRecord(assigned, record).review, []);
  assert.deepEqual(compareRecord({ ...assigned, issue_date: "2026-02" }, record).review, ["issue date differs"]);
  const changed = compareRecord({ ...paper, citation_date: undefined },
    { ...record, author: record.author.toReversed(), page: "101", "article-number": "101" });
  assert.deepEqual(changed.proposed, { volume: "1", article_number: "101" });
  assert.deepEqual(changed.review, ["author count, order or name", "issue year differs from citation year"]);
});

test("DataCite uses structured names and publication details separately from the repository", () => {
  const work = dataCiteRecord({
    doi: paper.doi, titles: [{ title: paper.title }], publisher: "Repository",
    creators: [{ name: "Alicia García", familyName: "García", givenName: "Alicia" },
      { name: "Bird Group", nameType: "Organizational" }],
    relatedItems: [{ relationType: "IsPublishedIn", titles: [{ title: "Journal" }],
      volume: "2", issue: "01", firstPage: "1", lastPage: "24" }],
  });
  const result = compareRecord(paper, work);
  assert.deepEqual(result.review, []);
  assert.equal(result.venue, paper.venue);
  assert.deepEqual(result.proposed, { volume: "2", issue: "01", first_page: "1", last_page: "24" });
});

test("rendered metadata preserves escaped text, author order, group identity and citation year", () => {
  const work = {
    "@type": "ScholarlyArticle", name: paper.title, datePublished: paper.citation_date,
    author: [{ "@type": "Person", name: "García, A." }, { "@type": "Organization", name: "Bird Group" }],
    url: base + paper.permalink, identifier: { value: paper.doi },
    encoding: { contentUrl: base + paper.paperurl }, isPartOf: { name: paper.venue },
  };
  const html = [
    '<meta name="description" content="Summary">',
    '<meta name="twitter:description" content="Summary">',
    '<meta property="og:description" content="Summary">',
    '<meta data-pagefind-meta="description[content]" content="Summary">',
    '<meta name="citation_title" content="Birds &amp; flight">',
    '<meta name="citation_author" content="García, A.">',
    '<meta name="citation_author" content="Bird Group">',
    '<meta name="citation_publication_date" content="2026">',
    '<meta name="citation_journal_title" content="Journal">',
    '<meta name="citation_doi" content="10.1234/abc">',
    '<meta name="citation_pdf_url" content="https://example.org/files/birds.pdf">',
    '<meta name="citation_abstract_html_url" content="https://example.org/publication/birds">',
    '<script type="application/ld+json">' + JSON.stringify(work) + '</script></head>',
  ].join("\n");
  validatePage(paper, html, base);
  for (const [from, to] of [
    ["García, A.", "Bird Group"], ["Organization", "Person"], ["2026", "2025"],
    ["citation_doi", "missing"], ["Summary", "Other"], ["birds.pdf", "other.pdf"],
  ]) assert.throws(() => validatePage(paper, html.replace(from, to), base));
});

test("a student can share first authorship and be a corresponding author", () => {
  const { metadata: m } = collectionEntries(".", "_publications", siteDate())
    .find(p => p.metadata.doi === "10.1002/ece3.8114");
  assert.ok(m.shared_first);
  assert.deepEqual(m.equal_contrib, ["Hughes, J. J.", "Berv, J. S."]);
  assert.deepEqual(m.student_authors, ["Hughes, J. J."]);
  assert.deepEqual(m.corresponding_author, ["Hughes, J. J.", "Field, D. J."]);
});
