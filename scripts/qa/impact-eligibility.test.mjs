import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { mkdirSync, mkdtempSync, readFileSync, readdirSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import test from "node:test";
import { fileURLToPath } from "node:url";

const builder = fileURLToPath(new URL("../build-impact-dashboard-data.py", import.meta.url));

function fixture(t) {
  const root = mkdtempSync(path.join(tmpdir(), "impact-"));
  t.after(() => rmSync(root, { recursive: true, force: true }));
  for (const dir of ["_publications", "_data", "data/altmetric/raw"]) {
    mkdirSync(path.join(root, dir), { recursive: true });
  }
  const write = (file, value) => writeFileSync(path.join(root, file), value);
  const read = file => JSON.parse(readFileSync(path.join(root, "out", file), "utf8"));
  const paper = (id, title, fields) => write(`_publications/${id}.md`,
    `---\npermalink: /publication/${id}\ntitle: "${title}"\ndoi: 10.1234/${id}\n${fields}\n---\n`);
  const csv = (id, doi, title) => write(`data/altmetric/raw/${id}.csv`,
    "DOI,Research Output Title,Mention Type,Mention Date,Mention URL\n" +
    `${doi},${title},News story,2026-01-01,https://example.com/${id}\n`);
  write("_data/map_data.json", "[]");
  write("_data/scholar_metrics.json", "{}");
  paper("open", "Public study", "date: 2025-01-01");
  paper("draft", "Hidden study", "date: 2025-01-01\npublished: false # awaiting acceptance");
  paper("later", "Upcoming study", "date: '2026-05-01' # Chicago date");
  function build(date = "2026-04-30") {
    execFileSync("python3", [builder, "--repo-root", root, "--out-dir", path.join(root, "out")],
      { env: { ...process.env, SITE_DATE: date }, stdio: "pipe" });
    return read("impact_dashboard.json");
  }
  return { root, write, read, paper, csv, build };
}

test("impact uses the same YAML flags and inclusive publication dates as Jekyll", t => {
  const { build } = fixture(t);
  assert.equal(build().metrics.md_publications_total, 1);
  assert.deepEqual(build("2026-05-01").canonical_publications.map(p => p.canonical_title),
    ["Public study", "Upcoming study"]);
});

test("withheld DOIs and title aliases stay out of mentions, reconciliation and every export", t => {
  const { root, csv, build } = fixture(t);
  csv("open", "10.1234/open", "Public study");
  csv("draft", "https://doi.org/10.1234/DRAFT", "Alternate hidden title");
  csv("later", "10.1234/later", "Alternate upcoming title");
  csv("alias", "10.1234/preprint", "Upcoming study!");
  csv("external", "10.1234/external", "Independent record");
  const result = build();
  assert.equal(result.metrics.altmetric_mentions_total, 2);
  assert.equal(result.metrics.canonical_publications_total, 2);
  assert.deepEqual(result.mentions.map(m => m.source_file), ["external.csv", "open.csv"]);
  for (const file of readdirSync(path.join(root, "out"), { recursive: true })) {
    if (/\.(csv|json)$/.test(file)) {
      assert.doesNotMatch(readFileSync(path.join(root, "out", file), "utf8"), /hidden|upcoming|10\.1234\/(draft|later|preprint)/i, file);
    }
  }
  assert.equal(build("2026-05-01").metrics.altmetric_mentions_total, 4);
});

test("mixed Altmetric exports cannot bypass filtering via the first row", t => {
  const { write, build } = fixture(t);
  write("data/altmetric/raw/mixed.csv",
    "DOI,Research Output Title\n10.1234/open,Public study\n10.1234/draft,Hidden study\n");
  assert.throws(() => build(), /mixed.csv: expected one research output/);
});

test("Scholar filters before matching and reconciliation while preserving profile totals", t => {
  const { write, read, build } = fixture(t);
  write("_data/scholar_metrics.json", JSON.stringify({ citations: 99, publications: [
    { title: "Public study", citations: 5 },
    { title: "Public study", url: "https://doi.org/10.1234/LATER", citations: 70 },
    { title: "Hidden study", citations: 3 },
    { title: "Hidden study–CORRIGENDUM", citations: 0 },
    { title: "Correction to: Upcoming study", citations: 1 },
    { title: "Upcoming study", citations: 7 },
    { title: "Editorial for a journal", doi: "10.1234/draft", citations: 1 },
    { title: "Unrelated research", citations: 13 },
  ] }));
  const result = build();
  assert.equal(result.metrics.scholar_total_citations, 99);
  assert.equal(result.canonical_publications.find(p => p.canonical_title === "Public study").scholar_citations, 5);
  const report = read("impact_reconciliation.json");
  assert.deepEqual(report.scholar_unmatched.map(p => p.title), ["Unrelated research"]);
  assert.deepEqual(report.scholar_ignored_non_research, []);
});

test("Scholar review reports stay out of reconciliation until the reviewed paper is public", t => {
  const { paper, write, read, build } = fixture(t);
  const title = "Rates of change in time and space";
  paper("reviewed", title, "date: 2026-05-01");
  const reports = [
    { title: "Peer review report for: " + title, citations: 0, url: "https://example.org/review" },
    { title: "Peer Review Report For: " + title + " [version 1; peer review: 1 approved]", citations: 1,
      url: "https://example.org/versioned" },
  ];
  const unrelated = { title: "Peer review report for: A separate subject", citations: 0 };
  write("_data/scholar_metrics.json", JSON.stringify({ publications: [...reports, unrelated] }));
  build();
  const before = read("impact_reconciliation.json");
  assert.deepEqual(before.scholar_ignored_non_research.map(p => p.title), [unrelated.title]);
  assert.deepEqual(before.scholar_unmatched, []);
  assert.doesNotMatch(JSON.stringify(before), /example\.org|Rates of change/);
  build("2026-05-01");
  assert.deepEqual(read("impact_reconciliation.json").scholar_ignored_non_research.map(p => p.title),
    [...reports, unrelated].map(p => p.title));
});

test("Scholar checks withheld matches before classifying low-citation corrections", t => {
  const { paper, write, read, build } = fixture(t);
  paper("corrected", "Rates of change in time and space", "date: 2026-01-01\npublished: false");
  write("_data/scholar_metrics.json", JSON.stringify({ publications: [
    { title: "Corrigendum: Rates of change in time and space (2026)", citations: 0, url: "https://example.org/correction" },
    { title: "Erratum: Rates of change in time and space revisited", citations: 1, url: "https://example.org/erratum" },
    { title: "Correction to: Hidden study (2025)", citations: 0, url: "https://example.org/short" },
    { title: "Correction to: Public study", citations: 1 },
  ] }));
  build();
  const report = read("impact_reconciliation.json");
  assert.deepEqual(report.scholar_ignored_non_research.map(p => p.title), ["Correction to: Public study"]);
  assert.deepEqual(report.scholar_unmatched, []);
  assert.doesNotMatch(JSON.stringify(report), /example\.org|Rates of change|Hidden study/);
});

test("year-stamped correction suffixes are filtered from Scholar and Altmetric", t => {
  const { paper, csv, write, read, build } = fixture(t);
  paper("dated", "Annual survey (2024)", "date: 2027-01-01");
  const withheld = [
    "Hidden study–CORRIGENDUM (2026)",
    "Hidden study — Erratum (2025)",
    "Upcoming study: Correction (2026)",
    "Annual survey (2024)–CORRIGENDUM (2026)",
  ];
  write("_data/scholar_metrics.json", JSON.stringify({
    publications: withheld.map(title => ({ title, citations: 0 })),
  }));
  withheld.forEach((title, i) => csv("notice" + i, "10.1234/notice" + i, title));
  csv("public", "10.1234/independent", "Public study–CORRIGENDUM (2026)");
  csv("ordinary", "10.1234/other", "Hidden study (2026)");
  const dashboard = build();
  const report = read("impact_reconciliation.json");
  assert.deepEqual(report.scholar_unmatched, []);
  assert.deepEqual(report.scholar_ignored_non_research, []);
  assert.deepEqual(dashboard.mentions.map(m => m.source_file), ["ordinary.csv", "public.csv"]);
  assert.deepEqual(report.tracked_dois, ["10.1234/independent", "10.1234/other"]);
});

test("trailing punctuation after a notice year cannot expose withheld titles or URLs", t => {
  const { write, read, csv, build } = fixture(t);
  const notices = [
    "Hidden study–CORRIGENDUM (2026).",
    "Correction to: Hidden study (2026).",
    "Upcoming study — Erratum (2026)…",
    "Hidden study: Correction (2026).”",
  ];
  write("_data/scholar_metrics.json", JSON.stringify({
    publications: notices.map((title, i) => ({ title, citations: 0, url: "https://example.org/private/" + i })),
  }));
  notices.forEach((title, i) => csv("private" + i, "10.1234/private" + i, title));
  csv("ordinary", "10.1234/ordinary", "Hidden study (2026).");
  csv("public", "10.1234/public", "Public study–CORRIGENDUM (2026).");
  csv("other", "10.1234/other", "Hidden study–CORRIGENDUM (2026). Additional research");
  const dashboard = build();
  const report = read("impact_reconciliation.json");
  assert.deepEqual(report.scholar_unmatched, []);
  assert.deepEqual(report.scholar_ignored_non_research, []);
  assert.doesNotMatch(JSON.stringify(report), /private/);
  assert.deepEqual(dashboard.mentions.map(m => m.source_file), ["ordinary.csv", "other.csv", "public.csv"]);
  assert.equal(dashboard.mentions.at(-1).title, "Public study–CORRIGENDUM (2026).");
});

test("a fuzzy Scholar match cannot reappear in reconciliation when withheld", t => {
  const { paper, write, read, build } = fixture(t);
  paper("variant", "Rates of change in time and space", "date: 2026-05-01");
  write("_data/scholar_metrics.json", JSON.stringify({ publications: [
    { title: "Supplementary code for: Rates of change in time and space", citations: 1 },
  ] }));
  build();
  assert.deepEqual(read("impact_reconciliation.json").scholar_unmatched, []);
  const released = build("2026-05-01");
  assert.equal(released.canonical_publications.find(p => p.canonical_doi === "10.1234/variant").scholar_citations, 1);
});

test("a published preprint remains eligible while a same-title journal version is withheld", t => {
  const { paper, csv, build } = fixture(t);
  paper("journal", "Public study", "date: 2027-01-01");
  csv("open", "10.1234/open", "Public study");
  csv("journal", "10.1234/journal", "Public study");
  const result = build();
  assert.deepEqual(result.mentions.map(m => m.doi), ["10.1234/open"]);
  assert.equal(result.canonical_publications[0].source_dois, "10.1234/open");
});

test("offline reach uses saved ranks and only the current eligible mentions and IDs", t => {
  const { root, write, read, csv, build } = fixture(t);
  csv("open", "10.1234/open", "Public study");
  csv("later", "10.1234/later", "Upcoming study");
  const current = build();
  const save = (name, data) => write(name + ".json", JSON.stringify(data));
  save("reach_metadata", { source: { list_id: "current" }, time_adjusted: { granularity: "quarter" } });
  save("outlet_reach", [{ matched_domain: "example.com", tranco_rank: 100 }]);
  save("tranco_snapshots_used", [{
    period_key: "2026-Q1", status: "ok", tranco_list_id: "past", tranco_list_created_on: "2026-01-01",
  }]);
  save("time_adjusted_mentions_reach", [{
    tranco_list_id: "past", matched_domain: "example.com", tranco_rank_at_date: 200,
    mention_id: "later__1", canonical_publication_id: "stale", canonical_publication_title: "Upcoming study",
  }]);
  const reach = fileURLToPath(new URL("../build-impact-reach-data.py", import.meta.url));
  execFileSync("python3", [reach, "--snapshot-dir", root, "--input-json",
    path.join(root, "out/exports/news_mentions_clean.json"), "--out-dir", path.join(root, "out/reach")]);
  const rows = read("reach/time_adjusted_mentions_reach.json");
  assert.equal(rows.length, 1);
  assert.equal(rows[0].canonical_publication_id, current.mentions[0].canonical_publication_id);
  assert.equal(rows[0].canonical_publication_title, "Public study");
  assert.equal(rows[0].tranco_rank_at_date, 200);
  assert.equal(read("reach/outlet_reach.json")[0].tranco_rank, 100);
  assert.equal(read("reach/reach_metadata.json").coverage.mentions_total, 1);
  assert.doesNotMatch(readFileSync(path.join(root, "out/reach/time_adjusted_mentions_reach.csv"), "utf8"), /stale|Upcoming/);
});

test("a renamed preprint follows the journal record across its release date", t => {
  const { paper, csv, build } = fixture(t);
  paper("later", "Final title", "date: 2026-05-01\npreprint_doi: 10.64898/example");
  csv("preprint", "10.64898/example", "Earlier title");
  assert.equal(build().mentions.length, 0);
  const released = build("2026-05-01");
  assert.equal(released.mentions.length, 1);
  assert.equal(released.mentions[0].canonical_publication_title, "Final title");
  assert.equal(released.canonical_publications.length, 2);
});
