// Opt-in, read-only. This command is intentionally outside the build.
import { access } from "node:fs/promises";
import path from "node:path";
import { publicationLinks, publicationTargets } from "./publication-links.mjs";
import { validateSource, validateLocalPdf } from "./qa/publication-metadata.mjs";
import { setTimeout as delay } from "node:timers/promises";
import { fileURLToPath } from "node:url";
import { collectionEntries, siteDate } from "./site-routes.mjs";

const root = fileURLToPath(new URL("../", import.meta.url));
const key = value => String(value).replace(/<[^>]*>/g, "").replace(/&amp;/g, "&")
  .normalize("NFKD").toLowerCase().replace(/[^a-z0-9]/g, "");
const authorKey = name => {
  const [family, given = ""] = name.split(",");
  return key(family) + ":" + key(given).slice(0, 1);
};

export function compareRecord(paper, work) {
  if (!work.DOI || work.DOI.toLowerCase() !== paper.doi.toLowerCase()) {
    throw new Error("Registry returned a different DOI");
  }
  const title = work.title?.[0] || "";
  if (!title || key(title) !== key(paper.title)) {
    return { review: ["title mismatch"], title, proposed: {} };
  }

  const review = [];
  const authors = (work.author || []).map(a => a.name || [a.family, a.given].filter(Boolean).join(", "));
  const local = paper.authors || [];
  if (!authors.length || authors.length !== local.length ||
      authors.some((a, i) => authorKey(a) !== authorKey(local[i]))) {
    review.push("author count, order or name");
  }
  const venue = work["container-title"]?.[0];
  if (venue && key(venue) !== key(paper.venue)) review.push("venue");
  const dates = {};
  for (const field of ["published-print", "published-online", "posted"]) {
    const parts = work[field]?.["date-parts"]?.[0];
    if (parts?.length) dates[field] = parts.map(n => String(n).padStart(2, "0")).join("-");
  }
  const citationYear = (paper.citation_date || paper.date).slice(0, 4);
  const print = dates["published-print"];
  if (print && paper.issue_date) {
    if (!print.startsWith(paper.issue_date) && !paper.issue_date.startsWith(print)) review.push("issue date differs");
  } else if (print && !print.startsWith(citationYear)) {
    review.push("issue year differs from citation year");
  }
  const release = dates["published-online"] || dates.posted;
  if (release && !(paper.citation_date?.length === 10 ? paper.citation_date : paper.date).startsWith(release)) review.push("release date differs");

  const proposed = {};
  function suggest(field, value) {
    if (value && String(value) !== String(paper[field] ?? "")) proposed[field] = String(value);
  }
  suggest("volume", work.volume);
  suggest("issue", work.issue);
  const range = work.page?.match(/^([a-z0-9.]+)\s*[-–]\s*([a-z0-9.]+)$/i);
  if (range) {
    suggest("first_page", range[1]);
    suggest("last_page", range[2]);
    if (paper.article_number) review.push("check existing article number");
  } else if (work["article-number"]) {
    suggest("article_number", work["article-number"]);
    if (paper.first_page || paper.last_page) review.push("check existing page range");
  } else if (work.page) review.push("check pagination");
  return { review, proposed, dates, venue, page: work.page, ...(review.includes("author count, order or name") && { authors }) };
}

const headers = { "User-Agent": "jakeberv-publications-audit/1.1 (+https://jakeberv.com/)" };
const doiPath = doi => doi.split("/").map(encodeURIComponent).join("/");

async function registry(url) {
  for (let attempt = 0; ; attempt++) {
    const res = await fetch(url, { signal: AbortSignal.timeout(15000), headers });
    if (res.ok) return res.json();
    await res.body?.cancel();
    if (res.status === 404) return null;
    if ((res.status !== 429 && res.status < 500) || attempt === 2) throw new Error("HTTP " + res.status);
    await delay(1000 * (Number(res.headers.get("retry-after")) || 5 * (attempt + 1)));
  }
}

async function dataCite(doi) {
  const data = await registry("https://api.datacite.org/dois/" + doiPath(doi));
  const item = data?.data?.attributes;
  if (!item) return null;
  if (item.doi?.toLowerCase() !== doi.toLowerCase()) throw new Error("DataCite returned a different DOI");
  return dataCiteRecord(item);
}

export function dataCiteRecord(item) {
  const publication = item.relatedItems?.find(r => r.relationType === "IsPublishedIn");
  const container = item.container || {};
  const first = publication?.firstPage || container.firstPage;
  const last = publication?.lastPage || container.lastPage;
  const venue = publication?.titles?.[0]?.title || container.title;
  const authors = (item.creators || []).map(creator =>
    creator.familyName && creator.nameType !== "Organizational"
      ? { family: creator.familyName, given: creator.givenName }
      : { name: creator.name });
  return {
    registry: "DataCite", DOI: item.doi, title: (item.titles || []).map(t => t.title), author: authors,
    year: item.publicationYear, publisher: item.publisher, type: item.types?.resourceTypeGeneral,
    "container-title": venue ? [venue] : [],
    volume: publication?.volume || container.volume,
    issue: publication?.issue || container.issue,
    page: first && last ? first + "-" + last : undefined,
  };
}

const crossref = "https://api.crossref.org/works/";
async function crossrefWork(doi) {
  const work = (await registry(crossref + doiPath(doi)))?.message;
  if (work && work.DOI?.toLowerCase() !== doi.toLowerCase()) throw new Error("Crossref returned a different DOI");
  return work && { ...work, registry: "Crossref" };
}

async function compareMetadata(paper) {
  if (!paper.doi) return { review: ["no DOI"] };
  const work = await crossrefWork(paper.doi) || await dataCite(paper.doi);
  if (!work) return { review: ["no Crossref or DataCite record"] };
  const result = compareRecord(paper, work);
  result.registry = work.registry;
  if (work.registry === "DataCite" && work.year && String(work.year) !== (paper.citation_date || paper.date).slice(0, 4)) {
    result.review.push("DataCite publication year " + work.year);
  }
  for (const relation of ["is-preprint-of", "has-preprint"]) {
    for (const { id, "id-type": type } of work.relation?.[relation] || []) {
      if (type === "doi" && id.toLowerCase() !== paper.preprint_doi?.toLowerCase()) {
        result.review.push(relation + " " + id);
      }
    }
  }
  return result;
}

// Only suggest alternatives with a matching first author and substantial title overlap.
async function candidates(paper) {
  const surname = paper.authors[0].split(",")[0];
  const query = new URLSearchParams({ "query.title": paper.title, "query.author": surname, rows: "10" });
  if (paper.type === "preprint") query.set("filter", "type:journal-article");
  const result = await registry(crossref + "?" + query);
  const words = title => new Set(title.toLowerCase().match(/\p{L}{4,}/gu) || []);
  const expected = words(paper.title);
  return (result?.message?.items || []).filter(item => {
    if (!item.DOI || item.DOI.toLowerCase() === paper.preprint_doi?.toLowerCase()) return false;
    if (!item.title?.[0] || key(item.author?.[0]?.family) !== key(surname)) return false;
    const actual = words(item.title[0]);
    const common = [...expected].filter(word => actual.has(word)).length;
    return common >= 3 && 2 * common >= Math.max(expected.size, actual.size);
  }).map(item => ({ doi: item.DOI, title: item.title[0], type: item.type, venue: item["container-title"]?.[0] }));
}

async function probe(url, paper) {
  if (url.startsWith("/")) {
    if (url === paper.paperurl) await validateLocalPdf(root, url);
    else await access(path.join(root, new URL(url, "https://local.invalid").pathname));
    return { status: "local" };
  }
  const response = await fetch(url, { headers, signal: AbortSignal.timeout(10000) });
  const http = response.status;
  try {
    if ([404, 410].includes(http)) return { http, status: "missing" };
    if ([401, 403, 429, 451].includes(http)) return { http, status: "restricted" };
    if (http === 202 && response.headers.get("x-amzn-waf-action") === "challenge") {
      return { http, status: "restricted", reason: "browser challenge" };
    }
    if (!response.ok || !response.body) return { http, status: "inconclusive" };
    // Read only a prefix, even when a server sends the full file.
    let prefix = "";
    for await (const chunk of response.body) {
      prefix += Buffer.from(chunk).toString("latin1", 0, 8192 - prefix.length);
      if (prefix.length >= 8192) break;
    }
    if (!prefix) return { http, status: "inconclusive", reason: "empty response" };
    if (/<title[^>]*>\s*(just a moment|attention required|client challenge|access denied|robot check|captcha|checking your browser|preparing to download)/i.test(prefix)) {
      return { http, status: "restricted", reason: "browser or download screen" };
    }
    if (http === 202) return { http, status: "inconclusive", reason: "request still pending" };
    if ((url === paper.paperurl || /\.pdf$/i.test(new URL(url).pathname)) && !prefix.startsWith("%PDF-")) {
      return { http, status: "inconclusive", reason: "no PDF signature" };
    }
    if (url === paper.link && paper.version && paper.venue === "CRAN") {
      const version = prefix.replace(/<[^>]+>/g, " ").match(/Version:\s*(\d{4}-\d\d-\d\d)/i)?.[1];
      return { http, status: "reachable", version };
    }
    return { http, status: "reachable" };
  } finally {
    if (!response.bodyUsed) await response.body?.cancel();
  }
}

// A registry verifies only its own DOI URL. A missing destination still needs review.
export function linkStatus(access, registry) {
  if (access === "missing") return "potentially-broken";
  if (access === "local" || access === "reachable" || registry) return "verified";
  return access === "restricted" ? "restricted" : "potentially-broken";
}

async function inspectLink(url, paper, primaryRegistry) {
  const result = { url };
  if (/^https:\/\/doi\.org\//i.test(url)) {
    try {
      const doi = decodeURIComponent(new URL(url).pathname.slice(1));
      if (doi.toLowerCase() === paper.doi?.toLowerCase()) {
        result.registry = primaryRegistry;
      } else {
        const archive = doi.toLowerCase() !== paper.preprint_doi?.toLowerCase();
        const work = archive ? await dataCite(doi) || await crossrefWork(doi)
          : await crossrefWork(doi) || await dataCite(doi);
        if (work) {
          result.registry = work.registry;
          if (archive) result.archive = { title: work.title?.[0], year: work.year || work.published?.["date-parts"]?.[0]?.[0], type: work.type };
        } else result.registryError = "no Crossref or DataCite record";
      }
    } catch (error) {
      result.registryError = error.message;
    }
  }

  for (let attempt = 1; attempt <= 2; attempt++) {
    let check;
    try {
      check = await probe(url, paper);
    } catch (error) {
      check = { status: error.code === "ENOENT" ? "missing" : "inconclusive", reason: error.message };
    }
    const { status: access, ...details } = check;
    const status = linkStatus(access, result.registry);
    if (attempt === 1 && access === "inconclusive" && !result.registry && !url.startsWith("/")) {
      await delay(1000);
      continue;
    }
    return { ...result, ...details, access, status, attempts: attempt };
  }
}

function linkSummary(reports) {
  const counts = { verified: 0, restricted: 0, "potentially-broken": 0, registryOnly: 0 };
  for (const { links = [] } of reports) {
    for (const link of links) {
      counts[link.status]++;
      if (link.status === "verified" && !["local", "reachable"].includes(link.access)) counts.registryOnly++;
    }
  }
  return counts;
}

// Keep registry text and URLs inside a single Markdown code span.
const code = value => "`" + String(value).replace(/[`\r\n]/g, " ").slice(0, 500) + "`";

export function auditSummary(reports, entries, issues = []) {
  const counts = linkSummary(reports);
  const findings = [];
  const failures = [];
  for (const report of reports) {
    const paper = entries.find(entry => entry.file === report.file).metadata;
    const label = code(report.file);
    if (report.error) failures.push(`- ${label} ${code(report.error)}`);
    for (const item of report.review) {
      // Site release dates can differ from publication dates. Only compare
      // full online dates here when the editor supplied a bibliographic day.
      if (item === "release date differs" && paper.citation_date?.length !== 10) continue;
      if (item === "venue" && key(paper.venue.split(":")[0]) === key(report.venue)) continue;
      if (item === "no DOI" && ["chapter", "software"].includes(paper.type)) continue;
      if (item === "could not read live version" && report.links?.some(l => l.url === paper.link && l.status === "restricted")) continue;
      let detail;
      if (item === "venue") detail = report.venue;
      if (item === "title mismatch") detail = report.title;
      if (item.includes("date differs") || item.startsWith("issue year")) {
        detail = Object.entries(report.dates).map(([name, date]) => name + " " + date).join(", ");
      }
      findings.push(`- ${label} Check ${code(item)}` + (detail ? " " + code(detail) : ""));
    }
    for (const [field, value] of Object.entries(report.proposed || {})) {
      findings.push(`- ${label} Review ${code(field)} — registry lists ${code(value)}`);
    }
    for (const candidate of report.candidates || []) {
      if (report.review.includes("is-preprint-of " + candidate.doi)) continue;
      findings.push(`- ${label} Possible publication ${code(candidate.doi)} ${code(candidate.title)}`);
    }
    for (const link of report.links || []) {
      if (link.status === "potentially-broken") {
        findings.push(`- ${label} Check ${code(link.url)} (${code(link.reason || "HTTP " + link.http)})`);
      }
    }
  }
  if (issues.length) findings.push("- Review publication relationships in the local audit.");
  const lines = ["## Publication audit", "",
    `${reports.length} publication${reports.length === 1 ? "" : "s"} · ${counts.verified} verified (${counts.registryOnly} via registry only) · ${counts.restricted} restricted · ${counts["potentially-broken"]} potentially broken`];
  if (failures.length) lines.push("", "### Incomplete checks", "", ...failures);
  if (findings.length) lines.push("", "### Review", "", ...findings);
  if (!failures.length && !findings.length) lines.push("", "No changes need review.");
  return lines.join("\n");
}

async function main(args) {
  const json = args.includes("--json");
  const maintenance = args.includes("--maintenance");
  const summary = args.includes("--summary");
  const filters = args.filter(a => !["--json", "--maintenance", "--summary"].includes(a));
  if (filters.length > 1 || filters[0]?.startsWith("-") || (summary && (!maintenance || json))) {
    throw new Error("Usage: npm run audit:publications -- [DOI] [--maintenance] [--json | --summary (maintenance only)]");
  }
  const date = siteDate();
  const papers = collectionEntries(root, "_publications", date);
  const entries = papers.filter(p => p.eligible && (!filters.length || p.metadata.doi?.toLowerCase() === filters[0].toLowerCase()));
  if (!entries.length) throw new Error("No matching public record");
  const reports = [];
  const relations = maintenance && publicationLinks(root, date, papers);
  const collection = maintenance && !filters.length && { issues: relations.issues, unmatched: relations.unmatched };
  if (collection && !json && !summary) console.log("Collection", collection);
  for (const { file, metadata: paper, url } of entries) {
    const report = { file, doi: paper.doi, review: [] };
    try {
      validateSource(paper);
      try {
        const { review, ...metadata } = await compareMetadata(paper);
        report.review.push(...review);
        Object.assign(report, metadata);
      } catch (error) {
        // Still check resource URLs when the metadata service is unavailable.
        report.error = error.message;
        process.exitCode = 1;
      }
      if (maintenance) {
        if (paper.type === "article" && !paper.corresponding_author?.length) report.review.push("verify corresponding author");
        if (!relations.links.get(url).length) report.review.push("no incoming publication links");
        report.links = [];
        const targets = publicationTargets(paper);
        if (paper.status_source && !targets.includes(paper.status_source)) targets.push(paper.status_source);
        for (let i = 0; i < targets.length; i += 3) {
          report.links.push(...await Promise.all(targets.slice(i, i + 3).map(target => inspectLink(target, paper, report.registry))));
        }
        const live = report.links.find(link => link.version)?.version;
        if (paper.version && paper.venue === "CRAN" && !live) report.review.push("could not read live version");
        if (live && live !== paper.version) report.review.push("listed version " + paper.version + ", live " + live);
      }
      if (maintenance && (paper.type === "preprint" || (!paper.doi && paper.type !== "software"))) {
        await delay(1000);
        report.candidates = await candidates(paper);
      }
    } catch (error) {
      report.error = error.message;
      process.exitCode = 1;
    }
    reports.push(report);
    if (!json && !summary) {
      const { links = [], ...details } = report;
      if (!maintenance || report.review.length || report.error || report.candidates?.length || Object.keys(report.proposed || {}).length) {
        console.log(file, JSON.stringify(details));
      }
      for (const link of links) {
        if (link.status === "potentially-broken") console.log(file, "Potentially broken", link.url, link.reason || "HTTP " + link.http);
      }
    }
    if (paper.doi) await delay(1000);
  }
  if (summary) return console.log(auditSummary(reports, entries, collection ? collection.issues : []));
  if (maintenance) {
    const counts = linkSummary(reports);
    if (collection) collection.linkSummary = counts;
    if (!json) console.log("Links", counts.verified, "verified (" + counts.registryOnly + " via registry only),",
      counts.restricted, "restricted,", counts["potentially-broken"], "potentially broken");
  }
  if (json) console.log(JSON.stringify(collection ? { ...collection, reports } : reports, null, 2));
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  main(process.argv.slice(2)).catch(error => {
    console.error(error.message);
    process.exitCode = 1;
  });
}
